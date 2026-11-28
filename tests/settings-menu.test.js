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

test('Comida and requests keep both existing bar preferences and entry actions in Más', () => {
  const home = html.slice(html.indexOf('id="settings-home"'), html.indexOf('id="settings-detail"'));
  for (const section of ['comida', 'requests']) {
    assert.ok(home.includes(`onclick="switchView('${section}')"`));
    assert.match(home, new RegExp('id="more-section-' + section + '-toggle"'));
    assert.ok(home.includes(`onchange="setNavSection('${section}', this.checked)"`));
  }
});
