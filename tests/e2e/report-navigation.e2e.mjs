import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, serve, PHONE } from '../tutorials/lib.mjs';

let browser, server, base;
before(async () => {
  const { chromium } = await loadPlaywright();
  server = await serve();
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function device({ omitNavigationAsset = false, localOnly = false } = {}) {
  const context = await browser.newContext({ viewport: PHONE, serviceWorkers: 'block', reducedMotion: 'reduce' });
  if (localOnly) await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === new URL(base).origin) return route.continue();
    return route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (omitNavigationAsset) await page.route('**/report-navigation.js', route => route.abort());
  await page.goto(base + 'manifest.json');
  await page.evaluate(() => {
    localStorage.setItem('tutorialsSeen', '["marcar-asistencia"]');
    localStorage.setItem('storageHelpSnoozedUntil', String(Date.now() + 864e5));
    localStorage.setItem('users', JSON.stringify([{ id: 'report-user', name: 'Report Test', number: '01' }]));
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.fill('#mini-welcome-name', 'Report Test');
  await page.click('.mini-welcome-submit');
  await page.waitForFunction(() => typeof attendanceRepository !== 'undefined' && localDbReady, null,
    omitNavigationAsset ? { timeout: 5000 } : undefined);
  return { context, page, errors };
}

test('an unavailable report-navigation script does not block startup or ordinary navigation', async () => {
  const { context, page, errors } = await device({ omitNavigationAsset: true });
  try {
    assert.equal(await page.evaluate(() => window.ReportNavigation), undefined);
    assert.equal(await page.isVisible('#attendance-view'), true);
    await page.click('#nav-add');
    await page.waitForFunction(() => document.body.classList.contains('add-menu-open'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.classList.contains('add-menu-open'));
    await page.click('#nav-more');
    await page.click('#settings-reports');
    assert.equal(await page.isVisible('#reports-view'), true);
    assert.equal(await page.getAttribute('#nav-add', 'aria-label'), 'Agregar');
    await leave(page, 'back');
    await page.waitForSelector('#attendance-view:not(.hidden)');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

async function leave(page, action) {
  if (action === 'fab') await page.click('#nav-add');
  else if (action === 'escape') await page.keyboard.press('Escape');
  else {
    // Consume the real guard entry; invoking resolveBackLayer directly would miss history wiring.
    await page.waitForFunction(() => history.state?.miniBackGuard === true);
    await page.evaluate(() => history.back());
  }
}

test('Más Reportes returns through X, Escape and browser Back with modal-first priority', async () => {
  const { context, page, errors } = await device();
  try {
    const before = await page.evaluate(() => localStorage.getItem('attendance'));
    const originalFabTitle = await page.getAttribute('#nav-add', 'title');
    for (const action of ['fab', 'escape', 'back']) {
      await page.click('#nav-more');
      assert.equal(await page.getAttribute('#nav-add', 'title'), originalFabTitle);
      await page.click('#settings-reports');
      await page.waitForSelector('#nav-add[data-report-return]');
      assert.equal(await page.getAttribute('#nav-add', 'aria-label'), 'Volver');
      assert.ok(await page.locator('#nav-add [data-icon="close"] svg').count());
      await page.evaluate(() => {
        openModal('modal-calendar');
        window.__reportConfirm = showConfirm('Navigation test', { danger: false });
      });
      // The confirmation intentionally covers the FAB; dismiss it with Escape.
      await leave(page, action === 'fab' ? 'escape' : action);
      await page.waitForSelector('#modal-confirm.active', { state: 'hidden' });
      assert.equal(await page.evaluate(() => __reportConfirm), false);
      assert.equal(await page.isVisible('#modal-calendar'), true);
      assert.equal(await page.isVisible('#reports-view'), true);
      await leave(page, action);
      await page.waitForSelector('#modal-calendar.active', { state: 'hidden' });
      assert.equal(await page.isVisible('#reports-view'), true, 'closing the modal preserves report origin');
      await leave(page, action);
      await page.waitForSelector('#more-view:not(.hidden)');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-reports');
      assert.equal(await page.getAttribute('#nav-add', 'aria-label'), 'Agregar');
      assert.equal(await page.getAttribute('#nav-add', 'title'), originalFabTitle);
      assert.equal(await page.getAttribute('#nav-add [data-icon]', 'data-icon'), 'add');
      assert.equal(await page.isVisible('#settings-detail'), false);
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('attendance')), before);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Reportes restores its shortcut when activation does not move focus', async () => {
  const { context, page, errors } = await device();
  try {
    for (const action of ['fab', 'escape', 'back']) {
      await page.click('#nav-more');
      assert.equal(await page.isVisible('#nav-more'), true);
      await page.focus('#nav-more');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-more');
      // HTMLElement.click() activates the real binding without focusing the shortcut.
      await page.evaluate(() => document.getElementById('settings-reports').click());
      await page.waitForSelector('#reports-view:not(.hidden)');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-more');
      await leave(page, action);
      await page.waitForSelector('#more-view:not(.hidden)');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-reports');
    }
    // A programmatic entry without a usable invoker still returns to the origin tab.
    await page.evaluate(() => {
      document.activeElement.blur();
      switchView('reports');
    });
    await leave(page, 'escape');
    await page.waitForSelector('#more-view:not(.hidden)');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-more');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('other report origins, repeated entry, stale invokers and direct navigation preserve context', async () => {
  const { context, page, errors } = await device();
  try {
    for (const action of ['fab', 'escape', 'back']) {
      await page.click('#nav-employees');
      // Only Más currently has a report shortcut. Exercise the public transition contract
      // for another real view without adding a synthetic production entry point.
      await page.evaluate(() => {
        switchView('reports', document.getElementById('nav-employees'));
        switchView('reports');
      });
      await leave(page, action);
      await page.waitForSelector('#employees-view:not(.hidden)');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-employees');
    }
    await page.click('#nav-more');
    await page.click('#settings-reports');
    await page.click('#nav-employees');
    assert.equal(await page.getAttribute('#nav-add', 'data-report-return'), null);
    await page.evaluate(() => {
      const stale = document.createElement('button');
      switchView('reports', stale);
    });
    await leave(page, 'escape');
    assert.equal(await page.isVisible('#employees-view'), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-employees');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Comida keeps its contextual add/close behavior after returning from reports', async () => {
  const { context, page, errors } = await device();
  try {
    await page.click('#nav-slot');
    await page.click('#comida-sheet .comida-option >> nth=0');
    await page.waitForSelector('#comida-view:not(.hidden)');
    const before = await page.evaluate(() => localStorage.getItem('miniComidaV1'));
    await page.evaluate(() => switchView('reports', document.getElementById('nav-comida')));
    await leave(page, 'fab');
    assert.equal(await page.isVisible('#comida-view'), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-comida');
    assert.equal(await page.evaluate(() => document.body.classList.contains('comida-mode')), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('miniComidaV1')), before);
    await page.click('#nav-add');
    await page.waitForSelector('#comida-sheet.active');
    await page.click('#nav-add');
    await page.waitForSelector('#comida-sheet.active', { state: 'hidden' });
    assert.equal(await page.isVisible('#comida-view'), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('report dates stay dd-mm-aaaa through calendar selection and real local PDF/Excel generation', async () => {
  const { context, page, errors } = await device({ localOnly: true });
  try {
    const attendanceDay = await page.evaluate(() => selectedDate);
    await page.click('#nav-more');
    await page.click('#settings-reports');
    for (const id of ['report-from', 'report-to']) {
      assert.match(await page.inputValue('#' + id), /^\d{2}-\d{2}-\d{4}$/);
      assert.equal(await page.locator('label[for="' + id + '"]').count(), 1);
      assert.equal(await page.getAttribute('#' + id, 'aria-controls'), 'modal-date-jump');
      const box = await page.locator('#' + id).boundingBox();
      assert.ok(box.height >= 44);
    }
    await page.evaluate(() => {
      setReportDate('report-from', '2026-01-30');
      const to = document.getElementById('report-to');
      to.value = '2026-02-02'; // Existing callers may fill ISO before dispatching change.
      to.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await page.inputValue('#report-from'), '30-01-2026');
    assert.equal(await page.inputValue('#report-to'), '02-02-2026');
    await page.focus('#report-from');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-date-jump.active');
    assert.equal(await page.textContent('#datejump-month-year'), 'Enero 2026');
    assert.equal(await page.textContent('#datejump-grid .dj-selected'), '30');
    await page.click('#datejump-grid button[aria-label="31"]');
    assert.equal(await page.inputValue('#report-from'), '31-01-2026');
    await page.focus('#report-to');
    await page.keyboard.press('Space');
    await page.waitForSelector('#modal-date-jump.active');
    assert.equal(await page.textContent('#datejump-month-year'), 'Febrero 2026');
    assert.equal(await page.textContent('#datejump-grid .dj-selected'), '2');
    await page.click('#datejump-grid button[aria-label="2"]');
    await page.click('#report-from');
    assert.equal(await page.textContent('#datejump-grid .dj-selected'), '31');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      document.getElementById('report-from').value = '2026-01-31'; // Legacy ISO assignment without an event.
      attendanceData = {
        '2026-01-30': { 'report-user': { status: 'present', hours: 99 } },
        '2026-01-31': { 'report-user': { status: 'present', hours: 8 } },
        '2026-02-02': { 'report-user': { status: 'present', hours: 4 } },
        '2026-02-03': { 'report-user': { status: 'present', hours: 99 } }
      };
      window.__generated = [];
      window.__periods = [];
      const build = reportPreview.getSnapshot;
      reportPreview.getSnapshot = (...args) => {
        const report = build(...args);
        __periods.push({ from: report.from, to: report.to, days: report.days.length, hours: report.rows[0].totalHours });
        return report;
      };
      const create = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => { __generated.push({ blob, filename: blob.name }); return create(blob); };
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    });
    for (const format of ['pdf', 'excel']) {
      await page.click('#btn-report-' + format);
      await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
      const downloaded = page.waitForEvent('download');
      await page.click('#report-file-download');
      await downloaded;
      await page.click('#report-file-close');
      await page.waitForFunction(count => __generated.length === count, format === 'pdf' ? 1 : 2);
    }
    const result = await page.evaluate(async () => {
      const pdf = new TextDecoder().decode(await __generated[0].blob.arrayBuffer());
      const excel = await __generated[1].blob.arrayBuffer();
      const wb = XLSX.read(excel, { type: 'array' });
      return { periods: __periods, filenames: __generated.map(item => item.filename),
        pdfHeader: pdf.slice(0, 5), pdfPeriod: pdf.includes('2026-01-31  a  2026-02-02'),
        excelHeader: Array.from(new Uint8Array(excel).slice(0, 2)),
        dates: XLSX.utils.sheet_to_json(wb.Sheets['Detalle Horas'], { header: 1 })[1],
        summary: XLSX.utils.sheet_to_json(wb.Sheets.Resumen, { header: 1 })[1] };
    });
    assert.deepEqual(result.periods, Array(2).fill({ from: '2026-01-31', to: '2026-02-02', days: 3, hours: 12 }));
    assert.deepEqual(result.filenames, ['asistencia_2026-01-31_a_2026-02-02.pdf', 'asistencia_2026-01-31_a_2026-02-02.xlsx']);
    assert.equal(result.pdfHeader, '%PDF-');
    assert.equal(result.pdfPeriod, true);
    assert.deepEqual(result.excelHeader, [80, 75]);
    assert.deepEqual(result.dates, ['Empleado', '31/1', '1/2', '2/2', 'Total']);
    assert.equal(result.summary[4], 12);
    assert.equal(await page.inputValue('#report-from'), '31-01-2026');
    assert.equal(await page.evaluate(() => selectedDate), attendanceDay, 'report calendars do not change the attendance day');
    // A malformed programmatic value cannot reuse the preceding valid period.
    await page.evaluate(() => { document.getElementById('report-from').value = '31-02-2026'; });
    await page.click('#btn-report-pdf');
    assert.equal(await page.textContent('#report-msg'), 'Elegí ambas fechas');
    assert.equal(await page.evaluate(() => __generated.length), 2);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Reports ignores unusable invokers and focuses its origin tab', async () => {
  const { context, page, errors } = await device();
  try {
    for (const kind of ['disabled', 'hidden', 'inert', 'aria-disabled', 'removed']) {
      await page.click('#nav-employees');
      await page.evaluate(kind => {
        const control = document.createElement('button');
        control.id = 'probe-invoker';
        control.textContent = 'Probe';
        document.getElementById('employees-view').append(control);
        switchView('reports', control);
        if (kind === 'removed') control.remove();
        else control.setAttribute(kind, kind === 'aria-disabled' ? 'true' : '');
        switchView('reports');
      }, kind);
      await leave(page, 'fab');
      assert.equal(await page.isVisible('#employees-view'), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'nav-employees');
      await page.evaluate(() => document.getElementById('probe-invoker')?.remove());
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
