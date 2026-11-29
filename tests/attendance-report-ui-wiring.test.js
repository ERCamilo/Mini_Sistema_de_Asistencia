const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
test('only preview assets are added; existing PDF/Excel actions capture the current selection before awaits', () => {
  const sw = fs.readFileSync(require.resolve('../sw.js'), 'utf8');
  for (const asset of ['attendance-report-ui.js', 'attendance-report.css']) {
    assert.ok(html.includes('./' + asset)); assert.ok(sw.includes("'./" + asset + "'"));
  }
  for (const format of ['Pdf', 'Excel']) {
    const action = html.slice(html.indexOf('async function generate' + format + 'Report()'));
    assert.ok(action.indexOf('const p = readReportParams()') < action.indexOf('await '));
    assert.match(action, /const report = p.report;/);
  }
  for (const format of ['pdf', 'excel']) assert.match(html, new RegExp("getElementById\\('btn-report-" + format + "'\\)\\.onclick = generate"));
  assert.doesNotMatch(html, /id="btn-report-csv"|id="modal-report-whatsapp"|report-file-icon|AttendanceReportFiles/);
});

test('simplified report menu keeps secondary controls below the table in one disclosure', () => {
  const report = html.slice(html.indexOf('id="reports-view"'), html.indexOf('<!-- MODAL CREAR SOLICITUD'));
  assert.ok(report.indexOf('id="report-table"') < report.indexOf('id="report-options"'));
  assert.ok(report.indexOf('id="report-table"') < report.indexOf('id="report-period-total"'));
  assert.ok(report.indexOf('id="report-table"') < report.indexOf('id="report-scroll-controls"'));
  assert.match(report, /<details id="report-options"[^>]*>\s*<summary>Opciones del reporte<\/summary>/);
  assert.equal((report.match(/<details\b/g) || []).length, 2, 'preview and options are independent native disclosures');
  assert.match(report, /<details id="report-preview"[^>]*>\s*<summary>Vista previa<\/summary>/);
  assert.ok(report.indexOf('id="report-preview"') < report.indexOf('class="report-view-modes"'));
  assert.equal((report.match(/id="btn-report-(?:pdf|excel|csv)"/g) || []).length, 2);
  assert.doesNotMatch(report, /btn-report-download|report-download-choices|btn-report-share-excel|btn-report-whatsapp/);
  const options = report.slice(report.indexOf('<details id="report-options"'), report.indexOf('</details>', report.indexOf('<details id="report-options"')));
  for (const id of ['report-person-summary', 'report-people-list', 'report-name-mode', 'report-density']) assert.ok(options.includes(`id="${id}"`));
});

test('the existing daily text WhatsApp sender remains byte-identical and separate', () => {
  const start = html.indexOf('        async function shareToWhatsApp(');
  const end = html.indexOf('\n        function ', start + 20);
  assert.equal(require('node:crypto').createHash('sha256').update(html.slice(start, end)).digest('hex'), 'cf66c37ca5938f1c3334a26a0abd496f4ed3e3266147dd88c1f81e17e80afee4');
});
