"use strict";
(function exposeReportUI(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.AttendanceReportUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const format = (value) => new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(value);
    function nameFor(name, mode) {
        const parts = name.trim().split(/\s+/);
        if (mode === 'first')
            return parts[0] || '';
        if (mode === 'initials')
            return parts.map(part => Array.from(part)[0] || '').join('').toLocaleUpperCase('es');
        return name;
    }
    function cellState(value) {
        if (value === null)
            return { text: '—', kind: 'missing', meaning: 'Sin registro' };
        const kind = value === 1 ? 'complete' : value > 1 ? 'extra' : 'below';
        const meaning = kind === 'complete' ? 'Día completo' : kind === 'extra' ? 'Más de un día' : 'Menos de un día';
        return { text: format(value), kind, meaning: format(value) + ' jornadas · ' + meaning };
    }
    function eligible(data) {
        return data.contextMissing ? [] : data.users.filter(user => data.workContext === null || user.workContextId === data.workContext.id);
    }
    function createSession(model) {
        let selected = new Set(), contextKey, contextChanged = false, review = false;
        let snapshot = null, error = '', repair = false;
        function selectAll(data) {
            selected = new Set(eligible(data).map(user => user.id));
            contextChanged = false;
            review = false;
        }
        function refresh(data, params) {
            var _a;
            snapshot = null;
            error = '';
            repair = false;
            if (typeof (model === null || model === void 0 ? void 0 : model.buildPreviewSnapshot) !== 'function' || typeof (model === null || model === void 0 ? void 0 : model.rangeDays) !== 'function'
                || typeof (model === null || model === void 0 ? void 0 : model.parseReportDate) !== 'function' || typeof (model === null || model === void 0 ? void 0 : model.formatReportDate) !== 'function') {
                repair = true;
                error = 'Los archivos del reporte no son compatibles. Renueva la aplicación; tus datos se conservan.';
                return;
            }
            if (data.contextMissing) {
                error = 'La obra seleccionada ya no está disponible. Elige una obra válida.';
                return;
            }
            const key = ((_a = data.workContext) === null || _a === void 0 ? void 0 : _a.id) || '';
            if (contextKey === undefined)
                selectAll(data);
            else if (key !== contextKey) {
                selected.clear();
                contextChanged = true;
                review = true;
            }
            contextKey = key;
            const available = new Set(eligible(data).map(user => user.id));
            if ([...selected].some(id => !available.has(id)))
                review = true;
            if (review) {
                error = contextChanged ? 'Cambió la obra. Revisa y selecciona sus personas.' : 'Cambió el listado. Confirma las personas disponibles.';
                return;
            }
            if (!selected.size) {
                error = 'Selecciona al menos una persona para ver y generar el reporte.';
                return;
            }
            if (!(params.expectedHours > 0) || !Number.isFinite(params.expectedHours)) {
                error = 'Indica las horas de un día completo.';
                return;
            }
            if (model.parseReportDate(params.from) !== params.from || model.parseReportDate(params.to) !== params.to
                || !params.from || !params.to || params.from > params.to) {
                error = 'Revisa las fechas del período.';
                return;
            }
            try {
                if (model.rangeDays(params.from, params.to) > 92) {
                    error = 'Elige un período de hasta 92 días.';
                    return;
                }
                snapshot = model.buildPreviewSnapshot({ ...params, ...data, selectedEmployeeIds: [...selected] });
            }
            catch {
                snapshot = null;
                error = 'No se pudo preparar el reporte. Revisa la selección o vuelve a abrir Reportes.';
            }
        }
        return {
            refresh, getSnapshot: () => snapshot, getError: () => error, getSelected: () => [...selected],
            needsRepair: () => repair, needsReview: () => review, contextChanged: () => contextChanged,
            select(id, checked) { if (checked)
                selected.add(id);
            else
                selected.delete(id); if (contextChanged) {
                contextChanged = false;
                review = false;
            } },
            selectAll,
            clear() { selected.clear(); contextChanged = false; review = false; },
            approve(data) {
                if (contextChanged)
                    selectAll(data);
                else {
                    const available = new Set(eligible(data).map(user => user.id));
                    selected = new Set([...selected].filter(id => available.has(id)));
                    review = false;
                }
            }
        };
    }
    function sliceSnapshot(snapshot, dates, model) {
        const attendance = {};
        dates.forEach(date => {
            const index = snapshot.days.findIndex(day => day.date === date);
            attendance[date] = {};
            snapshot.rows.forEach(row => {
                const hours = row.hours[index];
                if (hours !== null)
                    attendance[date][row.employee.id] = { status: 'present', hours };
            });
        });
        return model.buildPreviewSnapshot({ users: snapshot.rows.map(row => row.employee), attendance,
            from: dates[0], to: dates[dates.length - 1], expectedHours: snapshot.expectedHours,
            selectedEmployeeIds: snapshot.scope.employeeIds, workContext: snapshot.scope.workContext });
    }
    function previewWindow(snapshot, requestedIndex, model) {
        const count = Math.ceil(snapshot.days.length / 7);
        const index = Math.max(0, Math.min(requestedIndex, count - 1));
        const dates = snapshot.days.slice(index * 7, index * 7 + 7).map(day => day.date);
        return { index, count, snapshot: sliceSnapshot(snapshot, dates, model) };
    }
    function mount(options) {
        const { root, model } = options, document = root.ownerDocument, view = document.defaultView;
        const field = (id) => root.querySelector('#' + id);
        const session = createSession(model), holder = field('report-table'), scroller = field('report-scroll');
        const preview = field('report-preview');
        let mode = 'summary', nameMode = 'full', density = '36', weekIndex = 0, entered = false, peopleKey = '';
        let readFailed = false, modalFocus = null;
        function node(tag, text = '', className = '') {
            const result = document.createElement(tag);
            result.textContent = text;
            result.className = className;
            return result;
        }
        function params() {
            var _a, _b;
            const hours = field('report-expected');
            return { from: ((_a = model === null || model === void 0 ? void 0 : model.parseReportDate) === null || _a === void 0 ? void 0 : _a.call(model, field('report-from').value)) || '', to: ((_b = model === null || model === void 0 ? void 0 : model.parseReportDate) === null || _b === void 0 ? void 0 : _b.call(model, field('report-to').value)) || '',
                expectedHours: hours.value === '' && !hours.validity.badInput ? 8 : Number(hours.value) };
        }
        function scrollState() {
            if (!preview.open || !scroller.getClientRects().length) {
                field('report-scroll-controls').hidden = true;
                return;
            }
            const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
            field('report-scroll-controls').hidden = max <= 1;
            field('report-scroll-left').disabled = scroller.scrollLeft <= 1;
            field('report-scroll-right').disabled = scroller.scrollLeft >= max - 1;
        }
        function renderPeople(data) {
            var _a, _b;
            const people = eligible(data), key = JSON.stringify(people.map(user => [user.id, user.number, user.name]));
            const list = field('report-people-list');
            if (key !== peopleKey) {
                peopleKey = key;
                const focused = (_a = document.activeElement) === null || _a === void 0 ? void 0 : _a.dataset.reportPerson;
                list.replaceChildren();
                people.forEach(user => {
                    const label = node('label', '', 'report-person'), input = node('input');
                    input.type = 'checkbox';
                    input.dataset.reportPerson = user.id;
                    input.addEventListener('change', () => { session.select(user.id, input.checked); refresh(); });
                    label.append(input, node('span', user.number + ' · ' + user.name));
                    list.append(label);
                });
                if (focused)
                    (_b = [...list.querySelectorAll('input')].find(input => input.dataset.reportPerson === focused)) === null || _b === void 0 ? void 0 : _b.focus();
            }
            const selected = new Set(session.getSelected());
            list.querySelectorAll('input').forEach(input => { input.checked = selected.has(input.dataset.reportPerson); });
            field('report-person-summary').textContent = 'Personas · ' + people.filter(user => selected.has(user.id)).length + ' de ' + people.length;
        }
        function identity(employee) {
            const cell = node('th', '', 'report-identity');
            cell.scope = 'row';
            cell.append(node('span', employee.number, 'report-employee-number'), node('span', nameFor(employee.name, nameMode), 'report-employee-name'));
            return cell;
        }
        function renderSummary(snapshot) {
            const table = node('table', '', 'report-summary-table'), head = node('thead'), tr = node('tr'), body = node('tbody'), foot = node('tfoot');
            table.append(node('caption', 'Resumen del período'));
            ['Nº · Persona', 'Jornadas', 'Horas'].forEach(label => { const th = node('th', label); th.scope = 'col'; tr.append(th); });
            head.append(tr);
            snapshot.rows.forEach(row => {
                const line = node('tr');
                line.dataset.reportRow = row.employee.id;
                line.append(identity(row.employee), node('td', format(row.totalRatio)), node('td', format(row.totalHours)));
                body.append(line);
            });
            const total = node('tr');
            total.append(node('th', 'Total del período'), node('td', format(snapshot.totals.totalRatio)), node('td', format(snapshot.totals.totalHours)));
            foot.append(total);
            table.append(head, body, foot);
            holder.append(table);
        }
        function renderWeek(snapshot) {
            const window = previewWindow(snapshot, weekIndex, model);
            weekIndex = window.index;
            const week = window.snapshot, dates = week.days.map(day => day.date), table = node('table', '', 'report-week-table');
            table.style.width = (228 + dates.length * Number(density)) + 'px';
            field('report-week-label').textContent = 'Semana ' + (weekIndex + 1) + ' de ' + window.count + ' · ' + week.days[0].dateLabel + '–' + week.days[week.days.length - 1].dateLabel;
            field('report-week-prev').disabled = weekIndex === 0;
            field('report-week-next').disabled = weekIndex === window.count - 1;
            table.append(node('caption', 'Jornadas de la semana'));
            const cols = node('colgroup');
            cols.append(node('col', '', 'report-person-col'));
            dates.forEach(() => cols.append(node('col', '', 'report-day-col')));
            cols.append(node('col', '', 'report-total-col'));
            const head = node('thead'), header = node('tr'), first = node('th', 'Nº · Persona', 'report-identity');
            first.scope = 'col';
            header.append(first);
            week.days.forEach(day => {
                const th = node('th');
                th.scope = 'col';
                th.setAttribute('aria-label', day.date);
                th.append(node('span', day.weekdayLabel), node('span', day.dateLabel));
                header.append(th);
            });
            const last = node('th', 'Total semana');
            last.scope = 'col';
            header.append(last);
            head.append(header);
            const body = node('tbody');
            week.rows.forEach(row => {
                const line = node('tr');
                line.dataset.reportRow = row.employee.id;
                line.append(identity(row.employee));
                row.ratio.forEach(value => {
                    const state = cellState(value), td = node('td', state.text, 'report-value is-' + state.kind);
                    td.setAttribute('aria-label', state.meaning);
                    if (value !== null)
                        td.dataset.value = String(value);
                    line.append(td);
                });
                line.append(node('td', format(row.totalRatio), 'report-week-total'));
                body.append(line);
            });
            const foot = node('tfoot'), total = node('tr');
            total.append(node('th', 'Total diario', 'report-identity'));
            dates.forEach(date => total.append(node('td', format(sliceSnapshot(snapshot, [date], model).totals.totalRatio))));
            total.append(node('td', format(week.totals.totalRatio)));
            foot.append(total);
            table.append(cols, head, body, foot);
            holder.append(table);
        }
        function render() {
            var _a;
            const snapshot = readFailed ? null : session.getSnapshot();
            const exportsAvailable = options.exportsAvailable !== false;
            field('report-repair').hidden = exportsAvailable && (readFailed || !session.needsRepair());
            for (const id of ['report-from', 'report-to'])
                field(id).disabled = session.needsRepair();
            field('report-msg').textContent = !exportsAvailable ? 'No se pudo cargar la exportación. Renueva la aplicación.'
                : readFailed ? 'No se pudo leer el reporte. Reintenta desde Reportes.' : session.getError();
            for (const id of ['btn-report-pdf', 'btn-report-excel', 'btn-report-csv']) {
                field(id).disabled = !snapshot || !exportsAvailable;
            }
            const review = field('report-review');
            review.hidden = readFailed || !session.needsReview();
            field('report-select-all').disabled = readFailed;
            field('report-select-none').disabled = readFailed;
            if (readFailed) {
                peopleKey = '';
                field('report-people-list').replaceChildren();
                field('report-person-summary').textContent = 'Personas no disponibles';
            }
            review.textContent = session.contextChanged() ? 'Usar todas las personas de esta obra' : 'Confirmar selección disponible';
            holder.replaceChildren();
            field('report-week-nav').hidden = mode !== 'week' || !snapshot;
            field('report-density-field').hidden = mode !== 'week';
            root.querySelectorAll('[data-report-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reportMode === mode)));
            scroller.style.setProperty('--report-day-width', density + 'px');
            if (snapshot) {
                field('report-scope').textContent = (((_a = snapshot.scope.workContext) === null || _a === void 0 ? void 0 : _a.name) || 'Todos los contextos') + ' · ' + snapshot.rows.length + ' personas · ' + snapshot.from + ' — ' + snapshot.to;
                field('report-period-total').textContent = 'Total del período: ' + format(snapshot.totals.totalRatio) + ' jornadas · ' + format(snapshot.totals.totalHours) + ' h';
                if (mode === 'summary')
                    renderSummary(snapshot);
                else
                    renderWeek(snapshot);
            }
            else {
                field('report-scope').textContent = 'Revisa el alcance del reporte';
                field('report-period-total').textContent = '';
            }
            view.requestAnimationFrame(scrollState);
        }
        function refresh() {
            if (!entered)
                return;
            try {
                const data = options.getData();
                readFailed = false;
                session.refresh(data, params());
                renderPeople(data);
                render();
            }
            catch {
                readFailed = true;
                render();
            }
        }
        function changeSelection(action) {
            try {
                action(options.getData());
                refresh();
            }
            catch {
                readFailed = true;
                render();
            }
        }
        preview.addEventListener('toggle', () => view.requestAnimationFrame(scrollState));
        root.querySelectorAll('[data-report-mode]').forEach(button => button.addEventListener('click', () => { mode = button.dataset.reportMode; render(); }));
        ['report-from', 'report-to', 'report-expected'].forEach(id => field(id).addEventListener('change', () => { weekIndex = 0; refresh(); }));
        field('report-expected').addEventListener('input', refresh);
        field('report-name-mode').addEventListener('change', event => { nameMode = event.target.value; render(); });
        field('report-density').addEventListener('change', event => { density = event.target.value; render(); });
        field('report-select-all').addEventListener('click', () => changeSelection(session.selectAll));
        field('report-select-none').addEventListener('click', () => { session.clear(); refresh(); });
        field('report-review').addEventListener('click', () => changeSelection(session.approve));
        field('report-week-prev').addEventListener('click', () => { weekIndex--; render(); });
        field('report-week-next').addEventListener('click', () => { weekIndex++; render(); });
        for (const [id, direction] of [['report-scroll-left', -1], ['report-scroll-right', 1]]) {
            field(id).addEventListener('click', () => { scroller.scrollBy({ left: direction * scroller.clientWidth * 0.7, behavior: view.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
        }
        scroller.addEventListener('scroll', scrollState);
        view.addEventListener('resize', scrollState);
        if (typeof ResizeObserver !== 'undefined')
            new ResizeObserver(scrollState).observe(scroller);
        return {
            refresh,
            enter(defaults) {
                var _a, _b;
                if (!entered) {
                    field('report-from').value = ((_a = model === null || model === void 0 ? void 0 : model.formatReportDate) === null || _a === void 0 ? void 0 : _a.call(model, defaults.from)) || '';
                    field('report-to').value = ((_b = model === null || model === void 0 ? void 0 : model.formatReportDate) === null || _b === void 0 ? void 0 : _b.call(model, defaults.to)) || '';
                    field('report-expected').value = String(defaults.expectedHours);
                }
                preview.open = false;
                entered = true;
                refresh();
            },
            getSnapshot: () => readFailed ? null : session.getSnapshot(),
            rememberFocus(element) { if (element && root.contains(element))
                modalFocus = element; },
            restoreFocus() { if ((modalFocus === null || modalFocus === void 0 ? void 0 : modalFocus.isConnected) && modalFocus.getClientRects().length)
                modalFocus.focus({ preventScroll: true }); }
        };
    }
    return { nameFor, cellState, createSession, sliceSnapshot, previewWindow, mount };
});
