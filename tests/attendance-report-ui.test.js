const { test } = require('node:test');
const assert = require('node:assert/strict');
const Model = require('../attendance-report.js');
const UI = () => require('../attendance-report-ui.js');
const data = () => ({ users: [
  { id: 'a', number: '001', name: 'Ana José Ríos', workContextId: 'n' },
  { id: 'b', number: '002', name: 'Beto Pérez', workContextId: 'n' },
  { id: 'c', number: '003', name: 'Otro equipo', workContextId: 's' }
], attendance: { '2026-10-01': { a: { status: 'present', hours: 0 }, b: { status: 'present', hours: 12 } },
  '2026-10-08': { a: { status: 'present', hours: 4 } } }, workContext: { id: 'n', name: 'Norte' } });
const params = { from: '2026-10-01', to: '2026-10-08', expectedHours: 8 };

test('presentation changes do not alter identity; zero and missing have different meaning', () => {
  assert.equal(UI().nameFor('Ana José Ríos', 'first'), 'Ana');
  assert.equal(UI().nameFor('Ana José Ríos', 'initials'), 'AJR');
  assert.equal(UI().nameFor('Ana José Ríos', 'full'), 'Ana José Ríos');
  assert.equal(UI().cellState(null).text, '—');
  assert.equal(UI().cellState(0).kind, 'below');
  assert.equal(UI().cellState(1).kind, 'complete');
  assert.equal(UI().cellState(1.5).kind, 'extra');
});
test('session defaults only once, preserves selection on data updates and pins old captured exports', () => {
  const session = UI().createSession(Model), source = data();
  session.refresh(source, params);
  assert.deepEqual(session.getSnapshot().scope.employeeIds, ['a', 'b']);
  session.select('b', false);
  session.refresh(source, params);
  const captured = session.getSnapshot();
  assert.deepEqual(captured.scope.employeeIds, ['a']);
  source.attendance['2026-10-01'].a.hours = 8;
  session.refresh(source, params);
  assert.equal(captured.rows[0].hours[0], 0);
  assert.equal(session.getSnapshot().rows[0].hours[0], 8);
});
test('changed context and deleted people require explicit selection approval, never widening scope', () => {
  const session = UI().createSession(Model), source = data();
  session.refresh(source, params);
  source.users = source.users.filter(user => user.id !== 'b');
  session.refresh(source, params);
  assert.equal(session.getSnapshot(), null);
  assert.equal(session.needsReview(), true);
  session.approve(source);
  session.refresh(source, params);
  assert.deepEqual(session.getSnapshot().scope.employeeIds, ['a']);
  source.workContext = { id: 's', name: 'Sur' };
  session.refresh(source, params);
  assert.equal(session.getSnapshot(), null);
  session.approve(source);
  session.refresh(source, params);
  assert.deepEqual(session.getSnapshot().scope.employeeIds, ['c']);
});
test('empty, invalid, oversized and unresolved-context reports are not exportable', () => {
  const session = UI().createSession(Model), source = data();
  session.refresh(source, params);
  session.select('a', false); session.select('b', false);
  session.refresh(source, params); assert.equal(session.getSnapshot(), null);
  session.selectAll(source);
  for (const invalid of [{ ...params, to: '2026-02-30' }, { ...params, to: '2027-01-10' }, { ...params, expectedHours: 0 }]) {
    session.refresh(source, invalid); assert.equal(session.getSnapshot(), null); assert.ok(session.getError());
  }
  session.refresh({ ...source, contextMissing: true, workContext: null }, params);
  assert.equal(session.getSnapshot(), null);
});
test('week/day projections reuse the canonical model and keep period totals distinct', () => {
  const source = data(), snapshot = Model.buildPreviewSnapshot({ ...source, ...params, selectedEmployeeIds: ['a', 'b'] });
  const week = UI().sliceSnapshot(snapshot, snapshot.days.filter(day => day.weekIndex === 0).map(day => day.date), Model);
  assert.deepEqual(week.days.map(day => day.date), ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
  assert.equal(week.totals.totalRatio, 1.5);
  assert.equal(snapshot.totals.totalRatio, 2);
  assert.equal(week.rows[0].hours[0], 0);
  assert.equal(week.rows[0].ratio[1], null);
});

test('incompatible report APIs fail closed with a repair reason, including missing rangeDays', () => {
  for (const model of [null, {}, { rangeDays: Model.rangeDays }, { buildPreviewSnapshot: Model.buildPreviewSnapshot }]) {
    const session = UI().createSession(model);
    assert.doesNotThrow(() => session.refresh(data(), params));
    assert.equal(session.getSnapshot(), null);
    assert.equal(session.needsRepair(), true);
    assert.match(session.getError(), /actualizar|renuev/i);
    assert.doesNotMatch(session.getError(), /fechas/);
  }
});
test('invalid dates and unexpected model failures are distinct and invalidate an earlier snapshot', () => {
  const model = { ...Model }, session = UI().createSession(model);
  session.refresh(data(), params); assert.ok(session.getSnapshot());
  for (const value of ['2026-02-30', '', 'not-a-date']) {
    session.refresh(data(), { ...params, from: value });
    assert.equal(session.getSnapshot(), null); assert.match(session.getError(), /fechas/);
    assert.equal(session.needsRepair(), false);
  }
  model.rangeDays = () => { throw new Error('unexpected'); };
  assert.doesNotThrow(() => session.refresh(data(), params));
  assert.equal(session.getSnapshot(), null); assert.doesNotMatch(session.getError(), /fechas/);
  model.rangeDays = Model.rangeDays;
  model.buildPreviewSnapshot = () => { throw new Error('unexpected'); };
  session.refresh(data(), params);
  assert.equal(session.getSnapshot(), null); assert.doesNotMatch(session.getError(), /fechas/);
});


test('preview windows anchor to the selected start, not canonical export week boundaries', () => {
  for (const from of ['2026-11-01', '2026-11-04']) for (const length of [1, 5, 7, 8, 14, 15]) {
    const to = new Date(Date.parse(from + 'T00:00:00Z') + (length - 1) * 864e5).toISOString().slice(0, 10);
    const snapshot = Model.buildPreviewSnapshot({ ...data(), from, to, expectedHours: 8, selectedEmployeeIds: ['a', 'b'] });
    const before = JSON.stringify(snapshot), dates = [];
    for (let index = 0; index < Math.ceil(length / 7); index++) {
      const window = UI().previewWindow(snapshot, index, Model);
      assert.equal(window.index, index);
      assert.equal(window.count, Math.ceil(length / 7));
      assert.deepEqual(window.snapshot.days.map(day => day.date), snapshot.days.slice(index * 7, index * 7 + 7).map(day => day.date));
      dates.push(...window.snapshot.days.map(day => day.date));
    }
    assert.deepEqual(dates, snapshot.days.map(day => day.date));
    assert.equal(UI().previewWindow(snapshot, -1, Model).index, 0);
    assert.equal(UI().previewWindow(snapshot, 999, Model).index, Math.ceil(length / 7) - 1);
    assert.equal(JSON.stringify(snapshot), before, 'presentation never mutates canonical export weeks');
  }
});
test('preview windows preserve selected identity, scope, zero/missing cells and period totals', () => {
  const snapshot = Model.buildPreviewSnapshot({ ...data(), ...params, selectedEmployeeIds: ['a', 'b'] });
  const before = JSON.stringify(snapshot), first = UI().previewWindow(snapshot, 0, Model).snapshot;
  const last = UI().previewWindow(snapshot, 1, Model).snapshot;
  assert.deepEqual(first.scope, snapshot.scope);
  assert.deepEqual(last.rows.map(row => row.employee), snapshot.rows.map(row => row.employee));
  assert.equal(first.rows[0].hours[0], 0);
  assert.equal(first.rows[0].ratio[1], null);
  assert.equal(first.totals.totalRatio, 1.5);
  assert.equal(last.totals.totalRatio, 0.5);
  assert.equal(snapshot.totals.totalRatio, 2);
  assert.equal(JSON.stringify(snapshot), before);
});

test('sessions reuse the current strict canonical date validator including year zero', () => {
  const session = UI().createSession(Model);
  session.refresh(data(), { ...params, from: '0000-01-01', to: '0000-01-01' });
  assert.equal(session.getSnapshot().from, '0000-01-01');
  for (const from of ['2026-02-30', '01-10-2026', ' 2026-10-01']) {
    session.refresh(data(), { ...params, from });
    assert.equal(session.getSnapshot(), null);
  }
});
