const test = require('node:test');
const assert = require('node:assert/strict');
const AttendanceReport = require('../attendance-report.js');

const users = [
  { id: 'b', name: 'Bruno', number: '2', position: 'Ops' },
  { id: 'a', name: 'Ana', number: '1', position: 'Admin' }
];

const attendance = {
  '2026-01-01': { a: { status: 'present', hours: 8 }, b: { status: 'present', hours: 8 } },
  '2026-01-02': { a: { status: 'present', hours: 4 } },
  '2026-01-03': { a: { status: 'present', hours: 12 } }
};

test('listDays builds the inclusive range with weekday flags and labels', () => {
  const days = AttendanceReport.listDays('2026-01-01', '2026-01-07');
  assert.equal(days.length, 7);
  assert.equal(days[0].date, '2026-01-01');
  assert.equal(days[6].date, '2026-01-07');
  assert.equal(days[0].dateLabel, '1/1');
  days.forEach(d => {
    const p = d.date.split('-').map(Number);
    const wd = new Date(p[0], p[1] - 1, p[2]).getDay();
    assert.equal(d.weekday, wd);
    assert.equal(d.isSunday, wd === 0);
    assert.equal(d.weekdayLabel.length >= 3, true);
  });
});

test('weekIndex increments after each Sunday', () => {
  const days = AttendanceReport.listDays('2026-01-01', '2026-01-14');
  const sundayIdx = days.findIndex(d => d.isSunday);
  assert.ok(sundayIdx >= 0);
  assert.equal(days[sundayIdx].weekIndex, 0);
  assert.equal(days[sundayIdx + 1].weekIndex, 1);
});

test('rangeDays counts inclusive days', () => {
  assert.equal(AttendanceReport.rangeDays('2026-01-01', '2026-01-01'), 1);
  assert.equal(AttendanceReport.rangeDays('2026-01-01', '2026-01-07'), 7);
  assert.equal(AttendanceReport.rangeDays('2026-01-01', '2026-03-31'), 90);
});

test('builds per-employee hours, ratios and totals, sorted by number', () => {
  const report = AttendanceReport.buildAttendanceReport(users, attendance, '2026-01-01', '2026-01-05', 8);
  assert.equal(report.days.length, 5);
  assert.equal(report.expectedHours, 8);
  // sorted by number: Ana (1) before Bruno (2)
  assert.deepEqual(report.rows.map(r => r.employee.name), ['Ana', 'Bruno']);

  const ana = report.rows[0];
  assert.deepEqual(ana.hours, [8, 4, 12, null, null]);
  assert.deepEqual(ana.ratio, [1, 0.5, 1.5, null, null]);
  assert.equal(ana.totalHours, 24);
  assert.equal(ana.totalRatio, 3);
  assert.equal(ana.daysPresent, 3);
  assert.equal(ana.overtimeHours, 4); // only the 12h day is +4 over 8

  const bruno = report.rows[1];
  assert.deepEqual(bruno.hours, [8, null, null, null, null]);
  assert.equal(bruno.totalHours, 8);
  assert.equal(bruno.daysPresent, 1);
  assert.equal(bruno.overtimeHours, 0);
});

test('expectedHours changes the ratio', () => {
  const report = AttendanceReport.buildAttendanceReport(users, attendance, '2026-01-01', '2026-01-03', 4);
  const ana = report.rows[0];
  // 8/4 = 2, 4/4 = 1, 12/4 = 3
  assert.deepEqual(ana.ratio, [2, 1, 3]);
  assert.equal(ana.expectedHours, undefined); // ratio lives on the row, expectedHours on the report
  assert.equal(report.expectedHours, 4);
});

test('absent / unrecorded days are null, never counted', () => {
  const report = AttendanceReport.buildAttendanceReport(users, {}, '2026-01-01', '2026-01-03', 8);
  const ana = report.rows[0];
  assert.deepEqual(ana.hours, [null, null, null]);
  assert.equal(ana.totalHours, 0);
  assert.equal(ana.daysPresent, 0);
});

test('calendar helpers retain every requested date across timezone and year boundaries', () => {
  const { execFileSync } = require('node:child_process');
  for (const TZ of ['UTC', 'America/New_York', 'Asia/Tokyo', 'Pacific/Apia']) {
    const output = execFileSync(process.execPath, ['-e', `
      const report = require(${JSON.stringify(require.resolve('../attendance-report.js'))});
      console.log(JSON.stringify([
        report.rangeDays('2026-03-07', '2026-03-10'),
        report.rangeDays('2026-03-01', '2026-03-31'),
        report.listDays('2026-03-01', '2026-03-31').length,
        report.listDays('2011-12-29', '2011-12-31').map(day => day.date),
        report.listDays('0099-12-31', '0100-01-01').map(day => day.date)
      ]));
    `], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.deepEqual(JSON.parse(output), [4, 31, 31, ['2011-12-29', '2011-12-30', '2011-12-31'], ['0099-12-31', '0100-01-01']], TZ);
  }
});


test('report date fields format canonical dates and accept validated display or legacy ISO values', () => {
  for (const iso of ['2026-01-31', '2024-02-29', '2000-02-29', '0099-12-31', '0000-02-29']) {
    const display = iso.split('-').reverse().join('-');
    assert.equal(AttendanceReport.formatReportDate(iso), display);
    assert.equal(AttendanceReport.parseReportDate(display), iso);
    assert.equal(AttendanceReport.parseReportDate(iso), iso);
  }
});

test('report date fields reject rollovers, ambiguous shapes and non-date values', () => {
  for (const value of ['', '2026-02-29', '29-02-2026', '1900-02-29', '31-04-2026',
    '2026-00-01', '01-13-2026', '2026-01-00', '2026-1-02', '1-02-2026',
    '01/02/2026', ' 2026-01-02', '2026-01-02T00:00:00Z', null, undefined, 20260102]) {
    assert.equal(AttendanceReport.parseReportDate(value), '', String(value));
    assert.equal(AttendanceReport.formatReportDate(value), '', String(value));
  }
  assert.equal(AttendanceReport.formatReportDate('31-01-2026'), '', 'formatting requires canonical ISO');
});
