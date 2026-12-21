import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,createVerifier,consumeQuota,OcrQuota} from '../src/index.ts';
import { generateKeyPair, SignJWT } from 'jose';
const origin='https://miniasist.erlin.do',url='https://ocr-api.erlin.do/v1/employees/ocr';
const project='demo-mini-test',now=1_700_000_000;
const pair=await generateKeyPair('RS256'),other=await generateKeyPair('RS256');
const verify=createVerifier(async kid=>{assert.equal(kid,'test');return pair.publicKey;},()=>now);
async function token(overrides={},key=pair.privateKey){
 return new SignJWT({auth_time:now-10,firebase:{sign_in_provider:'google.com'},...overrides})
  .setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer('https://securetoken.google.com/'+project)
  .setAudience(project).setSubject('synthetic-uid').setIssuedAt(now-5).setExpirationTime(now+100).sign(key);
}
function fixture(){
 let forwards=0,quotas=0,quotaStatus=200,upstream=Response.json({ok:true,employees:[{name:'Ana',number:12,position:'Oficial',extra:'do-not-return'}]});
 const env={FIREBASE_PROJECT_ID:project,ALLOWED_ORIGINS:origin,OCR_UPSTREAM_KEY:'synthetic-server-only',USER_DAILY_LIMIT:'10',USER_MINUTE_LIMIT:'3',GLOBAL_DAILY_LIMIT:'100',
 QUOTA:{idFromName:n=>n,get:()=>({fetch:async(_url,init)=>{quotas++;const data=JSON.parse(init.body);assert.match(data.subject,/^[a-f0-9]{64}$/);assert.notEqual(data.subject,'synthetic-uid');return new Response(null,{status:quotaStatus});}})}};
 const handler=createHandler({verify,fetcher:async(u,init)=>{
  forwards++;assert.equal(u,'https://n8n.erlin.do/webhook/asistencia-empleados-ocr-worker');assert.equal(init.redirect,'error');
  assert.deepEqual(init.headers,{'Content-Type':'application/json','X-API-Key':'synthetic-server-only'});
  assert.deepEqual(JSON.parse(init.body),{imageBase64:'/9j/AAAA'});
  return upstream;
 }});
 async function send(options={}){
  const auth=Object.hasOwn(options,'auth')?options.auth:await token();
  const headers={'Content-Type':'application/json','Origin':options.origin??origin,...(auth?{Authorization:'Bearer '+auth}:{})};
  return handler(new Request(url,{method:options.method??'POST',headers,...((options.method??'POST')==='POST'?{body:JSON.stringify(options.body??{imageBase64:'/9j/AAAA'})}:{})}),env);
 }
 return {send,env,calls:()=>[forwards,quotas],setQuota:v=>quotaStatus=v,setUpstream:v=>upstream=v};
}
test('accepts a valid signed Google Firebase JWT, transforms result and never returns secret',async()=>{
 const f=fixture(),r=await f.send();assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await r.json(),{ok:true,employees:[{name:'Ana',number:'12',position:'Oficial',sueldo:''}]});assert.deepEqual(f.calls(),[1,1]);
});
test('origin rules and CORS preflight do not contact quota or upstream',async()=>{
 const f=fixture();assert.equal((await f.send({origin:'https://attacker.invalid'})).status,403);assert.equal((await f.send({method:'OPTIONS',auth:null})).status,204);assert.deepEqual(f.calls(),[0,0]);
});
test('missing, forged, future auth_time and non-Google credentials fail closed',async()=>{
 const f=fixture();for(const auth of [null,await token({},other.privateKey),await token({auth_time:now+10}),await token({firebase:{sign_in_provider:'anonymous'}})])assert.equal((await f.send({auth})).status,401);
 assert.deepEqual(f.calls(),[0,0]);
});
test('issuer and audience are bound to this Firebase project',async()=>{
 const f=fixture();f.env.FIREBASE_PROJECT_ID='different-test';assert.equal((await f.send()).status,401);assert.deepEqual(f.calls(),[0,0]);
});
test('image must be a bounded JPEG base64 field; malformed and oversized do not consume quota',async()=>{
 const f=fixture();for(const body of [{imageBase64:'abc'},{imageBase64:'/9j/AAAA',other:'x'}])assert.equal((await f.send({body})).status,400);
 assert.equal((await f.send({body:{imageBase64:'/9j/'+ 'A'.repeat(2_801_000)}})).status,413);assert.deepEqual(f.calls(),[0,0]);
});
test('rate limit and missing secret fail closed, before any upstream call',async()=>{
 const f=fixture();f.setQuota(429);assert.equal((await f.send()).status,429);assert.deepEqual(f.calls(),[0,1]);delete f.env.OCR_UPSTREAM_KEY;assert.equal((await f.send()).status,503);assert.deepEqual(f.calls(),[0,1]);
});
test('upstream errors are bounded and redact response details',async()=>{
 const f=fixture();f.setUpstream(Response.json({error:'sensitive'},{status:500}));const r=await f.send();assert.equal(r.status,502);assert.deepEqual(await r.json(),{ok:false,error:'OCR_FAILED'});
});
test('quota is per minute, per UTC day and global, resets without persisting image or identity',()=>{
 let state;const rule={subject:'a'.repeat(64),daily:2,minute:1,global:3};
 const take=(subject,time)=>{const result=consumeQuota(state,{...rule,subject},time);state=result.state;return result.allowed;};
 assert.equal(take(rule.subject,0),true);assert.equal(take(rule.subject,1000),false);
 assert.equal(take(rule.subject,60000),true);assert.equal(take(rule.subject,120000),false);
 assert.equal(take('b'.repeat(64),120000),true);assert.equal(take('c'.repeat(64),120000),false);
 assert.equal(take(rule.subject,86400000),true);assert.equal(state.total,1);assert.equal(Object.keys(state.users).length,1);
});
test('Durable Object atomically admits only one concurrent request at daily limit',async()=>{
 let state,chain=Promise.resolve();
 const storage={transaction:fn=>{const result=chain.then(()=>fn({get:async()=>state,put:async(_k,v)=>{state=v;}}));chain=result.then(()=>{},()=>{});return result;}};
 const obj=new OcrQuota({storage});
 const req=()=>new Request('https://quota.internal/take',{method:'POST',body:JSON.stringify({subject:'a'.repeat(64),daily:1,minute:3,global:100})});
 const results=await Promise.all([obj.fetch(req()),obj.fetch(req())]);assert.deepEqual(results.map(r=>r.status).sort(),[200,429]);
});
