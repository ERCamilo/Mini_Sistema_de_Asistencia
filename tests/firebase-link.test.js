const test = require('node:test');
const assert = require('node:assert/strict');
const { createController, validateConfig } = require('../firebase-link.js');
function fixture() {
 let user = {uid:'leader-a',email:'leader@example.test',getIdToken:async()=> 'session-a'};
 let observer; const calls=[]; let response={orgId:'org',orgName:'Empresa',projectId:'project',projectName:'Obra',groups:[{id:'g',name:'Grupo'}],expiresAt:2000};
 const auth={getUser:()=>user,subscribe:fn=>{observer=fn;return ()=>{};},login:async()=>{},logout:async()=>{user=null;observer(null);}};
 const controller=createController({auth,endpoint:'https://gateway.example.test',now:()=>1000,fetcher:async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200,json:async()=>response};}});
 observer(user);
 return {controller,calls,setResponse:r=>response=r,setUser:u=>{user=u;observer(u);}};
}
test('preview is read only; token only sent in body and bearer auth',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));assert.equal(f.controller.state().phase,'preview');assert.equal(f.calls.length,1);assert.ok(f.calls[0].url.endsWith('/preview'));assert.deepEqual(JSON.parse(f.calls[0].opts.body),{token:'A'.repeat(43)});assert.equal(f.calls[0].opts.headers.Authorization,'Bearer session-a');assert.equal(JSON.stringify(f.controller.state()).includes('AAAA'),false);});
test('cancel clears preview and cannot redeem',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.controller.cancel();await f.controller.confirm();assert.equal(f.calls.length,1);assert.equal(f.controller.state().phase,'ready');});
test('confirm checks returned scope and leaves local data untouched',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.setResponse({orgId:'org',projectId:'project',groupIds:['g'],status:'linked'});await f.controller.confirm();assert.equal(f.controller.state().phase,'linked');assert.equal(f.calls.length,2);assert.ok(f.calls[1].url.endsWith('/redeem'));});
test('malformed preview is rejected',async()=>{const f=fixture();f.setResponse({projectId:'x'});await f.controller.preview('A'.repeat(43));assert.equal(f.controller.state().phase,'ready');assert.ok(f.controller.state().error);});
test('wrong redemption scope is not displayed as linked',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.setResponse({orgId:'other',projectId:'project',groupIds:['g'],status:'linked'});await f.controller.confirm();assert.equal(f.controller.state().phase,'ready');});
test('account change invalidates preview',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.setUser({uid:'b',email:'b@example.test',getIdToken:async()=> 'b'});await f.controller.confirm();assert.equal(f.calls.length,1);assert.equal(f.controller.state().phase,'ready');});
test('logout clears session and prevents preview',async()=>{const f=fixture();await f.controller.logout();await f.controller.preview('A'.repeat(43));assert.equal(f.calls.length,0);assert.equal(f.controller.state().phase,'signedOut');});
test('invitation validation does not make network call',async()=>{const f=fixture();await f.controller.preview('invalid');assert.equal(f.calls.length,0);assert.ok(f.controller.state().error);});
test('production config requires HTTPS and rejects query or credentials',()=>{const base={firebase:{apiKey:'test',authDomain:'test.firebaseapp.com',projectId:'test',appId:'test'},endpoint:'https://gateway.example.test'};assert.equal(validateConfig(base,'https://mini.example.test').endpoint,base.endpoint);for(const endpoint of ['http://gateway.example.test','https://u:p@gateway.example.test','https://gateway.example.test/?token=x'])assert.throws(()=>validateConfig({...base,endpoint},'https://mini.example.test'));});
test('emulator is only allowed on loopback demo project',()=>{const base={firebase:{apiKey:'test',authDomain:'localhost',projectId:'demo-sa-field-access',appId:'test'},endpoint:'http://127.0.0.1:3000',emulator:'http://127.0.0.1:9299'};assert.equal(validateConfig(base,'http://127.0.0.1:8080').emulator,base.emulator);assert.throws(()=>validateConfig(base,'https://mini.example.test'));assert.throws(()=>validateConfig({...base,firebase:{...base.firebase,projectId:'real'}},'http://localhost:8080'));});

test('stale preview response after account switch is discarded',async()=>{let resolve;let user={uid:'a',email:'a@example.test',getIdToken:async()=> 'token-a'},observer;const c=createController({auth:{getUser:()=>user,subscribe:fn=>{observer=fn;return ()=>{}},login:async()=>{},logout:async()=>{}},endpoint:'https://gateway.example.test',fetcher:async()=>await new Promise(r=>resolve=r)});const pending=c.preview('A'.repeat(43));await new Promise(r=>setImmediate(r));user={uid:'b',email:'b@example.test',getIdToken:async()=> 'b'};observer(user);resolve({ok:true,json:async()=>({orgId:'o',orgName:'Old',projectId:'p',projectName:'Old',groups:[{id:'g',name:'G'}],expiresAt:Date.now()+10000})});await pending;assert.equal(c.state().email,'b@example.test');assert.equal(c.state().preview,null);assert.equal(c.state().busy,false);});
test('expiry before confirmation makes no redeem call',async()=>{let now=1000,calls=0;const user={uid:'a',email:'a',getIdToken:async()=> 'a'};const c=createController({auth:{getUser:()=>user,subscribe:()=>()=>{},login:async()=>{},logout:async()=>{}},endpoint:'https://gateway.example.test',now:()=>now,fetcher:async()=>{calls++;return {ok:true,json:async()=>({orgId:'o',orgName:'O',projectId:'p',projectName:'P',groups:[{id:'g',name:'G'}],expiresAt:2000})}}});await c.preview('A'.repeat(43));now=2000;await c.confirm();assert.equal(calls,1);assert.equal(c.state().phase,'ready');assert.ok(c.state().error.includes('venció'));});
test('double confirmation and cancellation during redeem do not race',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.setResponse({orgId:'org',projectId:'project',groupIds:['g'],status:'linked'});const first=f.controller.confirm();f.controller.cancel();await f.controller.confirm();await first;assert.equal(f.calls.length,2);assert.equal(f.controller.state().phase,'linked');});
test('revoked invitation yields actionable message',async()=>{const user={uid:'a',email:'a',getIdToken:async()=> 'a'};const c=createController({auth:{getUser:()=>user,subscribe:()=>()=>{},login:async()=>{},logout:async()=>{}},endpoint:'https://gateway.example.test',fetcher:async()=>({ok:false,status:409,json:async()=>({error:'INVITE_UNAVAILABLE'})})});await c.preview('A'.repeat(43));assert.equal(c.state().phase,'ready');assert.ok(c.state().error.includes('Solicita una nueva'));});
test('browser adapter persists session locally and uses account chooser',async()=>{const {createBrowserAuth}=require('../firebase-link.js');let persistence,params,popup=0;const auth={currentUser:null,onAuthStateChanged:()=>()=>{},setPersistence:async mode=>persistence=mode,signInWithPopup:async()=>popup++,signOut:async()=>{},useEmulator:()=>{}};const sdk={initializeApp:()=>({}),getAuth:()=>auth,prepareLocalPersistence:a=>a.setPersistence('local'),onAuthStateChanged:(a,fn)=>a.onAuthStateChanged(fn),signInWithPopup:(a,p)=>a.signInWithPopup(p),signOut:a=>a.signOut(),GoogleAuthProvider:class{setCustomParameters(p){params=p;}}};const adapter=createBrowserAuth(sdk,{firebase:{},endpoint:'https://gateway.example.test'});await adapter.login();assert.equal(persistence,'local');assert.deepEqual(params,{prompt:'select_account'});assert.equal(popup,1);});

test('server preserves previously granted groups when another invitation is redeemed',async()=>{const f=fixture();await f.controller.preview('A'.repeat(43));f.setResponse({orgId:'org',projectId:'project',groupIds:['previous','g'],status:'linked'});await f.controller.confirm();assert.equal(f.controller.state().phase,'linked');});

test('invitation QR accepts only its versioned opaque token and never a direct descriptor or URL',()=>{
 const {parseInvitationQr}=require('../firebase-link.js'),token='a'.repeat(43);
 assert.equal(parseInvitationQr('sa-mini-invite/v1:'+token),token);
 for(const raw of [token,'sa-mini-invite/v1:'+token+'x','https://example.test/'+token,'sa-mini-pair/v1:'+token])assert.equal(parseInvitationQr(raw),null);
});

test('a temporary persistence error blocks the popup and allows a fresh local-persistence attempt', async () => {
 const {createBrowserAuth}=require('../firebase-link.js');
 let attempts=0,popups=0;
 const auth={currentUser:null,onAuthStateChanged:()=>()=>{},setPersistence:async mode=>{
  assert.equal(mode,'local');
  if(++attempts===1)throw new Error('storage temporarily unavailable');
 },signInWithPopup:async()=>{popups++;},signOut:async()=>{},useEmulator:()=>{}};
 const sdk={initializeApp:()=>({}),getAuth:()=>auth,prepareLocalPersistence:a=>a.setPersistence('local'),onAuthStateChanged:(a,fn)=>a.onAuthStateChanged(fn),signInWithPopup:(a,p)=>a.signInWithPopup(p),signOut:a=>a.signOut(),GoogleAuthProvider:class{setCustomParameters(){}}};
 const adapter=createBrowserAuth(sdk,{firebase:{},endpoint:'https://gateway.example.test'});
 await assert.rejects(adapter.login(),/storage temporarily unavailable/);
 assert.equal(popups,0);
 await adapter.login();
 assert.equal(attempts,2);
 assert.equal(popups,1);
 await adapter.login();
 assert.equal(attempts,2);
 assert.equal(popups,2);
});
