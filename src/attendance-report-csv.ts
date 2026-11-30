// Pure UMD serializer; the canonical report snapshot owns scope, order and totals.
(function exposeAttendanceReportCsv(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.AttendanceReportCsv = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createAttendanceReportCsvApi() {
  function quote(value: string): string {
    return '"' + value.replace(/"/g, '""') + '"';
  }

  function textCell(value: unknown): string {
    if (value === null || value === undefined) return '';
    const text = String(value);
    const visibleStart = text.replace(/^[\s\p{Cc}\p{Cf}]+/u, '');
    const leadingControl = /^[\s\p{Cc}\p{Cf}]*[\p{Cc}\p{Cf}]/u.test(text);
    // Quoting alone does not stop spreadsheet formulas. Prefix suspicious text
    // only; numeric cells (including negative hours) must remain numeric.
    // This is not a universal Excel save/reopen guarantee: see OWASP CSV Injection.
    const unsafe = leadingControl || /^[=+\-@＝＋－＠]/u.test(visibleStart);
    return quote(unsafe ? "'" + text : text);
  }

  function numericCell(value: number | null | undefined): string {
    if (value === null || value === undefined) return '';
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError('CSV numeric cells must contain a finite number or be empty.');
    }
    return String(value);
  }

  function buildCsv(snapshot: ReportPreviewSnapshot): string {
    const header = ['Número', 'Nombre', 'Posición'];
    for (const day of snapshot.days) {
      const date = day.date.slice(8, 10) + '-' + day.date.slice(5, 7) + '-' + day.date.slice(0, 4);
      header.push(date + ' Horas', date + ' Jornadas');
    }
    header.push('Días presentes', 'Horas totales', 'Horas extra', 'Jornadas totales');
    const records = [header.join(',')];
    for (const row of snapshot.rows) {
      const cells = [textCell(row.employee.number), textCell(row.employee.name), textCell(row.employee.position)];
      snapshot.days.forEach((_day, index) => {
        cells.push(numericCell(row.hours?.[index]), numericCell(row.ratio?.[index]));
      });
      cells.push(numericCell(row.daysPresent), numericCell(row.totalHours),
        numericCell(row.overtimeHours), numericCell(row.totalRatio));
      records.push(cells.join(','));
    }
    // RFC4180 record separators plus UTF-8 BOM for common spreadsheet importers.
    return '\uFEFF' + records.join('\r\n') + '\r\n';
  }

  return { buildCsv };
});
