import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { loadPlaywright, serve, ROOT } from '../tutorials/lib.mjs';
let browser, server, base;
const evidence = process.env.REPORT_EVIDENCE_DIR;
before(async () => { const { chromium } = await loadPlaywright(); server = await serve(ROOT); base = `http://127.0.0.1:${server.address().port}/`; browser = await chromium.launch(); if (evidence) await mkdir(evidence, { recursive: true }); });
after(async () => { await browser?.close(); server?.close(); });
async function device(width = 390, theme = 'dark', staleModel = false, clock = null, omitPreview = false) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce', acceptDownloads: true, ...(clock ? { timezoneId: clock.zone } : {}) });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  const page = await context.newPage(), errors = [];
  if (omitPreview) await page.route('**/attendance-report-ui.js', route => route.abort());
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
  if (omitPreview) assert.deepEqual(errors, [], 'a missing preview must not interrupt application startup');
  await page.fill('#mini-welcome-name', 'Reportes'); await page.click('.mini-welcome-submit');
  await page.waitForFunction(() => localDbReady);
  await page.click('#nav-more'); await page.click('#settings-reports');
  return { page, context, errors };
}

test('missing report preview asset preserves Mini and never exports an unchecked selection', async () => {
  const { page, context, errors } = await device(390, 'dark', false, null, true);
  try {
    assert.equal(await page.evaluate(() => window.AttendanceReportUI), undefined);
    assert.match(await page.textContent('#report-msg'), /Renueva la aplicación/);
    assert.equal(await page.isVisible('#report-repair'), true);
    for (const id of ['report-from', 'report-to', 'report-expected', 'btn-report-pdf', 'btn-report-excel']) {
      assert.equal(await page.isEnabled('#' + id), false, id);
    }
    await page.click('#nav-attendance');
    assert.equal(await page.isVisible('#attendance-view'), true);
    await page.click('#nav-employees');
    assert.equal(await page.isVisible('#employees-view'), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
async function openPreview(page) {
  if (!(await page.locator('#report-preview').evaluate(details => details.open))) await page.click('#report-preview > summary');
}
async function openOptions(page) {
  if (!(await page.locator('#report-options').evaluate(details => details.open))) await page.click('#report-options > summary');
}
async function period(page) {
  await page.evaluate(() => { for (const [id, value] of [['report-from', '2026-10-01'], ['report-to', '2026-10-08']]) { const input = document.getElementById(id); input.value = AttendanceReport.formatReportDate(value); input.dispatchEvent(new Event('change', { bubbles: true })); } });
}
test('selected-period preview keeps Sunday Nov 1–5 together and navigates seven-day windows', async () => {
  const { page, context, errors } = await device();
  try {
    const before = await page.evaluate(() => JSON.stringify(attendanceRepository.getAll()));
    const range = async (from, to) => page.evaluate(({ from, to }) => {
      for (const [id, value] of [['report-from', from], ['report-to', to]]) {
        const input = document.getElementById(id); input.value = AttendanceReport.formatReportDate(value); input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, { from, to });
    const dates = () => page.locator('.report-week-table thead th[aria-label]').evaluateAll(cells => cells.map(cell => cell.getAttribute('aria-label')));
    await range('2026-11-01', '2026-11-05');
    await openPreview(page); await page.click('[data-report-mode="week"]');
    assert.deepEqual(await dates(), ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']);
    assert.match(await page.textContent('#report-week-label'), /Semana 1 de 1/);
    assert.equal(await page.isDisabled('#report-week-prev'), true);
    assert.equal(await page.isDisabled('#report-week-next'), true);
    await range('2026-10-01', '2026-10-15');
    const captured = await page.evaluate(() => JSON.stringify(reportPreview.getSnapshot()));
    const total = await page.textContent('#report-period-total');
    assert.match(total, /2 jornadas/);
    assert.equal((await dates()).length, 7);
    await page.click('#report-week-next');
    assert.equal((await dates())[0], '2026-10-08');
    assert.equal((await dates()).length, 7);
    await page.click('#report-week-next');
    assert.deepEqual(await dates(), ['2026-10-15']);
    assert.match(await page.textContent('#report-week-label'), /Semana 3 de 3/);
    assert.equal(await page.isDisabled('#report-week-next'), true);
    assert.equal(await page.textContent('#report-period-total'), total);
    assert.equal(await page.evaluate(() => JSON.stringify(reportPreview.getSnapshot())), captured);
    await page.click('#report-week-prev');
    assert.equal((await dates())[0], '2026-10-08');
    await range('2026-11-01', '2026-11-05');
    assert.match(await page.textContent('#report-week-label'), /Semana 1 de 1/);
    assert.equal((await dates()).length, 5, 'changing the range resets the visible window');
    assert.equal(await page.evaluate(() => JSON.stringify(attendanceRepository.getAll())), before);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('report matrix: five themes, real summary/week totals, pinned identity, 36/48px columns and bounded scrolling', async () => {
  for (const width of [320, 390, 736, 1200]) for (const theme of ['dark', 'light', 'contrast', 'ocean', 'sol']) {
    const { page, context, errors } = await device(width, theme);
    try {
      const defaults = await page.evaluate(() => ({ from: document.getElementById('report-from').value, to: document.getElementById('report-to').value, today: LocalDate.toLocalDateKey() }));
      assert.equal(defaults.to, defaults.today.split('-').reverse().join('-')); assert.equal(defaults.from, '01-' + defaults.today.slice(5, 7) + '-' + defaults.today.slice(0, 4));
      const before = await page.evaluate(() => JSON.stringify(attendanceRepository.getAll()));
      await period(page);
      if (evidence && width === 390 && ['light', 'dark'].includes(theme)) {
        await page.setViewportSize({ width, height: 900 }); await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: evidence + '/report-collapsed-390-' + theme + '.png' });
        await page.screenshot({ path: evidence + '/report-existing-actions-390-' + theme + '.png' });
      }
      await openPreview(page);
      if (evidence && width === 390 && ['light', 'dark'].includes(theme)) await page.screenshot({ path: evidence + '/report-expanded-390-' + theme + '.png' });
      assert.match(await page.textContent('#report-period-total'), /2 jornadas/);
      if (evidence && width === 390 && theme === 'dark') await page.screenshot({ path: evidence + '/report-summary-390-dark.png', fullPage: false });
      await openOptions(page);
      await page.selectOption('#report-name-mode', 'first');
      assert.equal(await page.locator('[data-report-row="a"] .report-employee-name').textContent(), 'Ana');
      await page.selectOption('#report-name-mode', 'initials');
      assert.equal(await page.locator('[data-report-row="a"] .report-employee-name').textContent(), 'AJR');
      assert.equal(await page.locator('[data-report-row="a"] .report-employee-number').textContent(), '001');
      await page.selectOption('#report-name-mode', 'full');
      await openPreview(page); await page.click('[data-report-mode="week"]');
      await page.waitForTimeout(60);
      assert.equal(await page.locator('[data-report-row="a"] [data-value="0"]').count(), 1);
      assert.ok(await page.locator('[data-report-row="a"] .is-missing').count());
      assert.match(await page.textContent('#report-week-label'), /Semana 1 de 2/);
      for (const density of ['36', '48']) {
        await page.selectOption('#report-density', density);
        await page.waitForTimeout(50);
        const g = await page.evaluate(() => {
          const scroll = document.getElementById('report-scroll'), table = document.querySelector('.report-week-table');
          return { pageOverflow: document.documentElement.scrollWidth > innerWidth,
            dayWidth: table.querySelector('tbody tr td').getBoundingClientRect().width,
            font: parseFloat(getComputedStyle(table.querySelector('tbody tr td')).fontSize),
            headerFont: parseFloat(getComputedStyle(table.querySelector('thead th')).fontSize),
            targets: [...document.querySelectorAll('#reports-view button, #reports-view input, #reports-view select, #reports-view summary')].filter(node => node.getClientRects().length && node.type !== 'checkbox').map(node => ({ id: node.id, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })),
            max: scroll.scrollWidth - scroll.clientWidth, controls: !document.getElementById('report-scroll-controls').hidden };
        });
        assert.equal(g.pageOverflow, false, `${width}/${theme} has no page overflow`);
        assert.ok(Math.abs(g.dayWidth - Number(density)) < 1, `${width}/${theme}: actual day width ${g.dayWidth}, requested ${density}`);
        assert.ok(g.font >= 14); assert.ok(g.headerFont >= 11); assert.equal(g.controls, g.max > 1);
        for (const target of g.targets) assert.ok(target.width >= 44 && target.height >= 44, JSON.stringify(target));
      }
      if (await page.isVisible('#report-scroll-controls')) {
        await page.focus('#report-scroll'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
        assert.ok(await page.evaluate(() => document.getElementById('report-scroll').scrollLeft > 0), 'keyboard scrolls the bounded table');
        await page.evaluate(() => { document.getElementById('report-scroll').scrollLeft = 0; }); await page.waitForTimeout(70);
        const x = (await page.locator('[data-report-row="a"] .report-identity').boundingBox()).x;
        assert.equal(await page.isDisabled('#report-scroll-left'), true);
        await page.evaluate(() => { const s = document.getElementById('report-scroll'); s.scrollLeft = s.scrollWidth; });
        await page.waitForTimeout(80);
        assert.equal(await page.isDisabled('#report-scroll-right'), true);
        assert.ok(Math.abs((await page.locator('[data-report-row="a"] .report-identity').boundingBox()).x - x) < 1);
        await page.click('#report-scroll-left');
      }
      await page.click('#report-week-next');
      assert.match(await page.textContent('#report-week-label'), /Semana 2 de 2/);
      assert.equal(await page.isDisabled('#report-week-next'), true);
      assert.match(await page.textContent('#report-period-total'), /2 jornadas/, 'period total is not replaced by the week total');
      if (evidence && width === 390 && theme === 'dark') await page.screenshot({ path: evidence + '/report-week-390-dark.png' });
      assert.equal(await page.evaluate(() => JSON.stringify(attendanceRepository.getAll())), before);
      await page.setViewportSize({ width: 1200, height: 844 }); await page.waitForTimeout(70);
      assert.equal(await page.isVisible('#report-scroll-controls'), false, 'resize hides arrows when no overflow remains');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('live data, stale selection, changed/missing context, empty/invalid period and calendar callback cannot export a stale view', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page);
    await page.evaluate(() => attendanceRepository.setRecord('a', '2026-10-01', 'present', 8));
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot().rows[0].hours[0]), 8);
    await page.evaluate(() => employeeRepository.remove('b'));
    assert.equal(await page.isDisabled('#btn-report-pdf'), true);
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
    await page.click('#report-review');
    assert.deepEqual(await page.evaluate(() => reportPreview.getSnapshot().scope.employeeIds), ['a']);
    await page.evaluate(() => workContextManager.setActive('s'));
    assert.equal(await page.isDisabled('#btn-report-excel'), true);
    await page.click('#report-review');
    assert.deepEqual(await page.evaluate(() => reportPreview.getSnapshot().scope.employeeIds), ['c']);
    await page.evaluate(() => workContextManager.setActive('missing'));
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
    assert.match(await page.textContent('#report-msg'), /obra.*no está disponible/);
    await page.evaluate(() => workContextManager.setActive('n'));
    await page.click('#report-review');
    await page.click('#report-from');
    await page.waitForSelector('#modal-date-jump.active');
    await page.evaluate(() => pickDate('2026-10-02'));
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot().from), '2026-10-02');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'report-from');
    await page.click('#report-to'); await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#modal-date-jump.active'), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'report-to');
    await page.evaluate(() => { const input = document.getElementById('report-to'); input.value = '30-02-2026'; input.dispatchEvent(new Event('change')); });
    assert.equal(await page.isDisabled('#btn-report-pdf'), true);
    await period(page);
    await openOptions(page); await page.click('#report-select-none');
    assert.equal(await page.isDisabled('#btn-report-excel'), true);
    await page.click('#report-select-all');
    assert.equal(await page.isEnabled('#btn-report-excel'), true);
    await page.evaluate(() => { window.__getContext = workContextManager.getActive; workContextManager.getActive = () => { throw new Error('Synthetic read failure'); }; reportPreview.refresh(); });
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null, 'reader failures clear export authority');
    await page.selectOption('#report-name-mode', 'initials');
    for (const format of ['pdf', 'excel', 'csv']) assert.equal(await page.isDisabled('#btn-report-' + format), true, 'presentation changes cannot re-enable a failed data read');
    assert.equal(await page.isDisabled('#report-select-all'), true);
    assert.equal(await page.textContent('#report-people-list'), '', 'failed reads do not leave stale people controls');
    await page.evaluate(() => { workContextManager.getActive = __getContext; reportPreview.refresh(); });
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('report controls start compact with canonical dates and the existing PDF and Excel actions', async () => {
  const { page, context, errors } = await device();
  try {
    assert.equal(await page.locator('#report-preview').evaluate(node => node.tagName), 'DETAILS');
    assert.equal(await page.locator('#report-preview').evaluate(node => node.open), false);
    assert.equal(await page.isVisible('[data-report-mode="week"]'), false);
    for (const format of ['pdf', 'excel', 'csv']) assert.equal(await page.isVisible('#btn-report-' + format), true);
    const dates = await page.evaluate(() => ({ from: document.getElementById('report-from').value, to: document.getElementById('report-to').value, today: LocalDate.toLocalDateKey() }));
    assert.equal(dates.to, dates.today.split('-').reverse().join('-'));
    assert.equal(dates.from, '01-' + dates.today.slice(5, 7) + '-' + dates.today.slice(0, 4));
    await page.locator('#report-from').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.isVisible('#modal-date-jump.active'), true);
    await page.evaluate(() => pickDate('2028-02-29'));
    assert.equal(await page.inputValue('#report-from'), '29-02-2028');
    await page.click('#report-from');
    assert.equal(await page.locator('#datejump-grid .dj-selected').textContent(), '29');
    assert.match(await page.textContent('#datejump-month-year'), /Febrero 2028/);
    await page.keyboard.press('Escape');
    await period(page);
    assert.equal(await page.inputValue('#report-from'), '01-10-2026');
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot().from), '2026-10-01');
    await page.locator('#report-preview > summary').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.isVisible('[data-report-mode="week"]'), true);
    await openPreview(page); await page.click('[data-report-mode="week"]');
    await page.waitForFunction(() => !document.getElementById('report-scroll-controls').hidden);
    await page.evaluate(() => { const input = document.getElementById('report-to'); input.value = '15-10-2026'; input.dispatchEvent(new Event('change')); });
    assert.equal(await page.locator('#report-preview').evaluate(node => node.open), true, 'refresh preserves disclosure');
    await page.click('#report-preview > summary');
    await openPreview(page); await page.waitForFunction(() => !document.getElementById('report-scroll-controls').hidden);
    assert.equal(await page.isDisabled('#report-scroll-right'), false, 'expansion recalculates overflow');
    await page.click('#report-preview > summary');
    await openOptions(page); await page.click('#report-select-none');
    for (const id of ['pdf', 'excel', 'csv']) assert.equal(await page.isDisabled('#btn-report-' + id), true);
    await page.click('#report-select-all');
    await page.evaluate(() => { const input = document.getElementById('report-to'); input.value = '29-02-2026'; input.dispatchEvent(new Event('change')); });
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
    for (const format of ['pdf', 'excel', 'csv']) assert.equal(await page.isDisabled('#btn-report-' + format), true);
    await page.evaluate(() => { const input = document.getElementById('report-to'); input.value = '30-09-2026'; input.dispatchEvent(new Event('change')); });
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null, 'reversed valid dates block exports');
    await period(page);
    await page.focus('#btn-report-pdf'); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-report-excel');
    await page.click('#nav-add'); await page.click('#settings-reports');
    assert.equal(await page.locator('#report-preview').evaluate(node => node.open), false);
    assert.equal(await page.locator('#btn-report-download').count(), 0);
    assert.equal(await page.inputValue('#report-from'), '01-10-2026');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test('report defaults use the device calendar day on either side of UTC midnight', async () => {
  for (const [zone, time, day] of [['Pacific/Kiritimati', '2026-11-05T12:30:00Z', '06-11-2026'], ['America/Los_Angeles', '2026-11-06T00:30:00Z', '05-11-2026']]) {
    const { page, context, errors } = await device(390, 'dark', false, { zone, time });
    try {
      assert.equal(await page.inputValue('#report-to'), day);
      assert.equal(await page.inputValue('#report-from'), '01-11-2026');
      assert.equal(await page.evaluate(() => reportPreview.getSnapshot().to), day.split('-').reverse().join('-'));
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

async function downloadBytes(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}

test('empty day hours preserve the eight-hour default for real report downloads', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page);
    await page.locator('#report-expected').fill('4');
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()?.expectedHours), 4);
    await page.locator('#report-expected').fill('');
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()?.expectedHours), 8);
    await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }));
    for (const [format, signature] of [['pdf', '%PDF-'], ['excel', 'PK']]) {
      await page.click('#btn-report-' + format);
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
      const downloaded = page.waitForEvent('download');
      await page.click('#report-file-download');
      const content = await downloadBytes(await downloaded);
      assert.equal(content.subarray(0, signature.length).toString(), signature);
      await page.click('#report-file-close');
    }
    await page.locator('#report-expected').fill('0');
    assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
    assert.equal(await page.locator('#btn-report-pdf').isEnabled(), false);
    assert.equal(await page.locator('#btn-report-excel').isEnabled(), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('existing PDF and Excel downloads capture the displayed scope before loading their real libraries', async () => {
  for (const kind of ['excel', 'pdf']) {
    const { page, context, errors } = await device();
    try {
      await period(page);
      await openOptions(page); await page.locator('[data-report-person="b"]').uncheck();
      const snapshot = await page.evaluate(() => reportPreview.getSnapshot());
      assert.deepEqual(snapshot.scope.employeeIds, ['a']);
      await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }));
      let release, started;
      const waiting = new Promise(resolve => { started = resolve; });
      const gate = new Promise(resolve => { release = resolve; });
      await page.route(kind === 'excel' ? '**/vendor/xlsx-js-style.min.js' : '**/vendor/jspdf.umd.min.js', async route => { started(); await gate; await route.continue(); });
      const downloaded = page.waitForEvent('download');
      await page.click('#btn-report-' + kind);
      await waiting;
      await page.evaluate(() => {
        const person = document.querySelector('[data-report-person="b"]'); person.checked = true; person.dispatchEvent(new Event('change'));
        setReportDate('report-to', '2026-10-12'); document.getElementById('report-to').dispatchEvent(new Event('change'));
        const expected = document.getElementById('report-expected'); expected.value = '4'; expected.dispatchEvent(new Event('change'));
        attendanceRepository.setRecord('a', '2026-10-01', 'present', 80);
      });
      release();
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
      await page.click('#report-file-download');
      const download = await downloaded, content = await downloadBytes(download);
      assert.equal(download.suggestedFilename(), 'asistencia_2026-10-01_a_2026-10-08.' + (kind === 'excel' ? 'xlsx' : 'pdf'));
      if (evidence) await download.saveAs(evidence + '/' + download.suggestedFilename());
      if (kind === 'excel') {
        assert.equal(content.subarray(0, 2).toString(), 'PK');
        const sheets = await page.evaluate(array => { const book = XLSX.read(new Uint8Array(array), { type: 'array' }); return book.SheetNames.map(name => XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1 })); }, [...content]);
        assert.equal(sheets[0].length, 2);
        assert.equal(sheets[0][1][0], '001'); assert.equal(sheets[0][1][1], 'Ana José Ríos');
        assert.equal(sheets[0][1][4], snapshot.totals.totalHours); assert.equal(sheets[0][1][6], snapshot.totals.totalRatio);
        assert.deepEqual(sheets[1][1], ['Empleado', '1/10', '2/10', '3/10', '4/10', '5/10', '6/10', '7/10', '8/10', 'Total']);
        assert.equal(sheets[1][2][1], 0); assert.equal(sheets[1][2][8], 4);
      } else {
        const pdf = content.toString('latin1'); assert.ok(pdf.startsWith('%PDF-'));
        assert.match(pdf, /Ana Jose Rios/); assert.doesNotMatch(pdf, /Beto|Otro equipo/);
        assert.match(pdf, /2026-10-01  a  2026-10-08/); assert.match(pdf, /dia completo = 8h/);
      }
      assert.match(await page.textContent('#report-file-message'), /Archivo descargado/);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('file share and cancel behavior remains separate from preview controls', async () => {
  const { page, context, errors } = await device();
  try {
    await period(page);
    await page.evaluate(() => {
      window.__shared = [];
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', { configurable: true, value: ({ files }) => { __shared.push(files[0]); return Promise.resolve(); } });
    });
    await page.click('#btn-report-pdf');
    await page.waitForFunction(() => !document.getElementById('report-file-share').disabled);
    assert.equal(await page.evaluate(() => __shared.length), 0);
    await page.click('#report-file-share');
    await page.waitForFunction(() => document.getElementById('report-file-message').textContent.includes('Selector cerrado'));
    assert.deepEqual(await page.evaluate(async () => ({ count: __shared.length, name: __shared[0].name, header: (await __shared[0].text()).slice(0, 5) })),
      { count: 1, name: 'asistencia_2026-10-01_a_2026-10-08.pdf', header: '%PDF-' });
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new DOMException('Cancelled', 'AbortError')) }));
    const downloads = []; page.on('download', download => downloads.push(download));
    await page.click('#report-file-share');
    await page.waitForFunction(() => document.getElementById('report-file-message').textContent.startsWith('Cancelado'));
    assert.equal(downloads.length, 0, 'a cancelled share never triggers an unexpected download');
    assert.equal(await page.locator('#btn-report-csv, #modal-report-whatsapp').count(), 2);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('native disclosures, labelled controls and fraction meanings remain accessible in all five themes', async () => {
  for (const theme of ['dark', 'light', 'contrast', 'ocean', 'sol']) {
    const { page, context, errors } = await device(320, theme);
    try {
      await period(page);
      await page.focus('#report-preview > summary'); await page.keyboard.press('Enter');
      assert.equal(await page.locator('#report-preview').evaluate(node => node.open), true);
      await page.click('[data-report-mode="week"]');
      const cells = page.locator('[data-report-row="b"] .report-value');
      assert.equal(await cells.first().getAttribute('aria-label'), '1,5 jornadas · Más de un día');
      assert.equal(await cells.nth(1).getAttribute('aria-label'), 'Sin registro');
      for (const id of ['report-week-prev', 'report-week-next', 'report-scroll-left', 'report-scroll-right']) {
        assert.ok(await page.getAttribute('#' + id, 'aria-label'));
        assert.equal(await page.locator('#' + id + ' [data-icon] svg').count(), 1);
      }
      await openOptions(page);
      await page.focus('#report-options > summary'); await page.keyboard.press('Space');
      assert.equal(await page.locator('#report-options').evaluate(node => node.open), false);
      if (process.env.AXE_PATH) {
        await page.addScriptTag({ path: process.env.AXE_PATH });
        const violations = await page.evaluate(async () => (await axe.run(document.getElementById('reports-view'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } })).violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) })));
        assert.deepEqual(violations, [], theme);
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('incompatible cached model keeps dates unavailable and delegates repair to the existing updater', async t => {
  for (const missing of [['parseReportDate', 'formatReportDate'], ['buildPreviewSnapshot'], ['rangeDays']]) {
    await t.test('missing ' + missing.join(', '), async () => {
      const { page, context, errors } = await device(390, 'dark', missing);
      try {
        assert.deepEqual(await page.evaluate(keys => keys.map(key => typeof AttendanceReport[key]), missing), missing.map(() => 'undefined'));
        assert.equal(await page.isVisible('#report-repair'), true);
        assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
        assert.match(await page.textContent('#report-msg'), /no son compatibles/);
        assert.doesNotMatch(await page.textContent('#report-msg'), /fechas/);
        for (const id of ['pdf', 'excel', 'csv']) assert.equal(await page.isEnabled('#btn-report-' + id), false);
        for (const id of ['report-from', 'report-to']) {
          assert.equal(await page.isVisible('#' + id), true);
          // Raw pointer input does not let Playwright's disabled-control checks hide a regression.
          const box = await page.locator('#' + id).boundingBox();
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await page.focus('#' + id);
          await page.keyboard.press('Enter');
          await page.keyboard.press('Space');
          // Exercise the DOM opener even when native disabled controls suppress activation.
          await page.evaluate(id => {
            const input = document.getElementById(id);
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
            openReportDatePicker(id);
          }, id);
          assert.deepEqual(errors, [], 'date activation must not throw for an incompatible model');
          assert.equal(await page.isVisible('#modal-date-jump'), false, 'repair mode must never open the calendar');
          assert.equal(await page.isDisabled('#' + id), true);
          assert.notEqual(await page.evaluate(() => document.activeElement.id), id, 'unavailable dates cannot receive keyboard focus');
        }
        await page.focus('#report-expected');
        await page.keyboard.press('Shift+Tab');
        assert.ok(!['report-from', 'report-to'].includes(await page.evaluate(() => document.activeElement.id)), 'keyboard traversal skips unavailable dates');
        // The existing updater owns its own update/repair decision; only check delegation.
        await page.evaluate(() => { window.__updateChecks = 0; MiniUpdates.check = () => { __updateChecks++; }; });
        await page.click('#report-repair');
        assert.equal(await page.evaluate(() => __updateChecks), 1);
        assert.equal(await page.evaluate(() => reportPreview.getSnapshot()), null);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    });
  }
});
