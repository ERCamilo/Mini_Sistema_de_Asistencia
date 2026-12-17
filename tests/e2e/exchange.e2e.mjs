import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright } from '../tutorials/lib.mjs';

test('La nube y Conexiones comparten acciones y respetan el contexto', async t => {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const html = await readFile('index.html','utf8');
  assert.ok(html.includes('id="mini-exchange"'));
  await page.route('**/*', route => route.abort());
  await page.route('https://mini.test/', route => route.fulfill({contentType:'text/html',body:'<html></html>'}));
  await page.goto('https://mini.test/');
  await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''));
  await page.addStyleTag({path:'firebase-link.css'});
  for (const path of ['attendance-days.js','cloud-field.js','supabase-mini.js']) await page.addScriptTag({path});
  await page.evaluate(() => {
    window.calls = [];
    window.member = null;
    window.change = uid => {
      window.member = {uid, getIdToken:async ()=>'test'};
      window.auth(member);
    };
    const panel = document.getElementById('supabase-mini-panel');
    window.view = MiniSupabaseSync.mount({document, hooks:{
      user:()=>member, subscribe:cb=>window.auth=cb,
      openModal:()=>document.body.append(panel),
      review:async()=>calls.push('review'), notice:message=>calls.push(message),
      build:async(saProjectId,rosterVersion,workDate,deviceId)=>({
        saProjectId, rosterVersion, workDate, deviceId, scope:{ownerUid:member.uid},
        submissionId:crypto.randomUUID(), capturedAt:new Date().toISOString(),
        rows:[{status:'present',number:'1',name:'Prueba',normalHours:8,overtimeHours:0}]
      })
    }, fetchImpl:async (_, init)=>{
      const {action,payload} = JSON.parse(init.body);
      calls.push(action);
      if (action==='submit_attendance') {
        const submissionId = window.retry ? payload.submissionId : 'otro';
        window.retry = true;
        return {ok:true,json:async()=>({ok:true,data:{submissionId}})};
      }
      if(action==='get_roster') await new Promise(resolve=>window.finish=resolve);
      return {ok:true,json:async()=>({ok:true,data:action==='me'?
        {projects:[{saProjectId:'a',nombre:'Torre Norte'},{saProjectId:'b',nombre:'Sur'}]}:{unchanged:true}})};
    }});
  });
  const cloud=page.locator('#mini-cloud');
  await cloud.click();
  await page.locator('#exchange-connect').click();
  assert.deepEqual(await page.evaluate(()=>calls),[]);
  await page.evaluate(()=>change('one'));
  await page.waitForSelector('#supabase-mini-upload:enabled');
  for(const theme of ['dark','light','contrast','sol','ocean']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await cloud.click();
    assert.match(await page.innerText('#mini-exchange'),/Torre Norte/);
    assert.ok(await page.locator('#mini-exchange').evaluate(d=>d.scrollWidth<=d.clientWidth));
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mini-cloud');
  }
  await cloud.click();
  await page.click('#exchange-upload');
  await page.waitForSelector('#supabase-mini-date');
  assert.deepEqual(await page.evaluate(()=>calls),['me']);
  await page.click('#supabase-mini-upload');
  assert.equal(await page.isVisible('#supabase-mini-date'),false);
  await page.click('#supabase-mini-upload');
  assert.equal(await page.isVisible('#supabase-mini-date'),true);
  await page.selectOption('#supabase-mini-project','b');
  await cloud.click();
  assert.match(await page.innerText('#mini-exchange'),/Sur/);
  await page.click('#exchange-download');
  await page.waitForFunction(()=>window.finish);
  await page.evaluate(()=>{view.pullRoster();change('two');change('one');finish()});
  await page.waitForFunction(()=>calls.length===3);
  assert.doesNotMatch(await page.innerText('#supabase-mini-status'),/al día/);
  await page.evaluate(()=>{window.finish=null});
  await page.click('#supabase-mini-roster');
  await page.waitForFunction(()=>window.finish);
  await page.evaluate(()=>finish());
  await page.waitForFunction(()=>document.querySelector('#supabase-mini-status').textContent.includes('al día'));
  await page.setViewportSize({width:390,height:844});
  await page.click('#supabase-mini-upload');
  await page.click('#supabase-mini-preview');
  await page.waitForSelector('#supabase-mini-send');
  await page.evaluate(()=>{view.sendAttendance();view.sendAttendance()});
  await page.waitForSelector('[data-state="failed"]');
  assert.deepEqual(await page.evaluate(()=>calls.slice(4)),['submit_attendance']);
  await page.click('#supabase-mini-send');
  await page.waitForSelector('[data-state="received"]');
  await page.context().setOffline(true);
  await cloud.click();
  assert.match(await page.innerText('#mini-exchange'),/Sin conexión/);
  assert.deepEqual(await page.evaluate(()=>calls),[
    'me','get_roster','me','get_roster','submit_attendance','submit_attendance',
    'Asistencia recibida en Revisiones'
  ]);
});
