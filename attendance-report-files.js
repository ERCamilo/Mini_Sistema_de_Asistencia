"use strict";
(function exposeReportFiles(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.AttendanceReportFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function fileFromBlob(blob, report, format) {
        const type = format === 'csv' ? 'text/csv' : format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        return new File([blob], 'asistencia_' + report.from + '_a_' + report.to + '.' + format, { type });
    }
    function canShare(file, host) {
        var _a;
        try {
            return !!file && !!host.share && !!((_a = host.canShare) === null || _a === void 0 ? void 0 : _a.call(host, { files: [file] }));
        }
        catch {
            return false;
        }
    }
    function actionsFor(format) {
        return format === 'xlsx' ? ['download'] : ['download', 'share', 'whatsapp'];
    }
    function failureReason(error) {
        const name = error instanceof Error || error instanceof DOMException ? error.name : '';
        switch (name) {
            case 'NotAllowedError':
            case 'SecurityError': return 'not-allowed';
            case 'InvalidStateError': return 'busy';
            case 'TypeError': return 'invalid-data';
            case 'DataError': return 'transmit';
            default: return 'unknown';
        }
    }
    function createHandoff(generateFile, changed = () => { }) {
        let revision = 0;
        let state = { status: 'closed', file: null, snapshot: null, format: 'pdf', intent: 'share', failure: null };
        function update(status) { state = { ...state, status }; changed(); }
        return {
            getState: () => state,
            close() { revision++; state = { status: 'closed', file: null, snapshot: null, format: 'pdf', intent: 'share', failure: null }; changed(); },
            async prepare(source, format) {
                const captured = ++revision;
                state = { status: 'preparing', snapshot: null, format, intent: 'share', file: null, failure: null };
                changed();
                try {
                    // Detach the complete canonical period once, before any builder await.
                    const snapshot = structuredClone(source);
                    state = { ...state, snapshot };
                    changed();
                    const file = await generateFile(snapshot, format);
                    if (captured !== revision)
                        return;
                    state = { ...state, file };
                    update('ready');
                }
                catch {
                    if (captured === revision)
                        update('error');
                }
            },
            async share(host, intent = 'share') {
                const file = state.file, captured = revision;
                // Excel is download-only by product policy, irrespective of host support.
                if (!file || state.status === 'sharing' || state.format === 'xlsx' || (intent !== 'share' && intent !== 'whatsapp'))
                    return;
                state = { ...state, intent, failure: null };
                if (!canShare(file, host)) {
                    update('unsupported');
                    return;
                }
                // No loader or await here: navigator.share consumes this fresh user gesture.
                try {
                    const sharing = host.share({ files: [file], title: file.name });
                    update('sharing');
                    await sharing;
                    if (captured === revision)
                        update('shared');
                }
                catch (error) {
                    if (captured !== revision)
                        return;
                    if ((error instanceof Error || error instanceof DOMException) && error.name === 'AbortError')
                        update('cancelled');
                    else {
                        state = { ...state, failure: failureReason(error) };
                        update('failed');
                    }
                }
            }
        };
    }
    function downloadFile(file, document) {
        const view = document.defaultView, url = view.URL.createObjectURL(file), link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        document.body.append(link);
        link.click();
        link.remove();
        view.setTimeout(() => view.URL.revokeObjectURL(url), 2000);
    }
    function mount(options) {
        const document = options.document, host = document.defaultView.navigator;
        const field = (id) => document.getElementById(id);
        const share = field('report-file-share'), whatsapp = field('report-file-whatsapp');
        const download = field('report-file-download');
        const failures = {
            'not-allowed': 'El navegador no permitió compartir: puede deberse a permisos, políticas, el gesto o la seguridad.',
            busy: 'El navegador indica que hay otra operación de compartir en curso.',
            'invalid-data': 'El navegador no aceptó los datos del archivo para compartir.',
            transmit: 'No se pudo abrir el destino o transmitir el archivo.',
            unknown: 'No se pudo compartir el archivo por una causa no identificada.'
        };
        function render() {
            var _a, _b;
            const state = handoff.getState(), shareable = actionsFor(state.format).includes('share');
            const supported = shareable && canShare(state.file, host), busy = state.status === 'sharing';
            const guidance = state.intent === 'whatsapp' ? 'Elige WhatsApp, selecciona el contacto y confirma el envío.' : 'Elige una aplicación y confirma el envío.';
            const messages = {
                closed: '', preparing: 'Preparando archivo…',
                ready: !shareable ? 'Archivo listo para descargar. Puedes adjuntarlo manualmente en la aplicación elegida.' : supported ? 'Archivo listo. Compartir abre el selector del dispositivo. Para WhatsApp, elige la aplicación, selecciona el contacto y confirma el envío.' : 'Este navegador no permite compartir archivos. Descarga el archivo y adjúntalo manualmente.',
                sharing: guidance,
                shared: state.intent === 'whatsapp' ? 'Selector cerrado. Revisa el envío en WhatsApp si elegiste esa aplicación y confirma allí.' : 'Selector cerrado. Revisa el envío en la aplicación elegida.',
                cancelled: 'Cancelado. No se descargó ningún archivo. Puedes descargarlo y adjuntarlo manualmente.',
                unsupported: 'Este navegador no permite compartir archivos. Descarga el archivo y adjúntalo manualmente.',
                failed: failures[state.failure || 'unknown'] + ' Puedes reintentar o descargar el archivo y adjuntarlo manualmente.',
                error: 'No se pudo preparar el archivo. Cierra y reintenta desde Reportes.'
            };
            field('report-file-title').textContent = state.format === 'xlsx' ? 'Excel' : state.format.toUpperCase();
            share.hidden = whatsapp.hidden = !shareable;
            share.disabled = whatsapp.disabled = !state.file || busy || !supported;
            download.disabled = !state.file || busy;
            field('report-file-message').textContent = messages[state.status];
            const report = state.snapshot;
            field('report-file-scope').textContent = report ? (((_a = report.scope.workContext) === null || _a === void 0 ? void 0 : _a.name) || 'Todos los contextos') + ' · ' + report.rows.length + ' personas · ' + report.from + ' — ' + report.to : '';
            field('report-file-name').textContent = ((_b = state.file) === null || _b === void 0 ? void 0 : _b.name) || '';
        }
        const handoff = createHandoff(options.generateFile, render);
        for (const [id, format] of [['btn-report-pdf', 'pdf'], ['btn-report-excel', 'xlsx'], ['btn-report-csv', 'csv']]) {
            const button = field(id);
            button.addEventListener('click', () => {
                const snapshot = options.getSnapshot();
                if (!snapshot)
                    return;
                button.focus({ preventScroll: true });
                options.open();
                void handoff.prepare(snapshot, format);
            });
        }
        share.addEventListener('click', () => { void handoff.share(host, 'share'); });
        whatsapp.addEventListener('click', () => { void handoff.share(host, 'whatsapp'); });
        download.addEventListener('click', () => {
            const state = handoff.getState(), file = state.file;
            if (!file || state.status === 'sharing')
                return;
            try {
                downloadFile(file, document);
                field('report-file-message').textContent = 'Archivo descargado. Puedes adjuntarlo manualmente en la aplicación elegida y confirmar el envío.';
            }
            catch {
                field('report-file-message').textContent = 'No se pudo descargar el archivo. Reintenta sin cerrar este panel.';
            }
        });
        field('report-file-close').addEventListener('click', options.close);
        return { close: handoff.close };
    }
    function reportSummarySheet(XLSX, report) {
        const aoa = [['Número', 'Nombre', 'Posición', 'Días pres.', 'Horas totales', 'Horas extra', 'Ratio total']];
        report.rows.forEach(r => aoa.push([
            r.employee.number, r.employee.name, r.employee.position || '',
            r.daysPresent, r.totalHours, r.overtimeHours, r.totalRatio
        ]));
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = [{ wch: 8 }, { wch: 18 }, { wch: 14 }, { wch: 10 }, { wch: 13 }, { wch: 11 }, { wch: 11 }];
        const range = XLSX.utils.decode_range(String(ws['!ref']));
        for (let C = 0; C <= range.e.c; C++) {
            const addr = XLSX.utils.encode_cell({ r: 0, c: C });
            if (ws[addr])
                ws[addr].s = { font: { bold: true } };
        }
        return ws;
    }
    function reportDetailSheet(XLSX, days, rows, valueKey) {
        const aoa = [];
        aoa.push(['', ...days.map(d => d.weekdayLabel), '']);
        aoa.push(['Empleado', ...days.map(d => d.dateLabel), 'Total']);
        rows.forEach(r => {
            const vals = r[valueKey].map(v => (v == null ? '' : v));
            const total = valueKey === 'hours' ? r.totalHours : r.totalRatio;
            aoa.push([r.employee.name, ...vals, total]);
        });
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws['!cols'] = [{ wch: 18 }, ...days.map(() => ({ wch: 5 })), { wch: 8 }];
        const range = XLSX.utils.decode_range(String(ws['!ref']));
        for (let R = 0; R <= range.e.r; R++) {
            for (let C = 0; C <= range.e.c; C++) {
                const addr = XLSX.utils.encode_cell({ r: R, c: C });
                const cell = ws[addr];
                if (!cell)
                    continue;
                const dayIdx = C - 1;
                const isSun = dayIdx >= 0 && dayIdx < days.length && days[dayIdx].isSunday;
                const st = {};
                if (R < 2) {
                    st.font = { bold: true };
                    st.alignment = { horizontal: 'center' };
                }
                if (isSun)
                    st.fill = { fgColor: { rgb: 'FFD9C9' } };
                if (st.font || st.fill)
                    cell.s = st;
            }
        }
        return ws;
    }
    function buildExcelFile(report, XLSX) {
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, reportSummarySheet(XLSX, report), 'Resumen');
        XLSX.utils.book_append_sheet(wb, reportDetailSheet(XLSX, report.days, report.rows, 'hours'), 'Detalle Horas');
        XLSX.utils.book_append_sheet(wb, reportDetailSheet(XLSX, report.days, report.rows, 'ratio'), 'Detalle Ratio');
        const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        return fileFromBlob(blob, report, 'xlsx');
    }
    function stripAccents(s) {
        return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
    }
    function buildPdfFile(report, JsPDF) {
        const doc = new JsPDF({ orientation: 'landscape', format: 'a4' });
        const sunFill = [255, 217, 201];
        doc.setFontSize(14);
        doc.text('Reporte de asistencia', 14, 14);
        doc.setFontSize(10);
        doc.text(report.from + '  a  ' + report.to + '   (dia completo = ' + report.expectedHours + 'h)', 14, 20);
        doc.autoTable({
            startY: 25,
            head: [['Numero', 'Nombre', 'Posicion', 'Dias', 'Horas', 'Extra', 'Ratio']],
            body: report.rows.map(r => [
                r.employee.number, stripAccents(r.employee.name), stripAccents(r.employee.position || ''),
                r.daysPresent, r.totalHours, r.overtimeHours, r.totalRatio
            ]),
            styles: { fontSize: 9 },
            headStyles: { fillColor: [60, 60, 60] }
        });
        // Paginate hour details by month (at most 31 day columns per page).
        const months = {};
        report.days.forEach((d, i) => { const k = d.date.slice(0, 7); (months[k] = months[k] || []).push(i); });
        Object.keys(months).forEach(monthKey => {
            const idxs = months[monthKey];
            const sundayCols = new Set();
            idxs.forEach((i, pos) => { if (report.days[i].isSunday)
                sundayCols.add(pos + 1); });
            doc.addPage();
            doc.setFontSize(12);
            doc.text('Detalle de horas - ' + monthKey, 14, 14);
            const head = [
                ['Empleado', ...idxs.map(i => stripAccents(report.days[i].weekdayLabel)), 'Total'],
                ['', ...idxs.map(i => report.days[i].dateLabel), '']
            ];
            const body = report.rows.map(r => {
                const vals = idxs.map(i => (r.hours[i] == null ? '' : r.hours[i]));
                const tot = idxs.reduce((s, i) => s + (r.hours[i] || 0), 0);
                return [stripAccents(r.employee.name), ...vals, Math.round(tot * 100) / 100];
            });
            doc.autoTable({
                startY: 19,
                head: head,
                body: body,
                styles: { fontSize: 7, cellPadding: 1, halign: 'center' },
                columnStyles: { 0: { halign: 'left', cellWidth: 26 } },
                headStyles: { fillColor: [60, 60, 60], fontSize: 7 },
                didParseCell: (data) => {
                    if (sundayCols.has(data.column.index)) {
                        data.cell.styles.fillColor = sunFill;
                        if (data.section === 'head')
                            data.cell.styles.textColor = [0, 0, 0];
                    }
                }
            });
        });
        const blob = doc.output('blob');
        return fileFromBlob(blob, report, 'pdf');
    }
    return { fileFromBlob, actionsFor, canShare, createHandoff, downloadFile, mount, buildExcelFile, buildPdfFile };
});
