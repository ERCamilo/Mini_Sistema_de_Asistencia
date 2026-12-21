// Actual vendored SDK, synthetic identity-service responses; no live credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { loadPlaywright, serve, ROOT } from '../tutorials/lib.mjs';

for (const storage of ['IndexedDB','localStorage fallback']) test('Firebase modular migrates a Compat session, renews tokens and persists logout ('+storage+')', {timeout:60000}, async () => {
 const { chromium } = await loadPlaywright();
 const browser = await chromium.launch(process.env.MINI_CHROMIUM_EXECUTABLE_PATH
  ? {executablePath:process.env.MINI_CHROMIUM_EXECUTABLE_PATH} : {});
 const server = await serve(ROOT);
 const base = 'http://127.0.0.1:'+server.address().port;
 const context = await browser.newContext({serviceWorkers:'block'});
 if(storage==='localStorage fallback') await context.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:undefined,configurable:true}));
 const page = await context.newPage();
 let legacy=true, unavailable=false, refreshes=0, account='test-a';
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const jwt=(uid,rev=0)=>{
  const now=Math.floor(Date.now()/1000);
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  return encode({alg:'none',typ:'JWT'})+'.'+encode({sub:uid,user_id:uid,iat:now,exp:now+3600,auth_time:now,rev})+'.synthetic';
 };
 const profile=uid=>({localId:uid,email:uid+'@example.test',emailVerified:true,displayName:uid,photoUrl:'https://example.test/avatar-'+uid+'.png',providerUserInfo:[{providerId:'google.com',rawId:uid,email:uid+'@example.test',displayName:uid,photoUrl:'https://example.test/avatar-'+uid+'.png'}]});
 // This historical main commit remains reachable even if PR #64 is squash-merged.
 const previous=process.env.MINI_LEGACY_AUTH_REVISION||'44ae352153bfb1476fe9c12a2568ee531cfa9ea5';
 const legacyAsset=file=>execFileSync('git',['show',previous+':vendor/'+file],{cwd:ROOT});
 const legacyAssets=Object.fromEntries(['firebase-app-compat.js','firebase-auth-compat.js'].map(file=>[file,legacyAsset(file)]));
 const oldFixture=`<!doctype html><meta charset="utf-8"><script src="/vendor/firebase-app-compat.js"></script><script src="/vendor/firebase-auth-compat.js"></script><script>window.auth=firebase.initializeApp({apiKey:'synthetic-key',authDomain:'example.test',projectId:'demo-mini-auth',appId:'demo-app'},'mini-field').auth(); window.sessionReady=auth.setPersistence('local').then(()=>new Promise(resolve=>auth.onAuthStateChanged(user=>resolve(user?.uid||null))));</script>`;
 const fixture=`<!doctype html><meta charset="utf-8">
 <script src="/vendor/firebase-modular.js"></script><script src="/firebase-link.js"></script>
 <script>
 window.adapter=MiniFirebaseLink.createBrowserAuth(MiniFirebaseSdk,{firebase:{apiKey:'synthetic-key',authDomain:'example.test',projectId:'demo-mini-auth',appId:'demo-app'},endpoint:location.origin});
 window.auth=MiniFirebaseSdk.getFieldAuth();
 window.sessionReady=new Promise(resolve=>{adapter.subscribe(user=>resolve(user?.uid||null));});
 </script>`;
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===base){
   if(url.pathname==='/auth-fixture')return route.fulfill({contentType:'text/html',body:legacy?oldFixture:fixture});
   if(legacy&&url.pathname.startsWith('/vendor/')&&legacyAssets[url.pathname.split('/').pop()])return route.fulfill({contentType:'text/javascript',body:legacyAssets[url.pathname.split('/').pop()]});
   return route.continue();
  }
  if(unavailable)return route.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'*'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(url.hostname==='identitytoolkit.googleapis.com'){
   if(url.pathname.endsWith('accounts:signInWithIdp'))return route.fulfill({json:{...profile(account),providerId:'google.com',idToken:jwt(account),refreshToken:'refresh-'+account,expiresIn:'3600'},headers});
   if(url.pathname.endsWith('accounts:lookup')){
    const body=route.request().postDataJSON();
    const uid=JSON.parse(Buffer.from(body.idToken.split('.')[1],'base64url').toString()).sub;
    return route.fulfill({json:{users:[profile(uid)]},headers});
   }
  }
  if(url.hostname==='securetoken.googleapis.com'&&url.pathname.endsWith('/token')){
   refreshes++;
   const uid=new URLSearchParams(route.request().postData()).get('refresh_token').replace('refresh-','');
   return route.fulfill({json:{access_token:jwt(uid,refreshes),id_token:jwt(uid,refreshes),refresh_token:'refresh-'+uid,user_id:uid,expires_in:'3600',token_type:'Bearer'},headers});
  }
  return route.abort();
 });
 const reload=async()=>{await page.reload();return page.evaluate(()=>window.sessionReady);};
 const signedIn=async()=>page.evaluate(async()=>{
  const credential=window.MiniFirebaseSdk?MiniFirebaseSdk.GoogleAuthProvider.credential('synthetic-google-token'):firebase.auth.GoogleAuthProvider.credential('synthetic-google-token');
  const result=window.MiniFirebaseSdk?await MiniFirebaseSdk.signInWithCredential(window.auth,credential):await window.auth.signInWithCredential(credential);
  return {uid:result.user.uid,photo:result.user.photoURL};
 });
 try{
  await page.goto(base+'/auth-fixture');
  assert.equal(await page.evaluate(()=>window.sessionReady),null);
  assert.match(await page.evaluate(()=>firebase.SDK_VERSION),/^(12\.19\.0|13\.5\.1)$/);
  assert.deepEqual(await signedIn(),{uid:'test-a',photo:'https://example.test/avatar-test-a.png'});
  await page.evaluate(()=>localStorage.setItem('mini-local-sentinel','preserved'));
  legacy=false;
  assert.equal(await reload(),'test-a','existing Compat session restored without login');
  assert.equal(await page.evaluate(()=>MiniFirebaseSdk.SDK_VERSION),'13.5.0');
  assert.equal(await page.evaluate(()=>typeof window.firebase),'undefined');
  assert.equal(await page.evaluate(()=>window.auth.currentUser.photoURL),'https://example.test/avatar-test-a.png');
  // Verify the public adapter rejects if both storage mechanisms are unavailable.
  if(storage==='localStorage fallback'){
   const rejected=await page.evaluate(async()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){if(key.startsWith('mini-auth-storage-probe-'))throw new Error('storage blocked');return original.call(this,key,value);};
    try { await MiniFirebaseSdk.prepareLocalPersistence(window.auth); return false; } catch { return true; } finally { Storage.prototype.setItem=original; }
   });
   assert.equal(rejected,true);
  }
  unavailable=true;
  assert.equal(await reload(),'test-a','cached user remains available when Auth service is unreachable');
  unavailable=false;
  const renewed=await page.evaluate(()=>window.auth.currentUser.getIdToken(true));
  assert.equal(JSON.parse(Buffer.from(renewed.split('.')[1],'base64url').toString()).rev,refreshes);
  assert.ok(refreshes>0);
  account='test-b';
  assert.equal((await signedIn()).uid,'test-b');
  assert.equal(await reload(),'test-b');
  await page.evaluate(()=>window.adapter.logout());
  assert.equal(await reload(),null,'logout must survive reload');
  assert.equal(await page.evaluate(()=>localStorage.getItem('mini-local-sentinel')),'preserved');
  assert.deepEqual(errors,[]);
 }finally{
  await context.close();
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});
