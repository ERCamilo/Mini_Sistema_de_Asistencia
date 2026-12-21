import { decodeProtectedHeader, importX509, jwtVerify } from 'jose';

const GOOGLE_CERTS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const UPSTREAM = 'https://n8n.erlin.do/webhook/asistencia-empleados-ocr-worker';
const MAX_IMAGE = 2_800_000; // base64 characters, ~2.1 MB decoded
const MAX_BODY = MAX_IMAGE + 128;
const MAX_RESPONSE = 128_000;
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
type Env = {
 FIREBASE_PROJECT_ID: string; ALLOWED_ORIGINS: string; OCR_UPSTREAM_KEY?: string;
 USER_DAILY_LIMIT: string; USER_MINUTE_LIMIT: string; GLOBAL_DAILY_LIMIT: string;
 QUOTA: { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string, init: RequestInit): Promise<Response> } };
};
type Verify = (token: string, project: string) => Promise<string>;
type Dependencies = { verify: Verify; fetcher: typeof fetch };
class HttpError extends Error {
 status: number; code: string;
 constructor(status: number, code: string) { super(code); this.status=status; this.code=code; }
}
function json(status: number, body: unknown, origin?: string): Response {
 const headers = new Headers(JSON_HEADERS);
 if (origin) { headers.set('Access-Control-Allow-Origin',origin); headers.set('Vary','Origin'); }
 return new Response(JSON.stringify(body),{status,headers});
}
function integer(value: string, max: number): number {
 const n=Number(value); if(!Number.isSafeInteger(n)||n<1||n>max)throw new HttpError(503,'UNAVAILABLE'); return n;
}
async function boundedJson(response: Request | Response, max: number): Promise<unknown> {
 const len=response.headers.get('content-length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw new HttpError(413,'TOO_LARGE');
 const reader=response.body?.getReader();
 if(!reader)throw new HttpError(400,'INVALID_BODY');
 const chunks: Uint8Array[]=[]; let size=0;
 try {
  while(true){const {done,value}=await reader.read();if(done)break; size+=value.byteLength;
   if(size>max){await reader.cancel();throw new HttpError(413,'TOO_LARGE');}chunks.push(value);}
 } finally {reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new HttpError(400,'INVALID_BODY');}
}
function record(value: unknown): Record<string,unknown> | null {
 return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
function image(value: unknown): string {
 const row=record(value),data=row?.imageBase64;
 if(!row||Object.keys(row).length!==1||typeof data!=='string'||data.length<8||data.length>MAX_IMAGE||
    data.length%4||!data.startsWith('/9j/')||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))
  throw new HttpError(400,'INVALID_IMAGE');
 return data;
}
export function createVerifier(
 getKey: (kid: string) => Promise<CryptoKey>, now=()=>Math.floor(Date.now()/1000)
): Verify {
 return async (token,project)=>{
  const header=decodeProtectedHeader(token);
  if(header.alg!=='RS256'||typeof header.kid!=='string'||!header.kid||header.kid.length>128)throw new Error('BAD_HEADER');
  const {payload}=await jwtVerify(token,await getKey(header.kid),{
   algorithms:['RS256'],issuer:'https://securetoken.google.com/'+project,audience:project,
   requiredClaims:['exp','iat','sub','auth_time'],currentDate:new Date(now()*1000)
  });
  const time=now(),firebase=record(payload.firebase);
  if(payload.aud!==project||typeof payload.sub!=='string'||!payload.sub||payload.sub.length>128||
     typeof payload.iat!=='number'||payload.iat>time||
     typeof payload.auth_time!=='number'||payload.auth_time>time||payload.auth_time>payload.iat||
     firebase?.sign_in_provider!=='google.com')throw new Error('BAD_CLAIMS');
  return payload.sub;
 };
}
let certificates: Record<string,string>={}, expiry=0, pending: Promise<void>|null=null;
const imported=new Map<string,CryptoKey>();
async function googleKey(kid: string): Promise<CryptoKey> {
 if(Date.now()>=expiry){
  pending??=(async()=>{
   const response=await fetch(GOOGLE_CERTS,{redirect:'error',signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw new Error('CERT_UNAVAILABLE');
   const next=record(await boundedJson(response,128_000));
   if(!next||Object.values(next).some(v=>typeof v!=='string'))throw new Error('CERT_INVALID');
   certificates=next as Record<string,string>; imported.clear();
   const age=Number(/(?:^|,)\s*max-age=(\d+)/i.exec(response.headers.get('cache-control')||'')?.[1]||60);
   expiry=Date.now()+Math.min(age,3600)*1000;
  })().finally(()=>{pending=null;});
  await pending;
 }
 if(!Object.hasOwn(certificates,kid))throw new Error('UNKNOWN_KEY');
 let key=imported.get(kid);if(!key){key=await importX509(certificates[kid],'RS256');imported.set(kid,key);}return key;
}
function output(value: unknown): {ok:true;employees:Record<string,string>[]} {
 const row=record(value);if(row?.ok!==true||!Array.isArray(row.employees)||row.employees.length>500)throw new HttpError(502,'OCR_FAILED');
 const employees=row.employees.map((item:unknown)=>{
  const fields=record(item);if(!fields)throw new HttpError(502,'OCR_FAILED');
  const clean:Record<string,string>={};
  for(const field of ['name','number','position','sueldo']){
   const v=fields[field];if(v==null){clean[field]='';continue;}
   if((typeof v!=='string'&&typeof v!=='number')||String(v).length>256)throw new HttpError(502,'OCR_FAILED');
   clean[field]=String(v);
  }return clean;
 });
 return {ok:true,employees};
}
export function createHandler(deps: Dependencies) {
 return async (request: Request,env:Env):Promise<Response>=>{
  const url=new URL(request.url),origin=request.headers.get('Origin')||'';
  const allowed=env.ALLOWED_ORIGINS.split(',').map(o=>o.trim()).includes(origin)&&!!origin;
  if(url.pathname!=='/v1/employees/ocr'||url.search)return json(404,{ok:false,error:'NOT_FOUND'});
  if(!allowed)return json(403,{ok:false,error:'ORIGIN_DENIED'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{
   'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
   'Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'}});
  if(request.method!=='POST')return json(405,{ok:false,error:'METHOD'},origin);
  try {
   const secret=env.OCR_UPSTREAM_KEY;
   if(!secret||!env.FIREBASE_PROJECT_ID||env.FIREBASE_PROJECT_ID.length>100)throw new HttpError(503,'UNAVAILABLE');
   const match=/^Bearer ([A-Za-z0-9._-]{1,8192})$/.exec(request.headers.get('Authorization')||'');
   if(!match)throw new HttpError(401,'SIGN_IN_REQUIRED');
   let uid:string;try{uid=await deps.verify(match[1],env.FIREBASE_PROJECT_ID);}catch{throw new HttpError(401,'SIGN_IN_REQUIRED');}
   if(!uid||uid.length>128)throw new HttpError(401,'SIGN_IN_REQUIRED');
   if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new HttpError(415,'INVALID_BODY');
   const base64=image(await boundedJson(request,MAX_BODY));
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.FIREBASE_PROJECT_ID+':'+uid));
   const subject=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
   const limits={subject,daily:integer(env.USER_DAILY_LIMIT,1000),minute:integer(env.USER_MINUTE_LIMIT,100),global:integer(env.GLOBAL_DAILY_LIMIT,500)};
   let quota:Response;try{quota=await env.QUOTA.get(env.QUOTA.idFromName('ocr-global-v1')).fetch('https://quota.internal/take',{
    method:'POST',body:JSON.stringify(limits),headers:{'Content-Type':'application/json'}});}catch{throw new HttpError(503,'UNAVAILABLE');}
   if(quota.status===429)throw new HttpError(429,'RATE_LIMITED');
   if(!quota.ok)throw new HttpError(503,'UNAVAILABLE');
   let upstream:Response;
   try{upstream=await deps.fetcher(UPSTREAM,{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
    headers:{'Content-Type':'application/json','X-API-Key':secret},body:JSON.stringify({imageBase64:base64})});}
   catch{throw new HttpError(502,'OCR_FAILED');}
   if(!upstream.ok)throw new HttpError(502,'OCR_FAILED');
   try{return json(200,output(await boundedJson(upstream,MAX_RESPONSE)),origin);}catch{throw new HttpError(502,'OCR_FAILED');}
  }catch(error){const e=error instanceof HttpError?error:new HttpError(503,'UNAVAILABLE');return json(e.status,{ok:false,error:e.code},origin);}
 };
}

type Counter={day:number;total:number; users:Record<string,{count:number;minute:number;recent:number}>};
type Rule={subject:string;daily:number;minute:number;global:number};
export function consumeQuota(previous:Counter|undefined,rule:Rule,now:number):{allowed:boolean;state:Counter} {
 const day=Math.floor(now/86400000),minute=Math.floor(now/60000);
 const state=previous?.day===day?previous:{day,total:0,users:{}};
 const existing=state.users[rule.subject], user=existing||{count:0,minute,recent:0};
 const recent=user.minute===minute?user.recent:0;
 if(state.total>=rule.global||user.count>=rule.daily||recent>=rule.minute)return {allowed:false,state};
 return {allowed:true,state:{day,total:state.total+1,users:{...state.users,[rule.subject]:{count:user.count+1,minute,recent:recent+1}}}};
}
interface QuotaTransaction {get<T>(key:string):Promise<T|undefined>;put(key:string,value:unknown):Promise<void>}
interface QuotaState {storage:{transaction<T>(fn:(tx:QuotaTransaction)=>Promise<T>):Promise<T>}}
export class OcrQuota {
 private state:QuotaState;
 constructor(state:QuotaState){this.state=state;}
 async fetch(request:Request):Promise<Response>{
  if(request.method!=='POST'||new URL(request.url).pathname!=='/take')return json(404,{ok:false});
  const rule=record(await request.json());
  if(!rule||typeof rule.subject!=='string'||!/^[a-f0-9]{64}$/.test(rule.subject)||
   ![rule.daily,rule.minute,rule.global].every(v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0))return json(400,{ok:false});
  const allowed=await this.state.storage.transaction(async tx=>{
   const previous=await tx.get<Counter>('daily');
   const next=consumeQuota(previous,rule as Rule,Date.now());
   if(next.allowed)await tx.put('daily',next.state);
   return next.allowed;
  });
  return json(allowed?200:429,{ok:allowed});
 }
}
const handle=createHandler({verify:createVerifier(googleKey),fetcher:fetch});
export default {fetch:handle};
