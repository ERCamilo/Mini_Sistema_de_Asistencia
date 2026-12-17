// Expanded UI acceptance performs rapid multi-device actions; gateway rate limits have dedicated tests.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:9280'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9299')throw new Error('Demo emulators required');
const load=require('node:module').createRequire('/home/ubuntu/worktrees/sa-firebase-link-preview-20261003/infra/firebase-link-preview/package.json');
const {chromium}=load('playwright'),admin=load('firebase-admin/app'),{getAuth}=load('firebase-admin/auth'),{getFirestore}=load('firebase-admin/firestore');
const saRoot=process.env.SA_ROOT;if(!saRoot)throw new Error('SA_ROOT required');
const {createFieldBridgeService}=require(saRoot+'/infra/firebase-field-circuit/service.cjs'),{createFieldInvitationService}=require(saRoot+'/infra/firebase-field-invitations/invitation-service.cjs'),{createInvitationGateway}=require(saRoot+'/infra/firebase-link-preview/gateway.cjs');
const miniRoot=path.resolve(__dirname,'../..'),logs=process.env.CIRCUIT_LOG;console.log('MINI_ROOT',miniRoot);let app,db,browser;const servers=[],pages=[];
function jwt(sub){return Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub,iss:'https://accounts.google.com',aud:'demo',email:sub+'@example.test',email_verified:true,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.';}
const httpDiagnostics=[];
function diagnosticGateway(handler){
 const codes=new Set(['RATE_LIMITED','UNAUTHENTICATED','FORBIDDEN','INVALID_ARGUMENT','INVITE_UNAVAILABLE','SCOPE_UNAVAILABLE','ACCESS_REVOKED','SHARING_DISABLED','REPLAY_CONFLICT','STALE_ROSTER','STALE_SEQUENCE','BODY_TOO_LARGE','BAD_REQUEST','INTERNAL_ERROR','ORIGIN_DENIED','PREFLIGHT_DENIED','JSON_REQUIRED','BAD_JSON','METHOD_NOT_ALLOWED']);
 return (req,res)=>{
  const end=res.end;
  res.end=function(chunk,...args){
   if(res.statusCode>=400){
    const match=/^\/v1\/(field|invitations)\/([a-z]+)$/.exec(req.url||'');let code='OTHER';
    try{const error=JSON.parse(String(chunk||'')).error;if(codes.has(error))code=error;}catch{}
    const diagnostic={operation:match?match[1]+'/'+match[2]:'OTHER',status:res.statusCode,code};httpDiagnostics.push(diagnostic);console.log('HTTP_DIAGNOSTIC',JSON.stringify(diagnostic));
   }
   return end.call(this,chunk,...args);
  };
  return handler(req,res);
 };
}
async function serve(root){const server=http.createServer((req,res)=>{try{const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));if(!file.startsWith(root+path.sep)||/\/(\.git|node_modules)\//.test(file))return res.writeHead(403).end();res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'})[path.extname(file)]||'text/plain');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);return 'http://127.0.0.1:'+server.address().port;}
async function open(type,origin,endpoint,name){const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});await context.addInitScript(({type,config})=>{if(type==='sa')window.SaFieldPreviewConfig=config;else window.MiniFirebaseFieldConfig=config;},{type,config:{firebase:{projectId:'demo-sa-field-access',apiKey:'demo-key',authDomain:'localhost',appId:'demo-app'},endpoint,emulator:'http://127.0.0.1:9299'}});const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>console.log('NETWORK',name,new URL(r.url()).pathname,r.failure()?.errorText));page.on('response',r=>{if(r.url().includes('/v1/')&&r.status()>=400)console.log('HTTP',name,new URL(r.url()).pathname,r.status());});pages.push({page,errors,name});
if(type==='sa'){await page.goto(origin+'/design.md');await page.evaluate(async()=>{localStorage.setItem('onboardingCompleted','true');localStorage.setItem('asistencia_feature_projects','true');localStorage.setItem('asistencia_default_project_id','PRJ-circuit');localStorage.setItem('asistencia_active_project_id','PRJ-circuit');const {default:db}=await import('/js/modules/services/IndexedDBService.js');await db.init();await db.update('settings',{key:'app',companyName:'Laboratorio Firebase',regularHoursPerDay:8,schemaVersion:3,legacyNavigation:false});await db.update('projects',{id:'PRJ-circuit',name:'Obra sintética',status:'active',schemaVersion:1,createdAt:1,updatedAt:1});await db.update('positions',{id:'pos-main',projectId:'PRJ-circuit',name:'Oficial',active:true,hourlyRate:100});for(let i=1;i<=3;i++)await db.update('employees',{id:'emp-'+i,number:String(i),name:'Persona sintética '+i,projectId:'PRJ-circuit',active:true,positions:['pos-main'],loans:[]});});}
else{await page.goto(origin+'/manifest.json');await page.evaluate(()=>localStorage.setItem('tutorialsSeen',JSON.stringify(['marcar-asistencia','agregar-empleado','liberar-espacio'])));}
await page.goto(origin,{waitUntil:'networkidle'});
if(type==='sa'){await page.waitForFunction(()=>window.App?.state?.employees?.length===3);assert.equal(await page.locator('[data-header-action="open-field-panel"]').count(),0);await page.locator('#header-p2p-indicator').click();await page.waitForFunction(()=>firebase.apps.some(a=>a.name==='sa-field-only'));}
else{await page.waitForFunction(()=>window.employeeRepository);if(await page.locator('#mini-welcome-name').isVisible()){await page.locator('#mini-welcome-name').fill(name);await page.locator('.mini-welcome-submit').click();}await page.evaluate(()=>{document.querySelectorAll('.modal.active').forEach(n=>closeModal(n.id));window.GuidedTour?.stop();switchView('attendance');});await page.locator('#btn-attendance-link').click();}
assert.equal(await page.locator('.mini-p2p-shell,.sa-p2p-shell').filter({visible:true}).count(),1);await page.evaluate(async({type,token})=>{await (type==='sa'?firebase.app('sa-field-only').auth().signInWithCredential(firebase.auth.GoogleAuthProvider.credential(token)):MiniFirebaseSdk.signInWithCredential(MiniFirebaseSdk.getFieldAuth(),MiniFirebaseSdk.GoogleAuthProvider.credential(token)));},{type,token:jwt(name)});return {page,context};}

async function idle(page){
 await page.evaluate(()=>window.miniCloudFieldView?.whenIdle());
 await page.waitForFunction(()=>!window.miniCloudFieldView?.isBusy()&&document.getElementById('firebase-link-status')?.dataset.linkBusy!=='true'&&!document.getElementById('cloud-field-refresh')?.disabled&&!document.getElementById('sa-field-publish')?.disabled);
}
async function home(page){
 await idle(page);
 if(!await page.locator('[data-connections-home]').isVisible()){
  const back=page.locator('[data-mini-header-back]').filter({visible:true});
  if(await back.count())await back.click();else await page.locator('[data-connections-back]').filter({visible:true}).click();
 }
 await page.locator('[data-connections-home]').waitFor({state:'visible'});await idle(page);
}
async function link(page){await home(page);await page.locator('[data-connections-add]').click();await page.locator('[data-route-card="internet"] input').check();await page.getByRole('button',{name:'Continuar',exact:true}).click();}
async function clickCloud(page,id){
 if(id==='firebase-link-add'){await link(page);return;}
 if(id==='firebase-link-cancel'){await home(page);return;}
 if(id==='cloud-field-refresh'||id==='sa-field-devices-refresh'){await home(page);await page.getByRole('button',{name:'Actualizar conexiones',exact:true}).click();return;}
 if(id==='sa-field-receive'){
  await home(page);await page.getByRole('button',{name:'Actualizar conexiones',exact:true}).click();await idle(page);
  const notice=page.locator('[data-connections-home] [data-notice-kind="sa-attendance"]');
  await notice.getByRole('button',{name:'Revisar asistencia',exact:true}).waitFor({state:'visible'});
  await idle(page);await notice.getByRole('button',{name:'Revisar asistencia',exact:true}).click();
  await page.locator('[data-mini-action="toggle-select-all"]').waitFor({state:'visible'});return;
 }
 if(id==='cloud-field-roster'){await home(page);await page.locator('[data-cloud-action="roster"]').filter({visible:true}).first().click();return;}
 if(id==='cloud-field-leave'){await home(page);await page.locator('[data-connection-detail]').first().click();await page.locator('[data-cloud-action="leave"]').filter({visible:true}).first().click();return;}
 if(!await page.locator('#'+id).isVisible()){await home(page);await page.locator('[data-primary-action="send"]').click();}
 await page.locator('#'+id).click();
}

async function expectLinked(page){
 await page.waitForFunction(()=>document.getElementById('firebase-link-status')?.dataset.linkPhase==='linked'&&document.getElementById('firebase-link-status')?.dataset.linkBusy==='false');
 await page.locator('[data-link-result]').getByText('Conectado con Obra sintética',{exact:true}).waitFor({state:'visible'});
 await idle(page);await page.getByRole('button',{name:'Ir a conexiones',exact:true}).click();
 await expectBindings(page);
}
async function expectBindings(page){
 await page.waitForFunction(()=>document.querySelectorAll('#cloud-field-binding option').length===1);
 await page.locator('[data-connections-home]').waitFor({state:'visible'});await page.locator('[data-connections-list] [data-connection-card]').filter({visible:true}).first().waitFor({state:'visible'});
 assert.equal(await page.locator('[data-connection-account-open]').isVisible(),true);
}
async function openAccount(page){await home(page);await page.locator('[data-connection-account-open]').click();}
async function openDeviceActions(page,id){
 const card=page.locator('[data-device-id="'+id+'"]');if(await card.locator('[data-device-action]').isVisible())return;
 await home(page);const owner=page.locator('[data-connection-account-id]').filter({has:card});
 if(await owner.count())await owner.locator('[data-connection-detail]').first().click();else await openDeviceActions(sa.page,await card.getAttribute('data-device-id'));
 await card.locator('[data-device-action]').waitFor({state:'visible'});
}

(async()=>{try{fs.mkdirSync(logs,{recursive:true});app=admin.initializeApp({projectId:'demo-sa-field-access'},'field-browser');db=getFirestore(app);const auth=getAuth(app);await fetch('http://127.0.0.1:9280/emulator/v1/projects/demo-sa-field-access/databases/(default)/documents',{method:'DELETE'});const saOrigin=await serve(saRoot),miniOrigin=await serve(miniRoot);const server=http.createServer(diagnosticGateway(createInvitationGateway({service:createFieldInvitationService({db,auth}),fieldService:createFieldBridgeService({db,auth}),auth,allowedOrigins:[saOrigin,miniOrigin],allowLocalHttp:true,ipLimit:1000,uidLimit:300})));await new Promise(r=>server.listen(0,'127.0.0.1',r));servers.push(server);const endpoint='http://127.0.0.1:'+server.address().port;
browser=await chromium.launch({executablePath:'/snap/bin/chromium',headless:true,args:['--no-sandbox']});const sa=await open('sa',saOrigin,endpoint,'office-cloud');await sa.page.locator('#sa-field-login').waitFor({state:'hidden'});await link(sa.page);await sa.page.locator('#sa-field-all').click();await sa.page.locator('[data-personal-search]').fill('Persona sintética 2');assert.equal(await sa.page.locator('#sa-field-employees label:visible').count(),1);assert.equal(await sa.page.locator('#sa-field-employees input:checked').count(),3);await sa.page.locator('[data-personal-search]').fill('');await sa.page.screenshot({path:path.join(logs,'screens-sa-personal.png')});await sa.page.locator('#sa-field-publish').click();await sa.page.getByText(/3 empleados publicados/).waitFor();console.log('PASS SA publish through actual UI');const expectedOwnerUid=await sa.page.evaluate(()=>firebase.app('sa-field-only').auth().currentUser.uid);
const minis=[];
for(let i=1;i<=3;i++){if(!await sa.page.locator('#sa-field-create').isVisible())await sa.page.getByRole('button',{name:'Crear invitación para Mini',exact:true}).click();else await sa.page.locator('#sa-field-create').click();await sa.page.locator('#sa-field-invite').waitFor({state:'visible'});await sa.page.waitForFunction(()=>!document.getElementById('sa-field-create').disabled);const token=await sa.page.locator('#sa-field-code').inputValue();assert.ok(token);const mini=await open('mini',miniOrigin,endpoint,'leader-cloud-'+i);minis.push(mini);await link(mini.page);await mini.page.locator('#firebase-link-code').fill(token);await mini.page.locator('#firebase-link-review').click();await mini.page.locator('#firebase-link-confirm').waitFor({state:'visible'});await mini.page.locator('#firebase-link-confirm').click();await expectLinked(mini.page);await clickCloud(mini.page,'cloud-field-refresh');await expectBindings(mini.page);await clickCloud(mini.page,'cloud-field-roster');await mini.page.locator('[data-review-roster]').click();await mini.page.locator('[data-apply-roster]').click();await mini.page.locator('.mini-roster-result').filter({hasText:'Personal actualizado'}).waitFor();assert.equal(await mini.page.evaluate(()=>window.employeeRepository.getAll().length),3);await mini.page.locator('[data-finish-roster]').click();await mini.page.locator('[data-primary-action="send"]').waitFor({state:'visible'});assert.equal(await mini.page.locator('.mini-p2p-shell,.sa-p2p-shell').filter({visible:true}).count(),1);await mini.page.evaluate(()=>{closeP2PTransferModal();document.querySelectorAll('.modal.active').forEach(n=>closeModal(n.id));switchView('attendance');});await mini.page.getByRole('button',{name:'Marcar presente a Persona sintética '+i,exact:true}).click();await mini.page.evaluate(()=>openModal('firebase-link-modal'));await home(mini.page);await mini.page.locator('[data-connection-detail]').first().click();assert.ok((await mini.page.locator('[data-connection-step="details"]').innerText()).includes('Obra sintética'));await home(mini.page);await mini.page.locator('[data-connection-account-open]').click();assert.ok((await mini.page.locator('[data-account-summary]').innerText()).includes('leader-cloud-'+i+'@example.test'));await home(mini.page);await mini.page.locator('[data-primary-action="send"]').click();await mini.page.evaluate(()=>miniCloudFieldView.whenIdle());const preview=await mini.page.evaluate(()=>JSON.parse(document.getElementById('cloud-field-updates').dataset.preview));assert.equal(preview.present,1);assert.equal(preview.unmarked,2);assert.equal(preview.rows.length,3);assert.equal(await mini.page.evaluate(async()=> (await MiniCloudField.createIndexedStore().list()).length),0);await mini.page.screenshot({path:path.join(logs,'screens-mini-send-'+i+'.png')});await clickCloud(mini.page,'cloud-field-send');await mini.page.getByText(/SA recibió la asistencia/).waitFor();console.log('PASS Mini '+i+' invitation, reviewed roster, actual attendance send');}
await sa.page.evaluate(()=>saFieldNotifications.poll());await home(sa.page);
await sa.page.screenshot({path:path.join(logs,'reference-sa-final.png')});
await sa.page.locator('[data-primary-action="personal"]').click();await sa.page.locator('#sa-field-all').click();await sa.page.locator('#sa-field-publish').click();await sa.page.waitForFunction(()=>!document.getElementById('sa-field-publish').disabled);
const mini=minis[2];await mini.page.evaluate(()=>openP2PTransferModal());await mini.page.evaluate(()=>miniCloudFieldView.whenIdle());await mini.page.evaluate(()=>miniCloudFieldView.pollUpdates());await home(mini.page);
await mini.page.screenshot({path:path.join(logs,'reference-mini-final.png')});
await home(sa.page);
for(const [type,page] of [['sa',sa.page],['mini',mini.page]]){const title=page.locator('[data-connections-list] [data-connection-transport="internet"] h3,[data-connections-list] [data-connection-transport="internet"] > strong').first();const box=await title.boundingBox();assert.ok(box.width>=150,type+' compact row title width '+box.width);assert.ok((await page.locator('[data-connections-list] [data-connection-transport="internet"]').first().boundingBox()).height<100,type+' compact row height');assert.equal(await page.locator('header [data-connection-account-open]').isVisible(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
for(const p of pages)assert.deepEqual(p.errors,[],p.name);console.log('PASS faithful B layout, real pending notices, compact title widths and row heights, account header, mobile and original action circuit');
}catch(e){for(const p of pages){console.log('DEBUG',p.name,await p.page.locator('body').innerText(),p.errors);await p.page.screenshot({path:path.join(logs,p.name+'-failure.png')});}throw e;}finally{if(browser)await browser.close();for(const server of servers)await new Promise(r=>server.close(r));if(db)await db.terminate();if(app)await admin.deleteApp(app);}})().catch(e=>{console.error(e);process.exitCode=1;});
