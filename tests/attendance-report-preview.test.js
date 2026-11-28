const { test } = require('node:test');
const assert = require('node:assert/strict');
const Report = require('../attendance-report.js');

function input(overrides = {}) {
  return {
    users: [
      { id: 'n2', number: '002', name: 'Ana Ríos', workContextId: 'north', position: 'Oficial', paused: true, sueldo: '1200', extraPositions: ['Ayudante'] },
      { id: 'n1', number: '001', name: 'Ana Ríos', workContextId: 'north' },
      { id: 's1', number: '001', name: 'Otro equipo', workContextId: 'south' },
      { id: 'free', number: '003', name: 'Sin asignar' }
    ],
    attendance: {
      '2024-02-28': { n1: { status: 'present', hours: 0 }, n2: { status: 'present', hours: 8 }, s1: { status: 'present', hours: 99 } },
      '2024-02-29': { n1: { status: 'present', hours: 4 }, n2: { status: 'present', hours: 12 } },
      '2024-03-01': { n1: { status: 'absent', hours: 8 }, n2: { status: 'present', hours: 7 } },
      '2024-03-02': { n1: { status: 'present', hours: 100 } }
    },
    from: '2024-02-28', to: '2024-03-01', expectedHours: 8,
    selectedEmployeeIds: ['n2', 'n1'], workContext: { id: 'north', name: 'Obra Norte' },
    ...overrides
  };
}

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

test('preview pins selected stable identities, real numbers, context and inclusive period', () => {
  const source = freeze(input());
  const snapshot = Report.buildPreviewSnapshot(source);
  assert.deepEqual(snapshot.scope, { workContext: { id: 'north', name: 'Obra Norte' }, employeeIds: ['n1', 'n2'] });
  assert.deepEqual(snapshot.rows.map(row => [row.employee.id, row.employee.number, row.employee.name]), [
    ['n1', '001', 'Ana Ríos'], ['n2', '002', 'Ana Ríos']
  ]);
  assert.deepEqual(snapshot.days.map(day => day.date), ['2024-02-28', '2024-02-29', '2024-03-01']);
  assert.equal(snapshot.from, source.from);
  assert.equal(snapshot.to, source.to);
  assert.equal(snapshot.expectedHours, 8);
  assert.equal(snapshot.rows[1].employee.position, 'Oficial', 'explicit selection retains a paused employee and the actual assignment');
  assert.equal(snapshot.rows[1].employee.sueldo, '1200');
  assert.equal('extraPositions' in snapshot.rows[1].employee, false, 'unneeded mutable repository metadata is not shared');
});

test('zero, missing and absent stay distinct; row and aggregate totals reuse existing semantics', () => {
  const source = input(), snapshot = Report.buildPreviewSnapshot(source);
  assert.deepEqual(snapshot.rows[0].hours, [0, 4, null]);
  assert.deepEqual(snapshot.rows[0].ratio, [0, 0.5, null]);
  assert.deepEqual(snapshot.rows[1].ratio, [1, 1.5, 0.88]);
  assert.deepEqual(snapshot.totals, { totalHours: 31, totalRatio: 3.88, daysPresent: 5, overtimeHours: 4 });
  const legacy = Report.buildAttendanceReport(source.users.slice(0, 2), source.attendance, source.from, source.to, 8);
  for (let index = 0; index < legacy.rows.length; index++) {
    const { employee, ...values } = legacy.rows[index];
    const { employee: identity, ...previewValues } = snapshot.rows[index];
    assert.deepEqual(previewValues, values, employee.id);
  }
  const shorterDay = Report.buildPreviewSnapshot(input({ expectedHours: 4 }));
  assert.deepEqual(shorterDay.rows[0].ratio, [0, 1, null]);
  assert.equal(shorterDay.rows[1].totalRatio, 6.75);
  assert.equal(Report.buildPreviewSnapshot(input({ expectedHours: 0 })).expectedHours, 8);
});

test('explicit all-context scope never includes unselected people or defaults an empty selection to all', () => {
  const snapshot = Report.buildPreviewSnapshot(input({ workContext: null, selectedEmployeeIds: ['s1', 'free', 'free'] }));
  assert.deepEqual(snapshot.scope.employeeIds, ['s1', 'free']);
  assert.equal(snapshot.scope.workContext, null);
  assert.equal(snapshot.rows[0].totalHours, 99);
  assert.deepEqual(snapshot.rows[1].hours, [null, null, null]);
  const empty = Report.buildPreviewSnapshot(input({ selectedEmployeeIds: [] }));
  assert.deepEqual(empty.rows, []);
  assert.deepEqual(empty.totals, { totalHours: 0, totalRatio: 0, daysPresent: 0, overtimeHours: 0 });
});

test('stale, ambiguous and outside-context selection fails rather than silently changing scope', () => {
  for (const selectedEmployeeIds of [['missing'], ['n1', 's1'], ['free']]) {
    assert.throws(() => Report.buildPreviewSnapshot(input({ selectedEmployeeIds })), /selected employee/i);
  }
  const duplicate = input();
  duplicate.users.push({ ...duplicate.users[0], name: 'Ambiguous identity' });
  assert.throws(() => Report.buildPreviewSnapshot(duplicate), /duplicate employee/i);
  duplicate.users.at(-1).workContextId = 'south';
  assert.throws(() => Report.buildPreviewSnapshot(duplicate), /duplicate employee/i, 'global IDs cannot ambiguously identify different contexts');
  assert.throws(() => Report.buildPreviewSnapshot(input({ selectedEmployeeIds: undefined })), /selection/i);
  for (const workContext of [undefined, { id: '', name: 'Invalid' }, { id: 'north', name: '' }]) {
    assert.throws(() => Report.buildPreviewSnapshot(input({ workContext })), /context/i);
  }
});

test('the snapshot detaches identity, selection, context and attendance from subsequent input changes', () => {
  const source = input(), before = structuredClone(source);
  const snapshot = Report.buildPreviewSnapshot(source);
  assert.deepEqual(source, before, 'building never mutates input');
  source.users[1].name = 'Changed later';
  source.users[0].position = 'Changed assignment';
  source.users[0].workContextId = 'south';
  source.workContext.name = 'Changed context';
  source.selectedEmployeeIds.push('s1');
  source.attendance['2024-02-28'].n2.hours = 1;
  assert.equal(snapshot.rows[0].employee.name, 'Ana Ríos');
  assert.equal(snapshot.rows[1].employee.position, 'Oficial');
  assert.equal(snapshot.rows[1].employee.workContextId, 'north');
  assert.equal(snapshot.rows[1].hours[0], 8);
  assert.equal(snapshot.scope.workContext.name, 'Obra Norte');
  assert.deepEqual(snapshot.scope.employeeIds, ['n1', 'n2']);
  snapshot.rows[0].employee.name = 'Snapshot only';
  assert.equal(source.users[1].name, 'Changed later');
});

test('Gregorian dates are strict, reversed periods fail and legitimate long ranges have no invented cap', () => {
  for (const date of ['bad', '', '2026-1-01', '2026-01-00', '2026-01-01T00:00:00Z', '2026-02-29', '1900-02-29', '2024-02-30', '2026-04-31']) {
    assert.throws(() => Report.buildPreviewSnapshot(input({ from: date })), /period/i, date);
    assert.throws(() => Report.buildPreviewSnapshot(input({ to: date })), /period/i, date);
  }
  assert.throws(() => Report.buildPreviewSnapshot(input({ from: '2024-03-02' })), /period/i);
  for (const year of ['0000', '2000', '2024']) {
    const snapshot = Report.buildPreviewSnapshot(input({ from: `${year}-02-28`, to: `${year}-03-01` }));
    assert.equal(snapshot.days[1].date, `${year}-02-29`);
    assert.equal(snapshot.days.length, 3);
  }
  assert.equal(Report.buildPreviewSnapshot(input({ from: '2024-01-01', to: '2024-12-31' })).days.length, 366);
});

test('invalid numeric report inputs do not produce non-finite snapshot totals', () => {
  for (const expectedHours of [Infinity, -Infinity, NaN]) {
    assert.throws(() => Report.buildPreviewSnapshot(input({ expectedHours })), /expected hours/i);
  }
  for (const hours of [Infinity, -Infinity, NaN]) {
    const source = input();
    source.attendance['2024-02-28'].n1.hours = hours;
    assert.throws(() => Report.buildPreviewSnapshot(source), /attendance hours/i);
  }
});
