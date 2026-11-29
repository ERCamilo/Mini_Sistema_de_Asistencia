const { test } = require('node:test');
const assert = require('node:assert/strict');
const Files = require('../attendance-report-files.js');
const snapshot = { from: '2026-10-01', to: '2026-10-08', rows: [{ employee: { id: 'a', number: '001', name: 'Ana José' } }], scope: { workContext: { name: 'Obra Norte' } } };
const file = () => new File(['%PDF-real'], 'asistencia.pdf', { type: 'application/pdf' });
test('preparation captures the exact selected snapshot and file format', async () => {
  let captured;
  const handoff = Files.createHandoff(async (report, format) => { captured = [report, format]; return file(); });
  await handoff.prepare(snapshot, 'pdf');
  assert.deepEqual(captured, [snapshot, 'pdf']);
  assert.equal(handoff.getState().file.name, 'asistencia.pdf');
  assert.notEqual(handoff.getState().snapshot, snapshot);
  assert.deepEqual(handoff.getState().snapshot, snapshot);
});
test('close and replacement invalidate pending asynchronous files without reopening', async () => {
  const resolves = [];
  const handoff = Files.createHandoff(() => new Promise(resolve => resolves.push(resolve)));
  const first = handoff.prepare(snapshot, 'pdf');
  const second = handoff.prepare(snapshot, 'xlsx');
  resolves[0](file()); await first;
  assert.equal(handoff.getState().status, 'preparing');
  handoff.close(); resolves[1](file()); await second;
  assert.equal(handoff.getState().status, 'closed');
  assert.equal(handoff.getState().file, null);
  assert.equal(handoff.getState().snapshot, null);
});
test('native sharing starts synchronously on the fresh tap; cancel/failure never downloads', async () => {
  const handoff = Files.createHandoff(async () => file()); await handoff.prepare(snapshot, 'pdf');
  let invoked = false;
  const sharing = handoff.share({ canShare: () => true, share: data => { invoked = true; assert.ok(data.files[0] instanceof File); return Promise.reject(new DOMException('Cancelled', 'AbortError')); } });
  assert.equal(invoked, true, 'share is invoked before returning the promise, with no await');
  await sharing; assert.equal(handoff.getState().status, 'cancelled');
  await handoff.share({ canShare: () => true, share: () => Promise.reject(new Error('Unavailable')) });
  assert.equal(handoff.getState().status, 'failed');
  assert.ok(handoff.getState().file);
  await handoff.share({ canShare: () => false }); assert.equal(handoff.getState().status, 'unsupported');
  const preparedFile = handoff.getState().file;
  let capabilityCalls = 0, shareCalls = 0;
  await handoff.share({
    canShare: () => { capabilityCalls++; throw new Error('policy'); },
    share: () => { shareCalls++; return Promise.resolve(); }
  });
  assert.equal(capabilityCalls, 1);
  assert.equal(shareCalls, 0);
  assert.equal(handoff.getState().status, 'unsupported');
  assert.equal(handoff.getState().file, preparedFile);
});
test('late share completion and preparation errors are safe and do not revive closed state', async () => {
  const handoff = Files.createHandoff(async () => file()); await handoff.prepare(snapshot, 'pdf');
  let resolve;
  const sharing = handoff.share({ canShare: () => true, share: () => new Promise(done => { resolve = done; }) });
  handoff.close(); resolve(); await sharing; assert.equal(handoff.getState().status, 'closed');
  const broken = Files.createHandoff(async () => { throw new Error('loader'); });
  await broken.prepare(snapshot, 'pdf'); assert.equal(broken.getState().status, 'error'); assert.equal(broken.getState().file, null);
});
test('file construction keeps actual bytes, date filename and PDF/XLSX MIME types', async () => {
  for (const format of ['pdf', 'xlsx']) {
    const blob = new Blob(['actual file bytes']);
    const result = Files.fileFromBlob(blob, snapshot, format);
    assert.equal(result.name, `asistencia_2026-10-01_a_2026-10-08.${format}`);
    assert.equal(await result.text(), 'actual file bytes');
    assert.equal(result.type, format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.equal(Files.canShare(result, {}), false);
  }
});

test('formats expose the exact action matrix and Excel rejects every native share intent', async () => {
  assert.deepEqual(Files.actionsFor('pdf'), ['download', 'share', 'whatsapp']);
  assert.deepEqual(Files.actionsFor('csv'), ['download', 'share', 'whatsapp']);
  assert.deepEqual(Files.actionsFor('xlsx'), ['download']);
  let calls = 0;
  const handoff = Files.createHandoff(async () => new File(['PK-real'], 'report.xlsx'));
  await handoff.prepare(snapshot, 'xlsx');
  const host = { canShare: () => { calls++; return true; }, share: () => { calls++; return Promise.resolve(); } };
  await handoff.share(host, 'share'); await handoff.share(host, 'whatsapp');
  await handoff.share(host, 'download'); // Untrusted JS callers cannot reinterpret the action policy.
  assert.equal(calls, 0); assert.equal(handoff.getState().status, 'ready');
});
test('preparation detaches scope once and repeated actions reuse the same file', async () => {
  const source = structuredClone(snapshot); let captures = 0, generated;
  const handoff = Files.createHandoff(async report => { captures++; generated = report; return file(); });
  await handoff.prepare(source, 'csv');
  source.rows[0].employee.name = 'Changed'; source.to = '2099-01-01';
  assert.equal(generated.rows[0].employee.name, 'Ana José'); assert.equal(generated.to, snapshot.to);
  const capturedFile = handoff.getState().file, shared = [];
  const host = { canShare: () => true, share: data => { shared.push(data); return Promise.resolve(); } };
  await handoff.share(host, 'share'); await handoff.share(host, 'whatsapp');
  assert.equal(captures, 1); assert.equal(shared.length, 2);
  for (const item of shared) { assert.equal(item.files[0], capturedFile); assert.equal(item.title, capturedFile.name); }
  assert.equal(handoff.getState().intent, 'whatsapp');
});
test('CSV file construction preserves BOM bytes and uses exact text/csv MIME', async () => {
  const blob = new Blob(['\uFEFFNúmero,Nombre\r\n"001","Ana"\r\n']);
  const result = Files.fileFromBlob(blob, snapshot, 'csv');
  assert.equal(result.type, 'text/csv'); assert.equal(result.name, 'asistencia_2026-10-01_a_2026-10-08.csv');
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), new Uint8Array(await blob.arrayBuffer()));
});
test('native failures retain only whitelisted facts and distinguish cancellation from transport/policy failures', async () => {
  const handoff = Files.createHandoff(async () => file()); await handoff.prepare(snapshot, 'pdf');
  for (const [name, reason] of [['NotAllowedError', 'not-allowed'], ['InvalidStateError', 'busy'], ['TypeError', 'invalid-data'], ['DataError', 'transmit'], ['SecurityError', 'not-allowed'], ['UntrustedError', 'unknown']]) {
    await handoff.share({ canShare: () => true, share: () => Promise.reject(new DOMException('SECRET user data token', name)) });
    assert.equal(handoff.getState().status, 'failed'); assert.equal(handoff.getState().failure, reason);
    assert.doesNotMatch(JSON.stringify(handoff.getState()), /SECRET|token/);
  }
  await handoff.share({ canShare: () => true, share: () => Promise.reject(new DOMException('Cancelled', 'AbortError')) });
  assert.equal(handoff.getState().status, 'cancelled'); assert.equal(handoff.getState().failure, null);
});
test('replacement cancels late share outcomes and sharing/preparing ignore duplicate taps', async () => {
  let release, calls = 0;
  const handoff = Files.createHandoff(async () => file()); await handoff.prepare(snapshot, 'pdf');
  const host = { canShare: () => true, share: () => { calls++; return new Promise(resolve => { release = resolve; }); } };
  const sharing = handoff.share(host); await handoff.share(host); assert.equal(calls, 1);
  await handoff.prepare(snapshot, 'csv'); release(); await sharing;
  assert.equal(handoff.getState().status, 'ready'); assert.equal(handoff.getState().format, 'csv');
  let finish;
  const pending = Files.createHandoff(() => new Promise(resolve => { finish = resolve; }));
  const preparing = pending.prepare(snapshot, 'pdf'); await pending.share(host); assert.equal(calls, 1);
  pending.close(); finish(file()); await preparing; assert.equal(pending.getState().status, 'closed');
});


test('late share rejections do not replace a newer preparation error', async () => {
  for (const name of ['AbortError', 'NotAllowedError']) {
    let rejectShare;
    const handoff = Files.createHandoff(async (_source, format) => {
      if (format === 'csv') throw new Error('Synthetic preparation failure');
      return file();
    });
    await handoff.prepare(snapshot, 'pdf');
    const sharing = handoff.share({
      canShare: () => true, share: () => new Promise((_resolve, reject) => { rejectShare = reject; })
    }, 'whatsapp');
    await handoff.prepare({ ...snapshot, to: '2026-10-09' }, 'csv');
    const replacement = handoff.getState();
    rejectShare(new DOMException('Synthetic late response', name));
    await sharing;
    assert.equal(handoff.getState(), replacement);
    assert.equal(replacement.status, 'error');
    assert.equal(replacement.format, 'csv');
    assert.equal(replacement.file, null);
    assert.equal(replacement.snapshot.to, '2026-10-09');
  }
});

test('typed builders preserve real PDF, XLSX and CSV bytes for the selected canonical period', async () => {
  const Model = require('../attendance-report.js');
  const Csv = require('../attendance-report-csv.js');
  const source = Model.buildPreviewSnapshot({ users: [
    { id: 'a', number: '001', name: 'Ana José', position: 'Oficial' },
    { id: 'b', number: '002', name: 'Excluded' }
  ], attendance: { '2026-01-31': { a: { status: 'present', hours: 0 } }, '2026-02-02': { a: { status: 'present', hours: 4 } } },
    from: '2026-01-31', to: '2026-02-02', expectedHours: 8, selectedEmployeeIds: ['a'], workContext: null });
  const before = JSON.stringify(source);
  const vm = require('node:vm'), fs = require('node:fs');
  const context = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(require.resolve('../vendor/xlsx-js-style.min.js'), 'utf8'), context);
  const XLSX = context.XLSX;
  const excel = Files.buildExcelFile(source, XLSX);
  assert.ok(excel instanceof File);
  assert.equal(excel.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const bytes = await excel.arrayBuffer();
  assert.deepEqual([...new Uint8Array(bytes).slice(0, 2)], [80, 75]);
  const workbook = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets.Resumen, { header: 1 });
  assert.equal(rows.length, 2); assert.equal(rows[1][1], 'Ana José'); assert.equal(rows[1][4], 4);
  assert.deepEqual(Array.from(XLSX.utils.sheet_to_json(workbook.Sheets['Detalle Horas'], { header: 1 })[1]), ['Empleado', '31/1', '1/2', '2/2', 'Total']);
  const JsPDF = require('../vendor/jspdf.umd.min.js').jsPDF;
  require('../vendor/jspdf.plugin.autotable.min.js').applyPlugin(JsPDF);
  const pdf = Files.buildPdfFile(source, JsPDF), text = await pdf.text();
  assert.equal(pdf.type, 'application/pdf'); assert.ok(text.startsWith('%PDF-'));
  assert.match(text, /2026-01-31  a  2026-02-02/); assert.match(text, /Ana Jose/); assert.doesNotMatch(text, /Excluded/);
  const csv = Files.fileFromBlob(new Blob([Csv.buildCsv(source)]), source, 'csv');
  assert.equal(csv.type, 'text/csv'); assert.deepEqual([...new Uint8Array(await csv.arrayBuffer()).slice(0, 3)], [239, 187, 191]);
  assert.match(await csv.text(), /Ana José/); assert.doesNotMatch(await csv.text(), /Excluded/);
  for (const file of [excel, pdf, csv]) assert.match(file.name, /^asistencia_2026-01-31_a_2026-02-02\./);
  assert.equal(JSON.stringify(source), before);
});
