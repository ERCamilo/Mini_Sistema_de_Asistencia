const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const load=()=>require('../ocr-client.js');
const user=()=>({uid:'a',getIdToken:async()=> 'synthetic-token'});
test('OCR frontend removes direct webhook and server credential, wires local client offline',()=>{
 const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
 assert.doesNotMatch(html,/OCR_API_KEY|n8n\.erlin\.do\/webhook\/asistencia-empleados-ocr/);
 assert.ok(html.includes('./ocr-client.js'));assert.ok(sw.includes('./ocr-client.js'));
});
test('OCR requires authenticated account before sending any photo',async()=>{
 const {request}=load();let calls=0;
 await assert.rejects(request('/9j/AAAA',()=>null,async()=>{calls++;}),/Inicia sesión/);
 assert.equal(calls,0);
});
test('OCR sends a Firebase token only to independent Worker and returns normalized rows',async()=>{
 const {request}=load();const account=user();
 const rows=await request('/9j/AAAA',()=>account,async(url,init)=>{
  assert.equal(url,'https://ocr-api.erlin.do/v1/employees/ocr');
  assert.equal(init.headers.Authorization,'Bearer synthetic-token');
  assert.equal(init.redirect,'error');
  assert.equal('X-API-Key' in init.headers,false);
  assert.deepEqual(JSON.parse(init.body),{imageBase64:'/9j/AAAA'});
  return Response.json({ok:true,employees:[{name:'Ana',number:'12',position:'',sueldo:''}]});
 });
 assert.equal(rows[0].name,'Ana');
});
test('OCR rejects results if the account changes on a pending request',async()=>{
 const {request}=load();let account=user();
 await assert.rejects(request('/9j/AAAA',()=>account,async()=>{
  account={...user(),uid:'b'};return Response.json({ok:true,employees:[{name:'Otro'}]});
 }),/cuenta cambió/);
});
test('OCR limit returns actionable feedback without exposing upstream body',async()=>{
 const {request}=load();const account=user();
 await assert.rejects(request('/9j/AAAA',()=>account,async()=>Response.json({error:'secret detail'},{status:429})),/límite/);
});
