const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Report = require('../attendance-report.js');
const Csv = require('../attendance-report-csv.js');

function snapshot(overrides = {}) {
  return Report.buildPreviewSnapshot({
    users: [
      { id: 'selected', number: '001', name: 'Ana Ríos', position: 'Oficial', workContextId: 'north' },
      { id: 'excluded', number: '002', name: 'Not selected', workContextId: 'north' },
      { id: 'other-context', number: '003', name: 'Other context', workContextId: 'south' }
    ],
    attendance: {
      '2026-11-01': { selected: { status: 'present', hours: 0 }, excluded: { status: 'present', hours: 99 } },
      '2026-11-02': { selected: { status: 'present', hours: 10.5 } },
      '2026-11-03': { selected: { status: 'absent', hours: 8 } }
    },
    from: '2026-11-01', to: '2026-11-03', expectedHours: 8,
    selectedEmployeeIds: ['selected'], workContext: { id: 'north', name: 'Obra Norte' },
    ...overrides
  });
}

// Small independent reader verifies escaped cells without adding a dependency.
function records(csv) {
  assert.equal(csv[0], '\uFEFF');
  const rows = [], row = [];
  let cell = '', quoted = false;
  for (let i = 1; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && char === ',') {
      row.push(cell); cell = '';
    } else if (!quoted && char === '\r' && csv[i + 1] === '\n') {
      row.push(cell); rows.push([...row]); row.length = 0; cell = ''; i++;
    } else cell += char;
  }
  assert.equal(quoted, false, 'all quotes close');
  assert.equal(cell, '', 'all records have a terminating CRLF');
  assert.equal(row.length, 0);
  return rows;
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test('one-day CSV has exact Spanish column order, literal leading-zero ID and BOM/CRLF bytes', () => {
  const csv = Csv.buildCsv(snapshot({ to: '2026-11-01' }));
  assert.equal(csv, '\uFEFFNúmero,Nombre,Posición,01-11-2026 Horas,01-11-2026 Jornadas,Días presentes,Horas totales,Horas extra,Jornadas totales\r\n'
    + '"001","Ana Ríos","Oficial",0,0,1,0,0,0\r\n');
  assert.equal(Buffer.from(csv, 'utf8').subarray(0, 3).toString('hex'), 'efbbbf');
  assert.doesNotMatch(csv, /=.?001|\'001/);
});

test('full selected period and scope come directly from the canonical snapshot, not a seven-day window', () => {
  const source = snapshot({ to: '2026-11-15' });
  const matrix = records(Csv.buildCsv(source));
  assert.equal(matrix.length, 2, 'only the selected person is exported');
  assert.equal(matrix[0].length, 3 + 2 * 15 + 4);
  source.days.forEach((day, i) => {
    const [year, month, date] = day.date.split('-');
    assert.deepEqual(matrix[0].slice(3 + 2 * i, 5 + 2 * i), [`${date}-${month}-${year} Horas`, `${date}-${month}-${year} Jornadas`]);
    assert.deepEqual(matrix[1].slice(3 + 2 * i, 5 + 2 * i), [source.rows[0].hours[i], source.rows[0].ratio[i]].map(value => value == null ? '' : String(value)));
  });
  assert.deepEqual(matrix[1].slice(0, 3), ['001', 'Ana Ríos', 'Oficial']);
  assert.deepEqual(matrix[1].slice(-4), ['2', '10.5', '2.5', '1.31']);
  assert.doesNotMatch(Csv.buildCsv(source), /Not selected|Other context|99/);
});

test('existing row order and totals are projected, never sorted or recomputed', () => {
  const source = snapshot();
  source.rows[0].daysPresent = 17;
  source.rows[0].totalHours = 23.75;
  source.rows[0].overtimeHours = 4.25;
  source.rows[0].totalRatio = 9.5;
  source.rows.unshift({ ...source.rows[0], employee: { id: 'second', number: '009', name: 'Zoe' } });
  const matrix = records(Csv.buildCsv(source));
  assert.deepEqual(matrix.slice(1).map(row => row[0]), ['009', '001']);
  assert.deepEqual(matrix[2].slice(-4), ['17', '23.75', '4.25', '9.5']);
});

test('Unicode, commas, quotes and embedded CRLF round-trip as text in equal-width records', () => {
  const source = snapshot();
  source.rows[0].employee = { id: 'selected', number: '00,1', name: 'María "Luz", 李\r\nGarcía', position: 'Diseño 🛠' };
  const csv = Csv.buildCsv(source), matrix = records(csv);
  assert.deepEqual(matrix[1].slice(0, 3), ['00,1', 'María "Luz", 李\r\nGarcía', 'Diseño 🛠']);
  assert.ok(csv.includes('"María ""Luz"", 李\r\nGarcía"'));
  assert.equal(matrix[0].length, matrix[1].length);
});

test('missing/null text and numeric cells are blank while numeric zero stays explicit', () => {
  const source = snapshot();
  source.rows[0].employee.number = null;
  delete source.rows[0].employee.name;
  delete source.rows[0].employee.position;
  source.rows[0].hours = [null, undefined, 0];
  source.rows[0].ratio = [undefined, null, 0];
  source.rows[0].daysPresent = null;
  delete source.rows[0].totalHours;
  source.rows[0].overtimeHours = 0;
  source.rows[0].totalRatio = 0;
  assert.deepEqual(records(Csv.buildCsv(source))[1], ['', '', '', '', '', '', '', '0', '0', '', '', '0', '0']);
});

test('empty selection emits only the full-period header, never defaults to all people', () => {
  const matrix = records(Csv.buildCsv(snapshot({ selectedEmployeeIds: [] })));
  assert.equal(matrix.length, 1);
  assert.equal(matrix[0].length, 13);
});

test('untrusted identity text prefixes ASCII/fullwidth formulas, hidden starts and leading controls', () => {
  const unsafe = ['=1+1', '+1', '-1', '@SUM(A1)', '＝1', '＋1', '－1', '＠SUM(A1)',
    '  =1', '\u00a0+1', '\t=1', '\r=1', '\n=1', '\u0000=1', '\u007f=1', '\u0085=1',
    '\u200b=1', '\u200e@SUM(A1)', '\uFEFF-1', '\tordinary', ' \rordinary', '\n', '=1,"x"\r\n=2'];
  for (const field of ['number', 'name', 'position']) {
    for (const value of unsafe) {
      const source = snapshot();
      source.rows[0].employee[field] = value;
      const csv = Csv.buildCsv(source), row = records(csv)[1];
      assert.equal(row[['number', 'name', 'position'].indexOf(field)], "'" + value, `${field}: ${JSON.stringify(value)}`);
      assert.equal(records(csv).length, 2, 'delimiters cannot create a new cell or record');
      assert.equal(row.length, 13);
    }
  }
});

test('ordinary identity text is not prefixed and negative model-supported numbers stay numeric', () => {
  const source = snapshot({ attendance: { '2026-11-01': { selected: { status: 'present', hours: -4.5 } } } });
  source.rows[0].employee.name = '  Ana - Ríos';
  source.rows[0].employee.position = "O'Brien";
  const row = records(Csv.buildCsv(source))[1];
  assert.deepEqual(row.slice(0, 5), ['001', '  Ana - Ríos', "O'Brien", '-4.5', '-0.56']);
  assert.deepEqual(row.slice(-4), ['1', '-4.5', '0', '-0.56']);
  assert.ok(Csv.buildCsv(source).includes(',-4.5,-0.56,'));
});

test('invalid daily or total numbers throw instead of emitting NaN/Infinity or coercing strings', () => {
  for (const field of ['hours', 'ratio', 'daysPresent', 'totalHours', 'overtimeHours', 'totalRatio']) {
    for (const invalid of [NaN, Infinity, -Infinity, '8', false, {}]) {
      const source = snapshot();
      if (field === 'hours' || field === 'ratio') source.rows[0][field][0] = invalid;
      else source.rows[0][field] = invalid;
      assert.throws(() => Csv.buildCsv(source), /finite number/i, `${field}: ${String(invalid)}`);
    }
  }
});

test('serialization leaves a deeply frozen canonical snapshot and all totals unchanged', () => {
  const source = snapshot({ to: '2026-11-15' }), before = structuredClone(source);
  freeze(source);
  Csv.buildCsv(source);
  assert.deepEqual(source, before);
});

test('browser UMD export builds the same bytes with no DOM or report model global', () => {
  const browser = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../attendance-report-csv.js'), 'utf8'), browser);
  assert.equal(typeof browser.AttendanceReportCsv.buildCsv, 'function');
  assert.equal(browser.AttendanceReportCsv.buildCsv(snapshot()), Csv.buildCsv(snapshot()));
  assert.deepEqual(Object.keys(Csv), ['buildCsv']);
});

test('CSV serializer loads after the canonical report model and is precached exactly once', () => {
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const modelScript = '<script src="./attendance-report.js"></script>';
  const csvScript = '<script src="./attendance-report-csv.js"></script>';
  assert.equal(html.split(csvScript).length - 1, 1);
  assert.ok(html.indexOf(csvScript) > html.indexOf(modelScript));
  assert.equal(sw.split("'./attendance-report-csv.js'").length - 1, 1);
});
