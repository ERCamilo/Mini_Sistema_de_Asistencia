import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { loadPlaywright, serve, ROOT } from '../tutorials/lib.mjs';

const evidence = process.env.SETTINGS_EVIDENCE_DIR;
let browser, server, base;
before(async () => {
  const { chromium } = await loadPlaywright();
  server = await serve(ROOT);
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
  if (evidence) await mkdir(evidence, { recursive: true });
});
after(async () => { await browser?.close(); server?.close(); });

async function device(width = 390, theme = 'dark') {
  const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + 'manifest.json');
  await page.evaluate(theme => {
    localStorage.setItem('appTheme', theme);
    localStorage.setItem('tutorialsSeen', '["marcar-asistencia"]');
    localStorage.setItem('storageHelpSnoozedUntil', String(Date.now() + 864e5));
    localStorage.setItem('users', JSON.stringify([{ id: 'settings-user', name: 'Prueba Ajustes', number: '01', position: 'Oficial' }]));
    localStorage.setItem('attendance', JSON.stringify({ '2026-10-01': { 'settings-user': { status: 'present', hours: 8 } } }));
  }, theme);
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.fill('#mini-welcome-name', 'Ajustes');
  await page.click('.mini-welcome-submit');
  await page.waitForFunction(() => typeof attendanceRepository !== 'undefined' && localDbReady);
  await page.click('#nav-more');
  return { context, page, errors };
}

const groups = ['attendance', 'backups', 'employees', 'storage', 'help'];
test('installed settings remain usable after a service-worker-backed offline reload', async () => {
  // Keep this separate from device(): the layout tests intentionally block workers.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, serviceWorkers: 'allow', reducedMotion: 'reduce',
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(base + 'manifest.json');
    await page.evaluate(() => {
      localStorage.setItem('tutorialsSeen', '["marcar-asistencia"]');
      localStorage.setItem('storageHelpSnoozedUntil', String(Date.now() + 864e5));
      localStorage.setItem('users', JSON.stringify([{ id: 'offline-settings-user', name: 'Offline Settings', number: '01', position: 'Oficial' }]));
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    const worker = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return { state: registration.active?.state, script: navigator.serviceWorker.controller?.scriptURL };
    });
    assert.equal(worker.state, 'activated', 'the native worker finishes the initial online install');
    assert.equal(worker.script, base + 'sw.js', 'the installed worker controls the first page');
    await page.fill('#mini-welcome-name', 'Offline Settings');
    await page.click('.mini-welcome-submit');
    await page.waitForSelector('.mini-welcome-overlay', { state: 'detached' });
    await page.waitForFunction(() => typeof attendanceRepository !== 'undefined' && localDbReady);

    await context.setOffline(true);
    await page.waitForFunction(() => navigator.onLine === false);
    // Observe the real offline navigation independently of Playwright's reload
    // promise, which returned null or ERR_ABORTED in the CI browser.
    // Require the native navigation and fresh document explicitly.
    // Don't use networkidle offline:
    // unrelated failed requests must not gate the new document's readiness.
    await page.evaluate(() => { window.__settingsBeforeOfflineReload = true; });
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base && r.request().isNavigationRequest()),
      page.evaluate(() => { setTimeout(() => location.reload(), 0); }),
    ]);
    assert.equal(response.status(), 200, 'the installed shell is available offline');
    assert.equal(response.fromServiceWorker(), true, 'reload comes from the native worker, not the HTTP cache');
    await page.waitForFunction(() => !window.__settingsBeforeOfflineReload &&
      navigator.onLine === false && typeof attendanceRepository !== 'undefined' && localDbReady);
    await page.click('#nav-more');
    assert.equal(await page.isVisible('#more-view'), true);
    assert.equal(await page.locator('[data-settings-category]').count(), 7);
    await page.click('[data-settings-category="backups"]');
    await page.waitForSelector('#settings-detail:not([hidden]) [data-settings-panel="backups"]:not([hidden])');
    assert.equal(await page.isVisible('#btn-download-backup'), true, 'real backup controls render offline');
    assert.match(await page.locator('#btn-download-backup').innerText(), /Respaldo completo/);
    await page.click('#settings-back');
    assert.equal(await page.isVisible('#settings-detail'), false);
    assert.equal(await page.isVisible('[data-settings-category="backups"]'), true);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), 'backups');
    assert.deepEqual(errors, []);
    if (evidence) await page.screenshot({ path: evidence + '/settings-offline-home.png' });
  } finally { await context.close(); }
});

test('real settings: seven groups, equal update geometry, visible real version, five themes and narrow/fullscreen layouts', async () => {
  for (const width of [320, 390, 736, 1200]) for (const theme of ['dark', 'light', 'contrast', 'ocean', 'sol']) {
    const { context, page, errors } = await device(width, theme);
    try {
      await page.waitForSelector('[data-settings-category]', { timeout: 5000 });
      const before = await page.evaluate(() => JSON.stringify(attendanceRepository.getAll()));
      const account = await page.locator('#settings-account').boundingBox();
      const shortcuts = await page.locator('.settings-shortcuts').boundingBox();
      assert.ok(account.height >= 44 && account.width >= 44 && account.y + account.height <= shortcuts.y, 'account comes first with a touch target');
      const geometry = await page.evaluate(() => {
        const update = document.getElementById('btn-settings-update').getBoundingClientRect();
        const rows = [...document.querySelectorAll('[data-settings-category]')].map(button => {
          const r = button.getBoundingClientRect(); return { width: r.width, height: r.height, vector: !!button.querySelector('svg') };
        });
        const version = document.querySelector('.app-version').getBoundingClientRect();
        return { update: { width: update.width, height: update.height, bottom: update.bottom }, rows,
          version: { y: version.y, text: document.getElementById('mini-version').textContent }, actual: MiniAppVersion.APP_VERSION,
          overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.equal(geometry.rows.length, 7);
      assert.equal(geometry.overflow, false);
      for (const row of geometry.rows) {
        assert.equal(row.width, geometry.update.width); assert.equal(row.height, geometry.update.height);
        assert.ok(row.height >= 44 && row.vector, 'category has a touch target and local SVG');
      }
      assert.equal(geometry.version.text, 'v' + geometry.actual);
      assert.ok(geometry.version.y >= geometry.update.bottom && geometry.version.y - geometry.update.bottom <= 14);
      if (evidence && width === 390 && ['dark', 'light'].includes(theme)) {
        await page.setViewportSize({ width: 390, height: 900 });
        await page.screenshot({ path: evidence + '/settings-google-390-' + theme + '.png' });
      }
      if (evidence && width === 390 && theme === 'dark') {
        await page.screenshot({ path: evidence + '/settings-home-390-dark.png' });
        await page.locator('.app-version').scrollIntoViewIfNeeded();
        await page.screenshot({ path: evidence + '/settings-update-390-dark.png' });
        await page.evaluate(() => scrollTo(0, 0));
      }
      for (const group of groups) {
        await page.click(`[data-settings-category="${group}"]`);
        await page.waitForSelector(`#settings-detail:not([hidden]) [data-settings-panel="${group}"]:not([hidden])`);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-back');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        if (width <= 736) {
          const rect = await page.locator('#settings-detail').boundingBox();
          assert.equal(rect.x, 0); assert.equal(rect.y, 0); assert.equal(rect.width, width);
        }
        const touch = await page.locator('#settings-detail').evaluate(node => [...node.querySelectorAll('button,input,label.toggle-switch')]
          .filter(control => control.getClientRects().length && !control.disabled && getComputedStyle(control).opacity !== '0')
          .filter(control => !control.matches('input[type="checkbox"]'))
          .map(control => ({ name: control.id || control.textContent.trim(), height: control.getBoundingClientRect().height, width: control.getBoundingClientRect().width })));
        for (const control of touch) assert.ok(control.height >= 44 && control.width >= 44, `${theme}/${width}: ${JSON.stringify(control)}`);
        if (evidence && width === 390 && theme === 'dark' && group === 'backups') await page.screenshot({ path: evidence + '/settings-backups-390-dark.png' });
        await page.keyboard.press('Escape');
        assert.equal(await page.isVisible('#settings-detail'), false);
        assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), group);
      }
      assert.equal(await page.evaluate(() => JSON.stringify(attendanceRepository.getAll())), before, 'browsing does not change stored attendance');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('back/Escape and modal focus keep category navigation below confirmations and existing dialogs', async () => {
  const { context, page, errors } = await device();
  try {
    await page.click('[data-settings-category="appearance"]');
    await page.waitForSelector('#theme-menu.active');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), 'appearance');
    await page.click('[data-settings-category="backups"]');
    await page.click('#btn-archive-months');
    await page.waitForSelector('#modal-archive-months.active');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#settings-detail'), true, 'first Escape closes only the dialog');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-archive-months');
    await page.click('#settings-back');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), 'backups');
    await page.click('[data-settings-category="storage"]');
    await page.evaluate(() => { window.__settingsConfirmation = showConfirm('Prueba sin borrado', { danger: true }); });
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#settings-detail'), true);
    assert.equal(await page.evaluate(() => __settingsConfirmation), false);
    await page.evaluate(() => resolveBackLayer()());
    assert.equal(await page.isVisible('#settings-detail'), false, 'browser back returns to categories, not attendance');
    assert.equal(await page.isVisible('#more-view'), true);
    await page.click('[data-settings-category="employees"]');
    await page.click('#nav-attendance');
    await page.click('#nav-more');
    assert.equal(await page.isVisible('#settings-detail'), false, 'switching primary views resets the category');
    await page.click('#settings-reports');
    assert.equal(await page.isVisible('#reports-view'), true, 'report shortcut uses the existing real view');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('connections shortcut and group open the real existing shell; update still checks without reloading', async () => {
  const { context, page, errors } = await device();
  try {
    for (const selector of ['#connections-open', '[data-settings-category="connections"]']) {
      await page.click(selector);
      await page.waitForSelector('.mini-p2p-overlay');
      await page.evaluate(() => closeP2PTransferModal());
      await page.waitForSelector('.mini-p2p-overlay', { state: 'detached' });
      assert.equal(await page.evaluate(() => document.activeElement.matches('#connections-open,[data-settings-category="connections"]')), true);
    }
    let requests = 0;
    await page.route('**/app-release.json?**', route => { requests++; return route.fulfill({ status: 503, body: 'unavailable' }); });
    await page.click('#btn-settings-update');
    await page.waitForFunction(() => /No se pudo|conexión|conexi[oó]n|Sin conexi[oó]n/.test(document.getElementById('app-update-status').textContent));
    assert.ok(requests > 0, 'update checks the actual catalog');
    assert.equal(await page.isVisible('#more-view'), true);

    const current = await page.evaluate(() => MiniAppVersion.APP_VERSION);
    const next = current.replace(/\d+$/, number => String(Number(number) + 1));
    await page.unroute('**/app-release.json?**');
    await page.route('**/app-release.json?**', route => route.fulfill({ json: {
      version: next,
      changelog: [{ version: next, date: '2026-11-18', title: 'Prueba local', items: ['Actualización de prueba.'] }],
    } }));
    await page.click('#btn-settings-update');
    await page.waitForSelector('#update-modal.active');
    await page.click('[data-release-defer]');
    assert.equal(await page.isVisible('#update-modal'), false);
    assert.equal(await page.isVisible('#more-view'), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-settings-update');

    await page.click('[data-settings-category="help"]');
    const repair = page.getByRole('button', { name: 'Reparar interfaz', exact: true });
    await repair.click();
    await page.waitForSelector('#interface-repair-modal.active');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#settings-detail'), true);
    assert.equal(await repair.evaluate(button => document.activeElement === button), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('repair feedback remains visible from Help when repair is blocked or fails', async () => {
  const { context, page, errors } = await device();
  try {
    await page.click('[data-settings-category="help"]');
    const repair = page.getByRole('button', { name: 'Reparar interfaz', exact: true });
    await repair.evaluate(button => {
      const edit = document.createElement('input');
      button.before(edit);
      edit.focus();
      try { button.click(); } finally { edit.remove(); }
    });
    assert.equal(await page.isVisible('#interface-repair-modal.active'), false);
    const inline = page.locator('#app-update-status');
    assert.match(await inline.textContent(), /Guarda o cierra los cambios pendientes/);
    assert.equal(await inline.isVisible(), true);
    assert.equal(await inline.getAttribute('role'), 'status');

    await page.route('**/app-release.json?**', route => route.fulfill({ status: 503 }));
    await repair.click();
    await page.click('#interface-repair-modal [data-repair-apply]');
    const dialogStatus = page.locator('#interface-repair-modal.active [data-release-status]');
    await page.waitForFunction(() => /No se pudo/.test(document.querySelector('#interface-repair-modal.active [data-release-status]')?.textContent));
    assert.equal(await dialogStatus.isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#settings-detail'), true);
    assert.match(await inline.textContent(), /No se pudo/);
    assert.equal(await inline.isVisible(), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


async function syntheticAccount(page, connected = false) {
  await page.evaluate(connected => {
    window.settingsAuthCalls = [];
    // UI-only availability fixture; Firebase was already initialized as unavailable and no SDK/auth is invoked.
    window.MiniFirebaseFieldConfig = { endpoint: '/synthetic-account-ui-only' };
    const status = document.getElementById('firebase-link-status');
    const login = document.getElementById('firebase-link-login'), logout = document.getElementById('firebase-link-logout');
    window.setSettingsIdentity = (email = '', name = '') => {
      Object.assign(status.dataset, { accountEmail: email, accountName: name, accountPhoto: '', linkBusy: 'false' });
      login.hidden = !!email; logout.hidden = !email; login.disabled = logout.disabled = false;
    };
    login.addEventListener('click', () => settingsAuthCalls.push({ action: 'login', active: navigator.userActivation.isActive }));
    logout.addEventListener('click', () => { settingsAuthCalls.push({ action: 'logout' }); setSettingsIdentity(); });
    setSettingsIdentity(connected ? 'ana@example.test' : '', connected ? 'Ana Prueba' : '');
  }, connected);
}

test('top Google card directly reuses login once on a fresh tap and never forces guest sign-in', async () => {
  const { context, page, errors } = await device();
  try {
    await syntheticAccount(page);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'signed-out');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), []);
    await page.click('#settings-account');
    await page.waitForSelector('[data-account-summary]');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), [{ action: 'login', active: true }]);
    assert.equal(await page.getAttribute('.mini-p2p-shell', 'data-connection-screen'), 'account');
    await page.click('[data-p2p-close]');
    await page.waitForFunction(() => document.activeElement.id === 'settings-account');
    await page.click('#settings-reports');
    assert.equal(await page.isVisible('#reports-view'), true);
    await page.click('#nav-more');
    assert.equal(await page.isVisible('#more-view'), true);
    assert.equal((await page.evaluate(() => settingsAuthCalls)).length, 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Google account opening failure announces a retry without running the account task or claiming sign-in', async () => {
  const { context, page, errors } = await device();
  try {
    await syntheticAccount(page);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'signed-out');
    await page.evaluate(() => {
      window.settingsOriginalOpener = window.openP2PTransferModal;
      window.settingsAccountTasks = [];
      window.miniConnectionsMenu = { task: (...args) => settingsAccountTasks.push(args) };
      // Synthetic UI failure only: do not invoke any Firebase or real authentication service.
      window.openP2PTransferModal = async () => { throw new Error('synthetic-account-open-failure-internal'); };
    });
    await page.click('#settings-account');
    const message = 'No se pudo abrir la cuenta. Vuelve a intentarlo.';
    const toast = page.locator('#toast-container .toast').filter({ hasText: message });
    await toast.waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await toast.textContent(), message, 'the visible retry advice never exposes error internals');
    assert.equal(await page.locator('#toast-container').getAttribute('role'), 'status');
    assert.equal(await page.locator('#toast-container').getAttribute('aria-live'), 'polite');
    assert.deepEqual(await page.evaluate(() => settingsAccountTasks), [], 'a rejected opener never starts the account task');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), [{ action: 'login', active: true }]);
    assert.equal(await page.getAttribute('#settings-account', 'data-account-state'), 'signed-out');
    assert.equal(await page.locator('#settings-account').isEnabled(), true, 'a failed opening leaves retry available');
    assert.equal(await page.locator('.mini-p2p-overlay,[data-account-summary]').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-account');
    assert.equal(await page.isVisible('#more-view'), true);
    if (evidence) await page.screenshot({ path: evidence + '/settings-account-open-failure.png' });

    await page.evaluate(() => { window.openP2PTransferModal = settingsOriginalOpener; });
    await page.click('#settings-account');
    await page.waitForSelector('[data-account-summary]');
    assert.equal(await page.getAttribute('.mini-p2p-shell', 'data-connection-screen'), 'account');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), [
      { action: 'login', active: true }, { action: 'login', active: true },
    ], 'each real retry tap keeps its original login gesture');
    await page.click('[data-p2p-close]');
    await page.waitForFunction(() => document.activeElement.id === 'settings-account');
    await page.click('#settings-reports');
    assert.equal(await page.isVisible('#reports-view'), true, 'guest navigation remains available');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('signed-in Google card follows metadata, safe photos, account management, logout and keyboard focus', async () => {
  const { context, page, errors } = await device();
  try {
    await syntheticAccount(page, true);
    await page.waitForFunction(() => document.getElementById('settings-account').textContent.includes('Ana Prueba'));
    await page.focus('#settings-account');
    await page.route('https://lh3.googleusercontent.com/synthetic-avatar.png', route => route.fulfill({ path: ROOT + '/vendor/google-g.png' }));
    await page.evaluate(() => { document.getElementById('firebase-link-status').dataset.accountPhoto = 'https://lh3.googleusercontent.com/synthetic-avatar.png'; });
    await page.waitForFunction(() => !document.getElementById('settings-account-photo').hidden);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-account');
    await page.evaluate(() => {
      const status = document.getElementById('firebase-link-status');
      status.dataset.accountName = 'Nombre Actualizado'; status.dataset.accountPhoto = 'https://untrusted.invalid/avatar.png';
    });
    await page.waitForFunction(() => document.getElementById('settings-account').textContent.includes('Nombre Actualizado'));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-account');
    assert.equal(await page.locator('#settings-account-photo').getAttribute('src'), null);
    assert.equal(await page.locator('#settings-account-initial').textContent(), 'N');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-account-summary]');
    assert.equal(await page.getAttribute('.mini-p2p-shell', 'data-connection-screen'), 'account');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), []);
    await page.click('[data-mini-header-back]');
    assert.equal(await page.getAttribute('.mini-p2p-shell', 'data-connection-screen'), 'home');
    await page.click('[data-mini-header-account]');
    await page.waitForSelector('[data-account-summary]');
    await page.click('#firebase-link-logout');
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'signed-out');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), [{ action: 'logout' }]);
    await page.click('[data-p2p-close]');
    await page.waitForFunction(() => document.activeElement.id === 'settings-account');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('unavailable and offline account states stay honest without blocking guest actions', async () => {
  const { context, page, errors } = await device();
  try {
    assert.equal(await page.getAttribute('#settings-account', 'data-account-state'), 'unavailable');
    assert.match(await page.locator('#settings-account').textContent(), /no está habilitado/);
    await page.click('#settings-account');
    await page.waitForSelector('[data-account-summary]');
    assert.equal(await page.getAttribute('.mini-p2p-shell', 'data-connection-screen'), 'account');
    await page.click('[data-p2p-close]');
    await syntheticAccount(page);
    await context.setOffline(true);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'offline');
    await page.click('#settings-account');
    await page.waitForSelector('[data-account-summary]');
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), []);
    await page.click('[data-p2p-close]');
    await page.click('[data-settings-category="attendance"]');
    assert.equal(await page.isVisible('#settings-detail'), true);
    await page.keyboard.press('Escape');
    await context.setOffline(false);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'signed-out');
    await page.evaluate(() => setSettingsIdentity('ana@example.test', 'Ana Prueba'));
    await context.setOffline(true);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'connected');
    assert.match(await page.locator('#settings-account').textContent(), /Sesión iniciada/);
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), []);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('Más still opens Comida when it is off the bar and preserves the chosen slot', async () => {
  const { context, page, errors } = await device();
  try {
    await page.click('#more-section-requests-toggle + .toggle-slider');
    await page.locator('#nav-requests').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.isVisible('#nav-comida'), false);
    const before = await page.evaluate(() => localStorage.getItem('miniComidaV1'));
    await page.getByRole('button', { name: /Comida Toca para abrir/ }).click();
    assert.equal(await page.isVisible('#comida-view'), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('miniComidaV1')), before);
    await page.click('#nav-more');
    await page.click('#more-section-comida-toggle + .toggle-slider');
    await page.locator('#nav-comida').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.isVisible('#nav-requests'), false);
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.isVisible('#nav-comida'), true);
    assert.equal(await page.isVisible('#nav-requests'), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('verifier: busy, signed-in and offline activation cannot start login', async () => {
  const { context, page, errors } = await device();
  try {
    await syntheticAccount(page);
    const before = await page.evaluate(() => JSON.stringify(attendanceRepository.getAll()));
    await page.evaluate(() => {
      window.verifierAccountOpens = 0;
      window.openP2PTransferModal = async () => { verifierAccountOpens++; };
      window.miniConnectionsMenu = { task() {} };
      document.getElementById('firebase-link-status').dataset.linkBusy = 'true';
    });
    await page.waitForFunction(() => document.getElementById('settings-account').disabled);
    // Dispatch deliberately bypasses native disabled-button suppression to check the handler's own guard.
    await page.locator('#settings-account').dispatchEvent('click');
    assert.deepEqual(await page.evaluate(() => [settingsAuthCalls, verifierAccountOpens]), [[], 0]);
    await page.evaluate(() => setSettingsIdentity('verifier@example.test', 'Verifier'));
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'connected');
    await page.click('#settings-account');
    assert.deepEqual(await page.evaluate(() => [settingsAuthCalls, verifierAccountOpens]), [[], 1]);
    await page.evaluate(() => setSettingsIdentity());
    await context.setOffline(true);
    await page.waitForFunction(() => document.getElementById('settings-account').dataset.accountState === 'offline');
    await page.click('#settings-account');
    assert.deepEqual(await page.evaluate(() => [settingsAuthCalls, verifierAccountOpens]), [[], 2]);
    assert.equal(await page.evaluate(() => JSON.stringify(attendanceRepository.getAll())), before);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('verifier: disallowed account photos never initiate a resource request', async () => {
  const { context, page, errors } = await device();
  try {
    await syntheticAccount(page, true);
    const attempted = [];
    page.on('request', request => { if (request.url().includes('verifier-avatar')) attempted.push(request.url()); });
    for (const url of ['https://untrusted.invalid/verifier-avatar.png', 'https://googleusercontent.com.evil.invalid/verifier-avatar.png', 'http://lh3.googleusercontent.com/verifier-avatar.png', 'https://user:secret@lh3.googleusercontent.com/verifier-avatar.png']) {
      await page.evaluate(url => { document.getElementById('firebase-link-status').dataset.accountPhoto = url; }, url);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.locator('#settings-account-photo').getAttribute('src'), null);
      assert.equal(await page.locator('#settings-account-initial').isVisible(), true);
    }
    assert.deepEqual(attempted, []);
    assert.deepEqual(await page.evaluate(() => settingsAuthCalls), []);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
