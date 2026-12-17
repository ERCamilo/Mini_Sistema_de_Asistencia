import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, serve, ROOT, PHONE } from '../tutorials/lib.mjs';
test('OCR full Mini: guest sees useful feedback, manual draft survives, authenticated photo uses Worker', {timeout:60000}, async()=>{
 const {chromium}=await loadPlaywright(),browser=await chromium.launch(process.env.MINI_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.MINI_CHROMIUM_EXECUTABLE_PATH}:{});
 const server=await serve(ROOT),base='http://127.0.0.1:'+server.address().port;
 const context=await browser.newContext({viewport:PHONE,serviceWorkers:'block'});
 let requests=0,rateLimited=false;
 try{
  await context.addInitScript(()=>{window.fixtureOcrAuth={currentUser:null};});
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===base)return route.continue();
   if(url.href==='https://ocr-api.erlin.do/v1/employees/ocr'){
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':base,'access-control-allow-methods':'POST','access-control-allow-headers':'Authorization,Content-Type'}});
    requests++;assert.equal(route.request().headers().authorization,'Bearer synthetic-token');
    assert.equal(route.request().headers()['x-api-key'],undefined);
    assert.match(route.request().postDataJSON().imageBase64,/^\/9j\//);
    return route.fulfill({status:rateLimited?429:200,headers:{'access-control-allow-origin':base},json:rateLimited?{ok:false,error:'RATE_LIMITED'}:{ok:true,employees:[{name:'Ana OCR',number:'37',position:'',sueldo:''}]}});
   }
   return route.abort();
  });
  const page=await context.newPage();await page.goto(base);
  await page.locator('#mini-welcome-name').fill('OCR QA');await page.locator('.mini-welcome-submit').click();
  await page.waitForTimeout(1300);await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await page.evaluate(()=>{openDraftImportModal();window.MiniFirebaseSdk={getFieldAuth:()=>window.fixtureOcrAuth};});
  await page.locator('#draft-import-rows input[data-field="name"]').first().fill('Empleado manual');
  await page.locator('#btn-draft-photo').click();
  assert.match(await page.locator('#draft-import-msg').textContent(),/Inicia sesión/);assert.equal(requests,0);
  assert.equal(await page.locator('#draft-import-rows input[data-field="name"]').first().inputValue(),'Empleado manual');
  await page.evaluate(()=>{fixtureOcrAuth.currentUser={uid:'test-a',getIdToken:async()=> 'synthetic-token'};});
  const bytes=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=16;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,16,16);return c.toDataURL('image/png').split(',')[1];});
  const photo={name:'test.png',mimeType:'image/png',buffer:Buffer.from(bytes,'base64')};
  await page.locator('#ocr-photo-input').setInputFiles(photo);
  await page.waitForFunction(()=>document.querySelector('#draft-import-msg').textContent.includes('importados'));
  assert.equal(requests,1);
  assert.deepEqual(await page.locator('#draft-import-rows input[data-field="name"]').evaluateAll(nodes=>nodes.map(n=>n.value)),['Empleado manual','Ana OCR']);
  rateLimited=true;await page.locator('#ocr-photo-input').setInputFiles(photo);
  await page.waitForFunction(()=>document.querySelector('#draft-import-msg').textContent.includes('límite'));
  assert.equal(requests,2);assert.deepEqual(await page.locator('#draft-import-rows input[data-field="name"]').evaluateAll(nodes=>nodes.map(n=>n.value)),['Empleado manual','Ana OCR']);
  assert.equal(await page.locator('#btn-draft-photo').isEnabled(),true);
 } finally {await context.close();await browser.close();await new Promise(resolve=>server.close(resolve));}
});
