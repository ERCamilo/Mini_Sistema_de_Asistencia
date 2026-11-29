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

async function device({ omitNavigationAsset = false } = {}) {
  const context = await browser.newContext({ viewport: PHONE, serviceWorkers: 'block', reducedMotion: 'reduce' });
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
