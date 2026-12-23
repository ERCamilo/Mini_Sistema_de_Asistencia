import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, serve, PHONE, ROOT } from '../tutorials/lib.mjs';

test('Mini conserva las ediciones reales de la tarjeta al marcar, corregir y quitar una asistencia sin conexión', async t => {
  const { chromium } = await loadPlaywright();
  const server = await serve(ROOT);
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(process.env.MINI_TEST_CHROMIUM ? {
    executablePath: process.env.MINI_TEST_CHROMIUM,
    args:['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu']
  } : {});
  t.after(() => browser.close());
  const context=await browser.newContext({viewport:PHONE,serviceWorkers:'block'});
  await context.route('**/*',route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/manifest.json');
  await page.evaluate(()=>{
    localStorage.setItem('users',JSON.stringify([{id:'local-1',number:'001',name:'Persona ficticia',position:'Ayudante',saProjectId:'PRJ-DEMO',saEmployeeId:'EMP-DEMO'}]));
    localStorage.setItem('tutorialsSeen','["marcar-asistencia"]');
    localStorage.setItem('storageHelpSnoozedUntil',String(Date.now()+864e5));
    localStorage.setItem('checkMode','modal');
    localStorage.setItem('mini-cloud-device-v1','device-demo');
    localStorage.setItem('mini-cloud-device-name-v1','Mini Demo');
  });
  await page.goto(base+'/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('#storage-mode-hint')?.textContent.includes('días guardados'));
  if(await page.isVisible('#mini-welcome-name')){
    await page.fill('#mini-welcome-name','Mini Demo');
    await page.click('.mini-welcome-submit');
  }
  await context.setOffline(true);
  await page.click('#nav-attendance');
  await page.click('.user-card .check-box');
  await page.click('.user-card .hours-badge');
  await page.locator('#hours-slider').evaluate(input=>{input.value='5.5';input.dispatchEvent(new Event('input'));});
  await page.click('#btn-save-hours');
  assert.match(await page.locator('.user-card .hours-badge').innerText(),/5.5h/);
  await page.click('.user-card .check-box');
  await page.click('#qa-delete');
  await page.waitForFunction(()=>!document.querySelector('.user-card .hours-badge'));
  await page.evaluate(()=>attendanceStorage.current().flush());
  const auditState=async()=>page.evaluate(async()=>{
    const backend=await MiniData.openIdbBackend(indexedDB);
    const items=await MiniData.listAuditEvents(backend);
    return items.map(item=>({remote:item.remote,...item.event})).sort((a,b)=>a.occurredAt.localeCompare(b.occurredAt));
  });
  const events=await auditState();
  assert.deepEqual(events.map(event=>event.eventType),['attendance.mark','attendance.edit','attendance.clear']);
  assert.deepEqual(events.map(event=>event.after.totalHours),[8,5.5,0]);
  assert.equal(events[1].before.totalHours,8);
  assert.equal(events[2].after.status,'unmarked');
  assert.ok(events.every(event=>event.employeeId==='EMP-DEMO'&&event.projectId==='PRJ-DEMO'&&event.device.id==='device-demo'&&!event.remote&&!event.actor.uid));
  await context.setOffline(false);
  await page.reload({waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelector('#storage-mode-hint')?.textContent.includes('días guardados'));
  assert.deepEqual(await auditState(),events);
  assert.equal(await page.locator('.user-card .hours-badge').count(),0);
  assert.deepEqual(errors,[]);
});
