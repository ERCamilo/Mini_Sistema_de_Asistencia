const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');

test('grouped backup settings retain reviewed restore and pre-restore download', () => {
  const panel = html.split('<section data-settings-panel="backups" hidden>')[1]?.split('</section>')[0];
  assert.ok(panel, 'backup tools remain in their grouped category');
  assert.match(panel, /Incluye empleados, asistencia, obras, solicitudes, ajustes y Comida/);
  assert.match(panel, /onclick="openImportBackupModal\(\)"/);
  for (const id of ['restore-validation-msg', 'btn-download-before-restore', 'btn-do-restore']) {
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, id);
  }
  assert.match(html, /id="restore-validation-msg"[^>]*role="status"/);
});
