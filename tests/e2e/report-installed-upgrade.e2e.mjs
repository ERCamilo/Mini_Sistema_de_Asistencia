import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadPlaywright, ROOT } from '../tutorials/lib.mjs';
import { hashAsset, servePublishedRelease } from './update-release-fixture.mjs';

const baseline = '03de8b7ad4ef6e9c134d3b37274ec34de6d6af80';

test('installed 2.19.1 upgrades to the exact candidate and can export its preserved data offline', async () => {
  const { chromium } = await loadPlaywright();
  const fixture = await servePublishedRelease(ROOT, baseline);
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', acceptDownloads: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.base + 'manifest.json');
    await page.evaluate(() => {
      localStorage.setItem('users', JSON.stringify([{ id: 'upgrade', number: '21', name: 'Ana Prueba', position: 'Oficial' }]));
      localStorage.setItem('attendance', JSON.stringify({ '2026-10-01': { upgrade: { status: 'present', hours: 8 } } }));
      localStorage.setItem('appTheme', 'ocean');
      localStorage.setItem('miniComidaV1', JSON.stringify({
        schemaVersion: 1, navSlot: 'comida',
        dishes: [{ id: 'upgrade-dish', name: 'Pollo', emoji: '🍗', price: 250, cost: 120, onMenu: true }],
        periods: [{ id: 'upgrade-period', start: '2026-10-01', end: null }]
      }));
      localStorage.setItem('tutorialsSeen', '["marcar-asistencia"]');
      localStorage.setItem('storageHelpSnoozedUntil', String(Date.now() + 864e5));
    });
    await page.goto(fixture.base, { waitUntil: 'networkidle' });
    await page.fill('#mini-welcome-name', 'Actualización');
    await page.click('.mini-welcome-submit');
    await page.waitForFunction(() => typeof localDbReady !== 'undefined' && localDbReady && navigator.serviceWorker.controller?.state === 'activated');
    const data = () => page.evaluate(() => ({ employees: employeeRepository.getAll(), attendance: attendanceRepository.getAll(),
      comida: window.ComidaUI.exportBackup(), theme: document.documentElement.dataset.theme }));
    const before = await data();
    assert.equal(before.employees[0].name, 'Ana Prueba');
    assert.equal(before.comida.navSlot, 'comida');
    assert.equal(before.comida.dishes[0].name, 'Pollo');
    assert.equal(before.comida.periods[0].id, 'upgrade-period');
    assert.equal(before.theme, 'ocean');
    assert.equal(before.attendance['2026-10-01'].upgrade.hours, 8);
    const assetHash = async (path) => hashAsset(Buffer.from(await page.evaluate(async path => [...new Uint8Array(await (await fetch('./' + path)).arrayBuffer())], path)));
    assert.equal(await page.evaluate(() => MiniAppVersion.APP_VERSION), '2.19.1');
    assert.equal(await assetHash('app-version.js'), hashAsset(fixture.oldAsset('app-version.js')));
    await page.evaluate(() => { window.__installedOldMini = true; });
    fixture.state.published = true;
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); await MiniUpdates.check(); });
    await page.waitForSelector('#update-modal.active');
    await page.click('#update-modal [data-release-apply]');
    const release = JSON.parse(await readFile(new URL('../../app-release.json', import.meta.url)));
    await page.waitForFunction(version => typeof localDbReady !== 'undefined' && localDbReady && MiniAppVersion.APP_VERSION === version && !window.__installedOldMini, release.version);
    assert.equal(await assetHash('app-version.js'), hashAsset(await readFile(new URL('../../app-version.js', import.meta.url))));
    assert.equal(await page.textContent('#mini-version'), 'v' + release.version);
    assert.deepEqual(await data(), before);
    await page.waitForSelector('#update-success', { state: 'hidden' });

    await context.setOffline(true);
    const response = await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    assert.equal(response.fromServiceWorker(), true);
    await page.waitForFunction(() => typeof localDbReady !== 'undefined' && localDbReady);
    await page.click('#nav-more');
    await page.click('#settings-reports');
    await page.evaluate(() => {
      for (const [id, value] of [['report-from', '01-10-2026'], ['report-to', '01-10-2026']]) {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await page.click('#btn-report-csv');
    await page.waitForFunction(() => !document.getElementById('report-file-download').disabled);
    const downloadPromise = page.waitForEvent('download');
    await page.click('#report-file-download');
    const download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'asistencia_2026-10-01_a_2026-10-01.csv');
    const csv = await readFile(await download.path(), 'utf8');
    assert.match(csv, /Ana Prueba/);
    assert.match(csv, /"Oficial",8,1/);
    assert.deepEqual(await data(), before);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await fixture.close(); }
});
