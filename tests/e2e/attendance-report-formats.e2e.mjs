import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { loadPlaywright, serve, ROOT } from '../tutorials/lib.mjs';
let browser, server, base;
const evidence = process.env.REPORT_EVIDENCE_DIR;
before(async () => { const { chromium } = await loadPlaywright(); server = await serve(ROOT); base = `http://127.0.0.1:${server.address().port}/`; browser = await chromium.launch(); if (evidence) await mkdir(evidence, { recursive: true }); });
after(async () => { await browser?.close(); server?.close(); });
async function device(width = 390, theme = 'dark', staleModel = false, clock = null, missingAsset = null, staleFileController = false, serviceWorkers = 'block') {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers, reducedMotion: 'reduce', acceptDownloads: true, ...(clock ? { timezoneId: clock.zone } : {}) });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  const page = await context.newPage(), errors = [];
  if (missingAsset) await page.route('**/' + missingAsset, route => route.abort());
  if (staleFileController) {
    const source = await readFile(new URL('../../attendance-report-files.js', import.meta.url), 'utf8');
    const fixture = source + '\nfor (const key of ["buildPdfFile", "buildExcelFile"]) delete window.AttendanceReportFiles[key];';
    await page.route('**/attendance-report-files.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
  }
  if (clock) await page.clock.install({ time: new Date(clock.time) });
  if (staleModel) {
    // Keep the current implementation but simulate an incompatible cached API contract.
    const source = await readFile(new URL('../../attendance-report.js', import.meta.url), 'utf8');
    const fixture = source + '\n' + JSON.stringify(staleModel) + '.forEach(key => { delete window.AttendanceReport[key]; });';
    await page.route('**/attendance-report.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
  }
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + 'manifest.json');
  await page.evaluate(theme => {
    localStorage.setItem('appTheme', theme); localStorage.setItem('tutorialsSeen', '["marcar-asistencia"]');
    localStorage.setItem('storageHelpSnoozedUntil', String(Date.now() + 864e5));
    localStorage.setItem('local_work_contexts_v1', JSON.stringify([{ id: 'n', name: 'Obra Norte', type: 'project', schemaVersion: 1 }, { id: 's', name: 'Obra Sur', type: 'project', schemaVersion: 1 }]));
    localStorage.setItem('local_work_active_context_v1', 'n');
    localStorage.setItem('users', JSON.stringify([
      { id: 'a', number: '001', name: 'Ana José Ríos', position: 'Oficial', workContextId: 'n' },
      { id: 'b', number: '002', name: 'Beto NombreLargoSinEspaciosParaProbarElAncho', position: 'Ayudante', workContextId: 'n' },
      { id: 'c', number: '003', name: 'Otro equipo', workContextId: 's' }
    ]));
    localStorage.setItem('attendance', JSON.stringify({ '2026-10-01': { a: { status: 'present', hours: 0 }, b: { status: 'present', hours: 12 }, c: { status: 'present', hours: 99 } }, '2026-10-08': { a: { status: 'present', hours: 4 } } }));
  }, theme);
  await page.goto(base, { waitUntil: 'networkidle' });
  if (missingAsset) assert.deepEqual(errors, [], 'missing format assets must not interrupt Mini startup');
  await page.fill('#mini-welcome-name', 'Reportes'); await page.click('.mini-welcome-submit');
  await page.waitForFunction(() => localDbReady);
  await page.click('#nav-more'); await page.click('#settings-reports');
  return { page, context, errors };
}
async function openPreview(page) {
  if (!(await page.locator('#report-preview').evaluate(details => details.open))) await page.click('#report-preview > summary');
}
async function openOptions(page) {
  if (!(await page.locator('#report-options').evaluate(details => details.open))) await page.click('#report-options > summary');
}
async function period(page) {
  await page.evaluate(() => { for (const [id, value] of [['report-from', '2026-10-01'], ['report-to', '2026-10-08']]) { const input = document.getElementById(id); input.value = AttendanceReport.formatReportDate(value); input.dispatchEvent(new Event('change', { bubbles: true })); } });
}
test('format selection opens actions without automatically downloading or sharing', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page);
    const downloads = []; page.on('download', file => downloads.push(file));
    await page.evaluate(() => { window.__shared = []; Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); Object.defineProperty(navigator, 'share', { configurable: true, value: data => { __shared.push(data); return Promise.resolve(); } }); });
    for (const [button, title, extension] of [['pdf', 'PDF', 'pdf'], ['excel', 'Excel', 'xlsx'], ['csv', 'CSV', 'csv']]) {
      assert.equal(await page.locator('#btn-report-' + button + ' svg').count(), 1);
      await page.click('#btn-report-' + button);
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
      assert.equal(await page.textContent('#report-file-title'), title);
      assert.match(await page.textContent('#report-file-name'), new RegExp('\\.' + extension + '$'));
      assert.equal(await page.isVisible('#report-file-share'), button !== 'excel');
      assert.equal(await page.isVisible('#report-file-whatsapp'), button !== 'excel');
      assert.equal(downloads.length, 0); assert.equal(await page.evaluate(() => __shared.length), 0);
      await page.click('#report-file-close');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-report-' + button);
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

async function ready(page, format) {
  await page.click('#btn-report-' + format);
  await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
}
async function bytes(download) {
  const chunks = []; for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}
test('PDF and CSV handoffs use fresh gestures and the same actual File for share, WhatsApp and download', async () => {
  for (const format of ['pdf', 'csv']) {
    const { page, context, errors } = await device();
    try {
      await period(page); await openOptions(page); await page.locator('[data-report-person="b"]').uncheck();
      await openPreview(page); await page.click('[data-report-mode="week"]'); await page.click('#report-week-next');
      await page.evaluate(() => {
        window.__shared = []; window.__downloaded = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files[0] instanceof File });
        Object.defineProperty(navigator, 'share', { configurable: true, value: ({ files }) => { __shared.push({ file: files[0], active: navigator.userActivation.isActive }); return Promise.resolve(); } });
        const create = URL.createObjectURL.bind(URL); URL.createObjectURL = file => { __downloaded.push(file); return create(file); };
      });
      await ready(page, format);
      await page.evaluate(() => { users.find(person => person.id === 'a').name = 'Changed after preparation'; attendanceRepository.setRecord('a', '2026-10-01', 'present', 80); });
      assert.equal(await page.evaluate(() => __shared.length), 0);
      for (const action of ['share', 'whatsapp']) {
        await page.click('#report-file-' + action);
        await page.waitForFunction(() => document.getElementById('report-file-message').textContent.includes('Selector cerrado'));
      }
      const downloaded = page.waitForEvent('download'); await page.click('#report-file-download');
      const download = await downloaded, content = await bytes(download);
      const payload = await page.evaluate(async () => ({ names: __shared.map(item => item.file.name), types: __shared.map(item => item.file.type), fresh: __shared.every(item => item.active),
        same: __shared[0].file === __shared[1].file && __shared[0].file === __downloaded[0], text: await __shared[0].file.text(), scope: document.getElementById('report-file-scope').textContent }));
      assert.equal(payload.same, true); assert.equal(payload.fresh, true);
      assert.deepEqual(payload.names, Array(2).fill('asistencia_2026-10-01_a_2026-10-08.' + format));
      assert.deepEqual(payload.types, Array(2).fill(format === 'pdf' ? 'application/pdf' : 'text/csv'));
      assert.match(payload.scope, /1 personas.*2026-10-01.*2026-10-08/);
      assert.doesNotMatch(payload.text, /Beto|Otro equipo|Changed after preparation/);
      if (format === 'pdf') { assert.ok(content.toString().startsWith('%PDF-')); assert.match(payload.text, /Ana Jose Rios/); assert.match(payload.text, /2026-10-01  a  2026-10-08/); }
      else { assert.deepEqual([...content.subarray(0, 3)], [239, 187, 191]); assert.match(payload.text, /01-10-2026 Horas/); assert.match(payload.text, /08-10-2026 Jornadas/); assert.match(payload.text, /Ana José Ríos/); assert.match(payload.text, /"Oficial",0,0,,/); assert.match(payload.text, /,4,0.5,2,4,0,0.5\r\n/); }
      assert.doesNotMatch(await page.textContent('#report-file-message'), /enviado|entregado|compartido ✓/i);
      assert.equal(download.suggestedFilename(), payload.names[0]); assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('cancel, denied share and unsupported hosts preserve manual download without false confirmation', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page); const downloads = []; page.on('download', file => downloads.push(file));
    await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true }); Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new DOMException('Cancelled', 'AbortError')) }); });
    await ready(page, 'csv'); await page.click('#report-file-whatsapp');
    await page.waitForFunction(() => document.getElementById('report-file-message').textContent.startsWith('Cancelado'));
    assert.equal(downloads.length, 0); assert.equal(await page.isEnabled('#report-file-download'), true);
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) }));
    await page.click('#report-file-share');
    await page.waitForFunction(() => document.getElementById('report-file-message').textContent.includes('no permitió compartir'));
    assert.equal(downloads.length, 0); assert.match(await page.textContent('#report-file-message'), /descargar.*manualmente/);
    await page.click('#report-file-close');
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }));
    await ready(page, 'pdf'); assert.equal(await page.isDisabled('#report-file-share'), true); assert.equal(await page.isDisabled('#report-file-whatsapp'), true);
    assert.match(await page.textContent('#report-file-message'), /Descarga el archivo.*manualmente/);
    const downloaded = page.waitForEvent('download'); await page.click('#report-file-download'); assert.ok((await bytes(await downloaded)).toString().startsWith('%PDF-'));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Escape, backdrop and return navigation invalidate late preparation without reopening the menu', async () => {
  for (const close of ['escape', 'backdrop', 'back']) {
    const { page, context, errors } = await device();
    try {
      await period(page);
      await page.evaluate(() => { window.__resolveReport = null; const build = loadXLSX; loadXLSX = () => new Promise(resolve => { __resolveReport = async () => resolve(await build()); }); });
      await page.click('#btn-report-excel'); await page.waitForFunction(() => !!__resolveReport);
      assert.equal(await page.isDisabled('#report-file-download'), true);
      if (close === 'escape') await page.keyboard.press('Escape');
      else if (close === 'backdrop') await page.locator('#modal-report-whatsapp').click({ position: { x: 2, y: 2 } });
      else { await page.waitForFunction(() => history.state?.miniBackGuard === true); await page.evaluate(() => history.back()); }
      assert.equal(await page.isVisible('#modal-report-whatsapp'), false);
      await page.evaluate(() => __resolveReport()); await page.waitForTimeout(100);
      assert.equal(await page.isVisible('#modal-report-whatsapp'), false); assert.equal(await page.isDisabled('#report-file-download'), true);
      assert.equal(await page.evaluate(() => currentView), 'reports', 'modal closes before leaving reports');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('approved format SVGs and action sheet are accessible at 320px in all five themes', async () => {
  for (const theme of ['dark', 'light', 'contrast', 'ocean', 'sol']) {
    const { page, context, errors } = await device(320, theme);
    try {
      await period(page);
      const icons = await page.locator('.report-file-icon').evaluateAll(nodes => nodes.map(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height, hidden: node.getAttribute('aria-hidden') })));
      assert.equal(icons.length, 3); icons.forEach(icon => assert.deepEqual(icon, { width: 24, height: 24, hidden: 'true' }));
      await page.focus('#btn-report-csv'); await page.keyboard.press('Enter');
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
      const dimensions = await page.locator('#modal-report-whatsapp button').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })));
      dimensions.forEach(target => assert.ok(target.width >= 44 && target.height >= 44));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      if (process.env.AXE_PATH) {
        await page.addScriptTag({ path: process.env.AXE_PATH });
        const violations = await page.evaluate(async () => (await axe.run(document.getElementById('modal-report-whatsapp'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) })));
        assert.deepEqual(violations, [], theme);
      }
      if (evidence && ['dark', 'light'].includes(theme)) { await page.screenshot({ path: evidence + '/format-actions-320-' + theme + '.png' }); await page.click('#report-file-close'); await page.screenshot({ path: evidence + '/formats-320-' + theme + '.png' }); }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('preparation failure leaves no stale file action and a later format can recover', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page);
    const downloads = []; page.on('download', file => downloads.push(file));
    await page.evaluate(() => { loadJsPDF = async () => { throw new Error('Synthetic library failure'); }; });
    await page.click('#btn-report-pdf');
    await page.waitForFunction(() => document.getElementById('report-file-message').textContent.includes('No se pudo preparar'));
    for (const action of ['download', 'share', 'whatsapp']) assert.equal(await page.isDisabled('#report-file-' + action), true);
    assert.equal(await page.textContent('#report-file-name'), ''); assert.equal(downloads.length, 0);
    await page.click('#report-file-close'); await ready(page, 'csv');
    assert.match(await page.textContent('#report-file-name'), /\.csv$/);
    assert.equal(downloads.length, 0); assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


for (const unavailable of ['attendance-report-files.js', 'attendance-report-ui.js']) {
  test('missing ' + unavailable + ' keeps Mini usable and disables all report exports', async () => {
    const { page, context, errors } = await device(390, 'dark', false, null, unavailable);
    try {
      for (const id of ['btn-report-pdf', 'btn-report-excel', 'btn-report-csv']) {
        assert.equal(await page.isEnabled('#' + id), false, id);
      }
      assert.equal(await page.isVisible('#report-repair'), true);
      await page.click('#nav-attendance');
      assert.equal(await page.isVisible('#attendance-view'), true);
      await page.click('#nav-employees');
      assert.equal(await page.isVisible('#employees-view'), true);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
}

test('an older file controller with mount but without builders delegates to repair', async () => {
  const { page, context, errors } = await device(390, 'dark', false, null, null, true);
  try {
    await period(page);
    assert.equal(await page.evaluate(() => typeof AttendanceReportFiles.mount), 'function');
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()?.rows.length), 2);
    for (const format of ['pdf', 'excel', 'csv']) assert.equal(await page.isEnabled('#btn-report-' + format), false, format);
    assert.equal(await page.isVisible('#report-repair'), true);
    await page.evaluate(() => { window.__reportRepairClicks = 0; MiniUpdates.check = () => { __reportRepairClicks++; }; });
    await page.click('#report-repair');
    assert.equal(await page.evaluate(() => __reportRepairClicks), 1);
    assert.equal(await page.isVisible('#modal-report-whatsapp'), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('the installed Service Worker can generate fresh PDF, Excel and CSV after a cold offline reload', async () => {
  const { page, context, errors } = await device(390, 'light', false, null, null, false, 'allow');
  try {
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    const prior = await page.evaluate(() => JSON.stringify(attendanceRepository.getAll()));
    await context.setOffline(true);
    const response = await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    assert.equal(response.fromServiceWorker(), true);
    await page.waitForFunction(() => typeof localDbReady !== 'undefined' && localDbReady);
    await page.click('#nav-more');
    await page.click('#settings-reports');
    await period(page);
    for (const [format, extension] of [['pdf', 'pdf'], ['excel', 'xlsx'], ['csv', 'csv']]) {
      await page.click('#btn-report-' + format);
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled
        || document.getElementById('report-file-message').textContent.includes('No se pudo preparar'));
      assert.equal(await page.locator('#report-file-download').isEnabled(), true,
        format + ': ' + await page.textContent('#report-file-message'));
      const event = page.waitForEvent('download');
      await page.click('#report-file-download');
      const download = await event, content = await bytes(download);
      assert.equal(download.suggestedFilename(), 'asistencia_2026-10-01_a_2026-10-08.' + extension);
      assert.ok(content.length > 100);
      if (format === 'pdf') assert.equal(content.subarray(0, 5).toString(), '%PDF-');
      if (format === 'excel') assert.deepEqual([...content.subarray(0, 4)], [80, 75, 3, 4]);
      if (format === 'csv') {
        assert.deepEqual([...content.subarray(0, 3)], [239, 187, 191]);
        assert.match(content.toString(), /Ana José Ríos/);
        assert.doesNotMatch(content.toString(), /Otro equipo/);
      }
      await page.click('#report-file-close');
    }
    assert.equal(await page.evaluate(() => JSON.stringify(attendanceRepository.getAll())), prior);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
