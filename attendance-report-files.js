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
    return { fileFromBlob, actionsFor, canShare, createHandoff, downloadFile, mount };
});
