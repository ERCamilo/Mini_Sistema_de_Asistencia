const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const expected = [
  ['appearance', 'Apariencia'], ['attendance', 'Asistencia y avisos'],
  ['connections', 'Conexiones'], ['backups', 'Respaldos y restauración'],
  ['employees', 'Empleados y planillas'], ['storage', 'Almacenamiento'],
  ['help', 'Aplicación y ayuda']
];

test('settings inventory has seven ordered groups with direct single-option destinations', () => {
  const menu = require('../settings-menu.js');
  assert.deepEqual(menu.CATEGORIES.map(group => [group.id, group.title]), expected);
  assert.equal(menu.destination('appearance'), 'theme-menu');
  assert.equal(menu.destination('connections'), 'connections-open');
  assert.equal(menu.destination('backups'), 'backups');
  for (const invalid of ['', 'data', '__proto__', null]) assert.equal(menu.destination(invalid), null);
});

test('back navigation changes only settings state and remembers its origin', () => {
  const menu = require('../settings-menu.js');
  const navigation = menu.createNavigation();
  assert.equal(navigation.current(), null);
  assert.equal(navigation.open('backups'), true);
  assert.equal(navigation.current(), 'backups');
  assert.equal(navigation.open('invalid'), false);
  assert.equal(navigation.current(), 'backups');
  assert.equal(navigation.back(), 'backups');
  assert.equal(navigation.back(), null);
  assert.equal(navigation.open('appearance'), false, 'direct modal does not add a redundant screen');
  assert.equal(navigation.open('connections'), false);
});

test('every existing action stays unique and retains its real handler', () => {
  const handlers = ['toggleReminder(this.checked)', 'updateReminderTime(this.value)', 'installPWA()',
    'openTutorials()', 'freeStorageSpace()', 'toggleStorageMode()', 'window.MiniUpdates.check()',
    'window.MiniUpdates.showNews()', 'window.MiniUpdates.repair()', 'openP2PTransferModal()', 'downloadJSON()', 'openArchiveModal()',
    'openImportBackupModal()', 'openImportEmployeesModal()', 'openSheetImportModal()', 'openSheetExportModal()',
    'openDraftImportModal()', 'openCopyClipboardModal()', 'openWorkContextsModal()', 'undoLastImport()', 'clearAllData()'];
  const more = html.slice(html.indexOf('id="more-view"'), html.indexOf('id="modal-work-contexts"'));
  for (const handler of handlers) assert.equal(more.split(`onclick="${handler}"`).length - 1 + more.split(`onchange="${handler}"`).length - 1, 1, handler);
  for (const id of ['reminder-status', 'reminder-time-row', 'reminder-toggle', 'reminder-time', 'install-pwa-label',
    'install-pwa-hint', 'storage-usage-hint', 'storage-mode-title', 'storage-mode-hint', 'undo-import-hint', 'btn-undo-import',
    'app-update-status', 'mini-version', 'mini-build-date', 'connections-open']) assert.equal(more.split(`id="${id}"`).length - 1, 1, id);
  assert.match(more, /id="reminder-time-row"[^>]*display:none/);
  assert.match(more, /id="btn-undo-import"[^>]*display:none/);
});

test('update uses the category geometry and the real version directly underneath', () => {
  const more = html.slice(html.indexOf('id="more-view"'), html.indexOf('id="modal-work-contexts"'));
  assert.match(more, /class="settings-category" id="btn-settings-update" onclick="window.MiniUpdates.check\(\)"/);
  assert.match(more, /id="btn-settings-update"[\s\S]*?<\/button>\s*<div class="app-version"[\s\S]*?data-app-version/);
  for (const [id] of expected) assert.match(more, new RegExp(`data-settings-category="${id}"`));
  const css = fs.readFileSync(path.join(root, 'settings-menu.css'), 'utf8');
  assert.match(css, /\.settings-category\s*\{[^}]*width:\s*100%/);
  assert.match(css, /\.settings-category\s*\{[^}]*height:\s*80px/);
});

test('settings scripts/styles are local, precached and wired into higher-priority back handling', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  for (const asset of ['settings-menu.js', 'settings-menu.css']) {
    assert.ok(html.includes(`./${asset}`)); assert.ok(sw.includes(`'./${asset}'`));
  }
  assert.ok(html.includes('settingsMenu.back()'));
  assert.equal(html.includes('btn-more-tab-data'), false, 'obsolete flat tabs are removed, not left as another menu');
});


test('Google account presentation derives only existing identity and availability', () => {
  const { accountPresentation } = require('../settings-menu.js');
  const guest = { email: '', name: '', available: true, online: true, busy: false };
  assert.deepEqual(accountPresentation(guest), { state: 'signed-out', title: 'Continuar con Google', hint: 'Inicia sesión para gestionar tus obras.', login: true });
  assert.deepEqual(accountPresentation({ ...guest, email: 'ana@example.test', name: 'Ana Prueba' }), { state: 'connected', title: 'Ana Prueba', hint: 'Sesión iniciada · ana@example.test', login: false });
  assert.equal(accountPresentation({ ...guest, email: 'ana@example.test' }).title, 'ana@example.test');
  assert.equal(accountPresentation({ ...guest, available: false }).state, 'unavailable');
  assert.equal(accountPresentation({ ...guest, online: false }).login, false);
  assert.match(accountPresentation({ ...guest, online: false }).hint, /Sin conexión/);
  assert.equal(accountPresentation({ ...guest, busy: true }).login, false);
});

test('top Google card has one stable control and reuses the existing account task', () => {
  const more = html.slice(html.indexOf('id="more-view"'), html.indexOf('id="modal-work-contexts"'));
  assert.equal(more.split('id="settings-account"').length - 1, 1);
  assert.ok(more.indexOf('id="settings-account"') < more.indexOf('class="settings-shortcuts"'));
  assert.match(more, /src="\.\/vendor\/google-g.png"/);
  assert.match(html, /safeAccountPhoto: window.ConnectionMenu.safeAccountPhoto/);
  assert.match(html, /window\.miniConnectionsMenu\?\.task\('account'\)/);
});

test('Comida and requests keep both existing bar preferences and entry actions in Más', () => {
  const home = html.slice(html.indexOf('id="settings-home"'), html.indexOf('id="settings-detail"'));
  for (const section of ['comida', 'requests']) {
    assert.ok(home.includes(`onclick="switchView('${section}')"`));
    assert.match(home, new RegExp('id="more-section-' + section + '-toggle"'));
    assert.ok(home.includes(`onchange="setNavSection('${section}', this.checked)"`));
  }
});
