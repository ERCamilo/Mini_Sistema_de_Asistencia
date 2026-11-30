// UMD wrapper: exposes window.AttendanceReport (browser) + module.exports (node --test).
// module:"none" gives every src/*.ts one shared global scope, so all type names here
// are Report-prefixed to avoid colliding with employee-number-rules / draft-import.
// `module` is already declared ambiently by employee-number-rules.ts in that shared
// scope, so we must NOT redeclare it here (would be a TS2451 redeclaration error).

type ReportEmployeeId = string;

interface ReportEmployee {
  id: ReportEmployeeId;
  name: string;
  number: string;
  position?: string;
  sueldo?: string;
  workContextId?: string;
  [extra: string]: unknown;
}

interface ReportDay {
  date: string;          // 'YYYY-MM-DD'
  weekday: number;       // 0=Sun .. 6=Sat
  isSunday: boolean;
  weekdayLabel: string;  // 'lun'
  dateLabel: string;     // '1/2'  (day/month)
  weekIndex: number;     // 0-based week within the range; increments after each Sunday
}

interface ReportRow {
  employee: ReportEmployee;
  hours: (number | null)[];   // per day; null = no 'present' record
  ratio: (number | null)[];   // hours / expectedHours; null when no record
  totalHours: number;
  totalRatio: number;
  daysPresent: number;
  overtimeHours: number;       // sum of max(0, hours - expected) on present days
}

interface AttendanceReportResult {
  from: string;
  to: string;
  expectedHours: number;
  days: ReportDay[];
  rows: ReportRow[];
}

interface AttendanceData {
  [date: string]: { [empId: string]: { status?: string; hours?: number } };
}

interface ReportPreviewContext { id: string; name: string }
interface ReportPreviewInput {
  users: readonly ReportEmployee[];
  attendance: AttendanceData;
  from: string;
  to: string;
  expectedHours: number;
  selectedEmployeeIds: readonly ReportEmployeeId[];
  workContext: ReportPreviewContext | null;
}
type ReportPreviewTotals = Pick<ReportRow, 'totalHours' | 'totalRatio' | 'daysPresent' | 'overtimeHours'>;
interface ReportPreviewSnapshot extends AttendanceReportResult {
  scope: { workContext: ReportPreviewContext | null; employeeIds: ReportEmployeeId[] };
  totals: ReportPreviewTotals;
}

(function exposeAttendanceReport(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.AttendanceReport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createAttendanceReportApi() {
  const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

  function parseDate(s: string): Date {
    const parts = String(s).split('-');
    // Calendar dates must not inherit a device timezone, DST gap, or 1900 year offset.
    const date = new Date(0);
    date.setUTCFullYear(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    date.setUTCHours(0, 0, 0, 0);
    return date;
  }

  function pad(n: number): string { return n < 10 ? '0' + n : String(n); }

  function toKey(d: Date): string {
    return String(d.getUTCFullYear()).padStart(4, '0') + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function listDays(from: string, to: string): ReportDay[] {
    const end = parseDate(to);
    const days: ReportDay[] = [];
    let weekIndex = 0;
    const cur = parseDate(from);
    while (cur.getTime() <= end.getTime()) {
      const wd = cur.getUTCDay();
      days.push({
        date: toKey(cur),
        weekday: wd,
        isSunday: wd === 0,
        weekdayLabel: WEEKDAYS[wd],
        dateLabel: cur.getUTCDate() + '/' + (cur.getUTCMonth() + 1),
        weekIndex: weekIndex
      });
      if (wd === 0) weekIndex += 1; // a Sunday closes its week
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return days;
  }

  function rangeDays(from: string, to: string): number {
    const ms = parseDate(to).getTime() - parseDate(from).getTime();
    return Math.floor(ms / 86400000) + 1;
  }

  function round2(n: number): number { return Math.round(n * 100) / 100; }

  function normalizeNumber(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function buildAttendanceReport(
    users: ReportEmployee[],
    attendanceData: AttendanceData,
    from: string,
    to: string,
    expectedHours: number
  ): AttendanceReportResult {
    const expected = expectedHours > 0 ? expectedHours : 8;
    const days = listDays(from, to);
    const sorted = [...users].sort((a, b) => normalizeNumber(a.number) - normalizeNumber(b.number));
    const rows: ReportRow[] = sorted.map(emp => {
      const hours: (number | null)[] = [];
      const ratio: (number | null)[] = [];
      let totalHours = 0, totalRatioRaw = 0, daysPresent = 0, overtimeHours = 0;
      days.forEach(day => {
        const dayData = attendanceData[day.date];
        const rec = dayData ? dayData[emp.id] : undefined;
        if (rec && rec.status === 'present' && typeof rec.hours === 'number') {
          const h = rec.hours;
          hours.push(h);
          ratio.push(round2(h / expected));
          totalHours += h;
          totalRatioRaw += h / expected;
          daysPresent += 1;
          if (h > expected) overtimeHours += h - expected;
        } else {
          hours.push(null);
          ratio.push(null);
        }
      });
      return {
        employee: emp,
        hours,
        ratio,
        totalHours: round2(totalHours),
        totalRatio: round2(totalRatioRaw),
        daysPresent,
        overtimeHours: round2(overtimeHours)
      };
    });
    return { from, to, expectedHours: expected, days, rows };
  }

  function isPreviewDate(value: string): boolean {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toKey(parseDate(value)) === value;
  }

  function formatReportDate(iso: unknown): string {
    return typeof iso === 'string' && isPreviewDate(iso) ? iso.split('-').reverse().join('-') : '';
  }

  function parseReportDate(value: unknown): string {
    if (typeof value !== 'string') return '';
    // Accept canonical values from existing programmatic callers, never ambiguous dates.
    const iso = /^\d{2}-\d{2}-\d{4}$/.test(value) ? value.split('-').reverse().join('-') : value;
    return isPreviewDate(iso) ? iso : '';
  }

  function buildPreviewSnapshot(input: ReportPreviewInput): ReportPreviewSnapshot {
    if (!isPreviewDate(input.from) || !isPreviewDate(input.to) || input.to < input.from) {
      throw new RangeError('The report period must contain valid, ordered ISO calendar dates.');
    }
    if (!Number.isFinite(input.expectedHours)) throw new RangeError('Expected hours must be finite.');
    if (!Array.isArray(input.selectedEmployeeIds)) throw new TypeError('An explicit employee selection is required.');
    const context = input.workContext;
    if (context !== null && (!context || typeof context.id !== 'string' || !context.id.trim()
      || typeof context.name !== 'string' || !context.name.trim())) {
      throw new TypeError('An explicit work context or null is required.');
    }
    const byId = new Map(input.users.map(employee => [employee.id, employee]));
    if (byId.size !== input.users.length) throw new Error('Duplicate employee IDs make the selected report ambiguous.');
    const selected = [...new Set(input.selectedEmployeeIds)].map(id => {
      const employee = byId.get(id);
      if (!employee || (context !== null && employee.workContextId !== context.id)) {
        throw new Error('A selected employee is unavailable in the requested context.');
      }
      // Deliberate scalar projection keeps mutable repository metadata out of the snapshot.
      return {
        id: employee.id, number: employee.number, name: employee.name,
        position: employee.position, sueldo: employee.sueldo, workContextId: employee.workContextId
      };
    });
    const report = buildAttendanceReport(selected, input.attendance, input.from, input.to, input.expectedHours);
    const totals: ReportPreviewTotals = { totalHours: 0, totalRatio: 0, daysPresent: 0, overtimeHours: 0 };
    // Aggregate the existing rounded row totals, not a second work-ratio implementation.
    for (const field of ['totalHours', 'totalRatio', 'daysPresent', 'overtimeHours'] as const) {
      totals[field] = round2(report.rows.reduce((sum, row) => sum + row[field], 0));
      if (!Number.isFinite(totals[field])) throw new RangeError('Attendance hours must produce finite report totals.');
    }
    return {
      ...report,
      scope: { workContext: context === null ? null : { id: context.id, name: context.name }, employeeIds: report.rows.map(row => row.employee.id) },
      totals
    };
  }

  return { buildAttendanceReport, listDays, rangeDays, buildPreviewSnapshot, formatReportDate, parseReportDate };
});
