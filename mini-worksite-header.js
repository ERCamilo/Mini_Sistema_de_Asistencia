"use strict";
(function exposeMiniWorksiteHeader(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.MiniWorksiteHeader = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createMiniWorksiteHeaderModule() {
    const DEFAULT_WORK_NAME = 'Mi obra';
    const LOCAL_ONLY_WORK_NAME = 'Mini';
    function cleanText(value) {
        return typeof value === 'string' ? value.trim() : '';
    }
    function firstInitial(value) {
        const match = value.match(/[\p{L}\p{N}]/u);
        return match ? match[0].toLocaleUpperCase() : 'G';
    }
    function accountFrom(input) {
        const email = cleanText(input.email);
        const name = cleanText(input.accountName) || email;
        if (!email)
            return { kind: 'icon', initial: '', label: 'Mi cuenta' };
        return { kind: 'initial', initial: firstInitial(name), label: 'Cuenta · ' + email };
    }
    function selectedProject(input) {
        if (input.selectedProjectId) {
            const exact = input.projects.find(project => project.id === input.selectedProjectId);
            if (exact)
                return exact;
        }
        return input.projects[0] || null;
    }
    function describeWorksiteHeader(input) {
        const email = cleanText(input.email);
        const projects = Array.isArray(input.projects) ? input.projects.filter(project => project && project.id) : [];
        const signedIn = Boolean(email) || projects.length > 0;
        const project = selectedProject({ projects, selectedProjectId: cleanText(input.selectedProjectId) });
        const workName = project ? (cleanText(project.name) || project.id) : (signedIn ? DEFAULT_WORK_NAME : LOCAL_ONLY_WORK_NAME);
        const notices = Array.isArray(input.notices) ? input.notices : [];
        const noticeCount = notices.length;
        const hasWork = signedIn && projects.length > 0;
        const chips = [];
        let state;
        let tone;
        let stateLabel;
        if (!input.online) {
            state = 'offline';
            tone = 'warn';
            stateLabel = 'Sin conexión';
        }
        else if (!signedIn) {
            state = 'unlinked';
            tone = 'info';
            stateLabel = 'En este teléfono';
            chips.push({ action: 'connect', label: 'Conectar con mi obra', tone: 'info' });
        }
        else if (!hasWork) {
            state = 'no-work';
            tone = 'warn';
            stateLabel = 'Sin obra asignada';
            chips.push({ action: 'connect', label: 'Unirme a una obra', tone: 'info' });
        }
        else if (noticeCount > 0) {
            state = 'pending';
            tone = 'warn';
            stateLabel = noticeCount === 1 ? '1 por revisar' : noticeCount + ' por revisar';
            chips.push({ action: 'review', label: 'Revisar cambios', tone: 'warn' });
            chips.push({ action: 'send', label: 'Enviar asistencia', tone: 'info' });
            chips.push({ action: 'roster', label: 'Actualizar equipo', tone: 'info' });
        }
        else {
            state = 'ready';
            tone = 'ok';
            stateLabel = 'En línea';
            chips.push({ action: 'send', label: 'Enviar asistencia', tone: 'info' });
            chips.push({ action: 'roster', label: 'Actualizar equipo', tone: 'info' });
        }
        return {
            state,
            tone,
            signedIn,
            workName,
            stateLabel,
            statusText: workName + ' · ' + stateLabel,
            showProjectPicker: projects.length > 1,
            projects,
            selectedProjectId: project ? project.id : '',
            chips,
            notices,
            noticeCount,
            noticesLabel: noticeCount === 0
                ? 'Avisos: todo al día'
                : 'Avisos: ' + noticeCount + (noticeCount === 1 ? ' pendiente' : ' pendientes'),
            account: accountFrom({ email, accountName: cleanText(input.accountName) })
        };
    }
    function readProjects(select) {
        if (!select)
            return [];
        const projects = [];
        for (let index = 0; index < select.options.length; index += 1) {
            const option = select.options[index];
            const id = cleanText(option.value);
            if (!id)
                continue;
            projects.push({ id, name: cleanText(option.textContent) || id });
        }
        return projects;
    }
    function parseEvents(raw) {
        if (!raw)
            return [];
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed))
                return [];
            return parsed.filter((item) => Boolean(item) && typeof item === 'object' && typeof item.title === 'string');
        }
        catch (_error) {
            return [];
        }
    }
    function noticeKindForEvent(event) {
        return event.kind === 'roster' ? 'roster' : event.kind === 'connection' ? 'connection' : 'attendance';
    }
    function readNotices(d, win) {
        var _a, _b;
        const records = [];
        let staged = [];
        try {
            const value = (_b = (_a = win === null || win === void 0 ? void 0 : win.MiniP2PActivityUi) === null || _a === void 0 ? void 0 : _a.stagedList) === null || _b === void 0 ? void 0 : _b.call(_a);
            if (Array.isArray(value))
                staged = value;
        }
        catch (_error) {
            staged = [];
        }
        for (const row of staged) {
            const peerId = cleanText(row.peerId);
            if (!peerId || records.some(record => record.peerId === peerId))
                continue;
            const peerName = cleanText(row.peerName) || 'tu supervisor';
            const rawCount = typeof row.employeeCount === 'number' && Number.isFinite(row.employeeCount) ? Math.max(0, Math.round(row.employeeCount)) : 0;
            records.push({
                peerId,
                notice: {
                    id: 'roster:' + peerId,
                    kind: 'roster',
                    title: 'Personal de ' + peerName + ' listo para revisar',
                    description: rawCount === 1 ? '1 empleado. Aún no se aplicó nada.' : rawCount + ' empleados. Aún no se aplicó nada.'
                }
            });
        }
        const updates = d.getElementById('cloud-field-updates');
        for (const event of parseEvents(updates === null || updates === void 0 ? void 0 : updates.dataset.events)) {
            records.push({
                event,
                notice: {
                    id: 'event:' + records.length + ':' + event.kind,
                    kind: noticeKindForEvent(event),
                    title: cleanText(event.title) || 'Cambios por revisar',
                    description: cleanText(event.description) || 'Toca Revisar para ver los cambios.'
                }
            });
        }
        const localPending = Number((updates === null || updates === void 0 ? void 0 : updates.dataset.localPending) || 0);
        if (Number.isFinite(localPending) && localPending > 0) {
            records.push({
                notice: {
                    id: 'local',
                    kind: 'local',
                    title: 'Asistencia recibida',
                    description: localPending === 1 ? '1 envío guardado aquí para revisar.' : localPending + ' envíos guardados aquí para revisar.'
                }
            });
        }
        return records;
    }
    function collectRecords(d, win, onlineOverride) {
        const status = d.getElementById('firebase-link-status');
        const projectSelect = d.getElementById('supabase-mini-project');
        const records = readNotices(d, win);
        const online = typeof onlineOverride === 'boolean'
            ? onlineOverride
            : ((win === null || win === void 0 ? void 0 : win.navigator) ? win.navigator.onLine !== false : true);
        return {
            records,
            input: {
                online,
                email: cleanText(status === null || status === void 0 ? void 0 : status.dataset.accountEmail),
                accountName: cleanText(status === null || status === void 0 ? void 0 : status.dataset.accountName),
                projects: readProjects(projectSelect),
                selectedProjectId: cleanText(projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value),
                notices: records.map(record => record.notice)
            }
        };
    }
    function collectWorksiteHeaderInput(d, win, onlineOverride) {
        return collectRecords(d, win, onlineOverride).input;
    }
    function focusControl(d, win, id, prepare) {
        const node = d.getElementById(id);
        if (!(node instanceof HTMLElement))
            return;
        try {
            prepare === null || prepare === void 0 ? void 0 : prepare(node);
            if (typeof node.scrollIntoView === 'function')
                node.scrollIntoView({ block: 'center' });
            if (typeof node.focus === 'function')
                node.focus({ preventScroll: true });
        }
        catch (_error) {
            // Keep the connections screen usable even when focus cannot move.
        }
        const setTimer = (win === null || win === void 0 ? void 0 : win.setTimeout) ? win.setTimeout.bind(win) : null;
        if (!setTimer)
            return;
        setTimer(() => {
            try {
                if (d.activeElement === node || !node.isConnected)
                    return;
                if (typeof node.focus === 'function')
                    node.focus({ preventScroll: true });
            }
            catch (_error) {
                // Ignore late focus failures after the modal re-renders.
            }
        }, 80);
    }
    function mount(options) {
        var _a, _b, _c, _d, _e;
        const d = options.document;
        const win = options.window || d.defaultView;
        const rootNode = d.getElementById('mini-guidance');
        if (!rootNode)
            return null;
        const root = rootNode;
        const workEl = d.getElementById('mini-guidance-work');
        const stateEl = d.getElementById('mini-guidance-state');
        const picker = d.getElementById('mini-guidance-project');
        const chipsEl = d.getElementById('mini-guidance-chips');
        const noticesButton = d.getElementById('btn-worksite-notices');
        const noticesCount = d.getElementById('worksite-notices-count');
        const noticesDialog = d.getElementById('worksite-notices-dialog');
        const noticesList = d.getElementById('worksite-notices-list');
        const noticesClose = d.getElementById('worksite-notices-close');
        const accountButton = d.getElementById('btn-worksite-account');
        const accountInitial = d.getElementById('btn-worksite-account-initial');
        let disposed = false;
        let scheduled = false;
        let projectSignature = '';
        let chipsSignature = '';
        let noticesSignature = '';
        let noticeRecords = [];
        function renderNotices(records) {
            if (!noticesList)
                return;
            const signature = JSON.stringify(records.map(record => [record.notice.id, record.notice.title, record.notice.description]));
            if (signature === noticesSignature)
                return;
            noticesSignature = signature;
            noticesList.replaceChildren();
            if (!records.length) {
                const item = d.createElement('li');
                item.className = 'worksite-notice worksite-notice-empty';
                item.textContent = 'Todo al día. No hay cambios ni envíos pendientes.';
                noticesList.append(item);
                return;
            }
            for (const record of records) {
                const item = d.createElement('li');
                item.className = 'worksite-notice';
                item.dataset.noticeKind = record.notice.kind;
                const copy = d.createElement('div');
                copy.className = 'worksite-notice-copy';
                const title = d.createElement('strong');
                title.textContent = record.notice.title;
                const description = d.createElement('p');
                description.textContent = record.notice.description;
                copy.append(title, description);
                const review = d.createElement('button');
                review.type = 'button';
                review.className = 'btn-secondary worksite-notice-review';
                review.textContent = 'Revisar';
                review.addEventListener('click', () => { void reviewRecord(record); });
                item.append(copy, review);
                noticesList.append(item);
            }
        }
        function renderPicker(description) {
            if (!picker)
                return;
            const signature = description.projects.map(project => project.id + '|' + project.name).join('\n');
            if (signature !== projectSignature) {
                projectSignature = signature;
                picker.replaceChildren();
                for (const project of description.projects) {
                    const option = d.createElement('option');
                    option.value = project.id;
                    option.textContent = project.name;
                    picker.append(option);
                }
            }
            picker.hidden = !description.showProjectPicker;
            picker.setAttribute('aria-hidden', description.showProjectPicker ? 'false' : 'true');
            if (description.showProjectPicker)
                picker.removeAttribute('inert');
            else
                picker.setAttribute('inert', '');
            if (description.showProjectPicker && picker.value !== description.selectedProjectId) {
                picker.value = description.selectedProjectId;
            }
        }
        function renderChips(description) {
            if (!chipsEl)
                return;
            const signature = description.chips.map(chip => chip.action + '|' + chip.label + '|' + chip.tone).join('\n');
            if (signature === chipsSignature)
                return;
            chipsSignature = signature;
            chipsEl.replaceChildren();
            for (const chip of description.chips) {
                const node = d.createElement('button');
                node.type = 'button';
                node.className = 'mini-guidance-chip is-' + chip.tone;
                node.dataset.guidanceAction = chip.action;
                node.textContent = chip.label;
                node.addEventListener('click', () => { void runAction(chip.action); });
                chipsEl.append(node);
            }
        }
        function render() {
            if (disposed)
                return;
            scheduled = false;
            const { input, records } = collectRecords(d, win);
            noticeRecords = records;
            const description = describeWorksiteHeader(input);
            root.dataset.worksiteState = description.state;
            root.dataset.tone = description.tone;
            if (workEl)
                workEl.textContent = description.workName;
            if (stateEl)
                stateEl.textContent = description.stateLabel;
            renderPicker(description);
            renderChips(description);
            renderNotices(records);
            if (noticesButton) {
                noticesButton.setAttribute('aria-label', description.noticesLabel);
                noticesButton.title = description.noticesLabel;
                noticesButton.dataset.count = String(description.noticeCount);
            }
            if (noticesCount) {
                noticesCount.hidden = description.noticeCount === 0;
                noticesCount.textContent = description.noticeCount > 99 ? '99+' : String(description.noticeCount);
                noticesCount.setAttribute('aria-hidden', 'true');
            }
            if (accountButton) {
                accountButton.setAttribute('aria-label', description.account.label);
                accountButton.title = description.account.label;
                accountButton.dataset.accountKind = description.account.kind;
            }
            if (accountInitial) {
                accountInitial.textContent = description.account.kind === 'initial' ? description.account.initial : '';
            }
        }
        function scheduleRender() {
            if (disposed || scheduled)
                return;
            scheduled = true;
            if (typeof queueMicrotask === 'function')
                queueMicrotask(render);
            else
                render();
        }
        async function openConnections(method) {
            var _a;
            try {
                await ((_a = win === null || win === void 0 ? void 0 : win.openP2PTransferModal) === null || _a === void 0 ? void 0 : _a.call(win, method));
            }
            catch (error) {
                console.warn('Mini: no se pudo abrir Conexiones.', error);
            }
        }
        async function runAction(action) {
            if (disposed)
                return;
            if (action === 'review') {
                const first = noticeRecords[0];
                if (!first) {
                    if (noticesDialog && typeof noticesDialog.showModal === 'function')
                        noticesDialog.showModal();
                    return;
                }
                await reviewRecord(first);
                return;
            }
            await openConnections('internet');
            if (action === 'connect') {
                const details = d.getElementById('supabase-mini-invite-details');
                if (details)
                    details.open = true;
                const login = d.getElementById('supabase-mini-login');
                const target = login && !login.hidden ? 'supabase-mini-login' : 'supabase-mini-invite-input';
                focusControl(d, win, target);
                return;
            }
            if (action === 'send') {
                focusControl(d, win, 'supabase-mini-date');
                return;
            }
            if (action === 'roster') {
                focusControl(d, win, 'supabase-mini-roster');
            }
        }
        async function reviewRecord(record) {
            var _a, _b;
            try {
                if (typeof (noticesDialog === null || noticesDialog === void 0 ? void 0 : noticesDialog.close) === 'function' && noticesDialog.open)
                    noticesDialog.close();
            }
            catch (_error) {
                // Ignore dialog close errors on old browsers.
            }
            try {
                if (record.peerId) {
                    await openConnections('internet');
                    await ((_b = (_a = win === null || win === void 0 ? void 0 : win.MiniP2PActivityUi) === null || _a === void 0 ? void 0 : _a.reviewStaged) === null || _b === void 0 ? void 0 : _b.call(_a, record.peerId));
                    return;
                }
                if (record.event) {
                    d.dispatchEvent(new CustomEvent('connection-open-notice', { detail: { app: 'mini', event: record.event } }));
                    return;
                }
                if (record.notice.kind === 'local') {
                    d.dispatchEvent(new CustomEvent('connection-open-local-inbox'));
                    return;
                }
                await openConnections('internet');
            }
            catch (error) {
                console.warn('Mini: no se pudo abrir el pendiente.', error);
            }
        }
        function onProjectChange() {
            scheduleRender();
        }
        function onProjectPicked() {
            if (!picker || picker.hidden)
                return;
            const projectSelect = d.getElementById('supabase-mini-project');
            if (!projectSelect)
                return;
            projectSelect.value = picker.value;
            try {
                projectSelect.dispatchEvent(new Event('change', { bubbles: true }));
            }
            catch (_error) {
                scheduleRender();
            }
        }
        function onOnline() { scheduleRender(); }
        function onOffline() { scheduleRender(); }
        function onConnectionChange() { scheduleRender(); }
        function openDialog() {
            if (!noticesDialog)
                return;
            if (typeof noticesDialog.showModal === 'function') {
                if (!noticesDialog.open)
                    noticesDialog.showModal();
            }
            else {
                noticesDialog.setAttribute('open', '');
            }
        }
        function closeDialog() {
            if (!noticesDialog)
                return;
            if (typeof noticesDialog.close === 'function')
                noticesDialog.close();
            else
                noticesDialog.removeAttribute('open');
        }
        const projectSelect = d.getElementById('supabase-mini-project');
        picker === null || picker === void 0 ? void 0 : picker.addEventListener('change', onProjectPicked);
        projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.addEventListener('change', onProjectChange);
        noticesButton === null || noticesButton === void 0 ? void 0 : noticesButton.addEventListener('click', openDialog);
        noticesClose === null || noticesClose === void 0 ? void 0 : noticesClose.addEventListener('click', closeDialog);
        noticesDialog === null || noticesDialog === void 0 ? void 0 : noticesDialog.addEventListener('click', event => {
            if (event.target === noticesDialog)
                closeDialog();
        });
        accountButton === null || accountButton === void 0 ? void 0 : accountButton.addEventListener('click', () => {
            void openConnections('internet').then(() => {
                var _a, _b;
                try {
                    (_b = (_a = win === null || win === void 0 ? void 0 : win.miniConnectionsMenu) === null || _a === void 0 ? void 0 : _a.task) === null || _b === void 0 ? void 0 : _b.call(_a, 'account');
                }
                catch (_error) { /* ignore */ }
            });
        });
        (_a = win === null || win === void 0 ? void 0 : win.addEventListener) === null || _a === void 0 ? void 0 : _a.call(win, 'online', onOnline);
        (_b = win === null || win === void 0 ? void 0 : win.addEventListener) === null || _b === void 0 ? void 0 : _b.call(win, 'offline', onOffline);
        (_c = win === null || win === void 0 ? void 0 : win.addEventListener) === null || _c === void 0 ? void 0 : _c.call(win, 'connection-updates', onConnectionChange);
        (_d = win === null || win === void 0 ? void 0 : win.addEventListener) === null || _d === void 0 ? void 0 : _d.call(win, 'connection-data-applied', onConnectionChange);
        (_e = win === null || win === void 0 ? void 0 : win.addEventListener) === null || _e === void 0 ? void 0 : _e.call(win, 'p2p-staged-roster-change', onConnectionChange);
        let observer = null;
        if (typeof MutationObserver !== 'undefined') {
            observer = new MutationObserver(scheduleRender);
            const watch = (id, attributes, childList) => {
                const target = d.getElementById(id);
                if (target)
                    observer === null || observer === void 0 ? void 0 : observer.observe(target, { attributes: attributes.length > 0, attributeFilter: attributes.length ? attributes : undefined, childList, subtree: childList });
            };
            watch('supabase-mini-project', [], true);
            watch('supabase-mini-login', ['hidden'], false);
            watch('supabase-mini-work', ['hidden'], false);
            watch('firebase-link-status', ['data-account-email', 'data-account-name', 'data-account-photo'], false);
            watch('cloud-field-updates', ['data-events', 'data-local-pending'], false);
        }
        render();
        return {
            refresh: scheduleRender,
            dispose() {
                var _a, _b, _c, _d, _e;
                if (disposed)
                    return;
                disposed = true;
                observer === null || observer === void 0 ? void 0 : observer.disconnect();
                picker === null || picker === void 0 ? void 0 : picker.removeEventListener('change', onProjectPicked);
                projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.removeEventListener('change', onProjectChange);
                noticesButton === null || noticesButton === void 0 ? void 0 : noticesButton.removeEventListener('click', openDialog);
                noticesClose === null || noticesClose === void 0 ? void 0 : noticesClose.removeEventListener('click', closeDialog);
                (_a = win === null || win === void 0 ? void 0 : win.removeEventListener) === null || _a === void 0 ? void 0 : _a.call(win, 'online', onOnline);
                (_b = win === null || win === void 0 ? void 0 : win.removeEventListener) === null || _b === void 0 ? void 0 : _b.call(win, 'offline', onOffline);
                (_c = win === null || win === void 0 ? void 0 : win.removeEventListener) === null || _c === void 0 ? void 0 : _c.call(win, 'connection-updates', onConnectionChange);
                (_d = win === null || win === void 0 ? void 0 : win.removeEventListener) === null || _d === void 0 ? void 0 : _d.call(win, 'connection-data-applied', onConnectionChange);
                (_e = win === null || win === void 0 ? void 0 : win.removeEventListener) === null || _e === void 0 ? void 0 : _e.call(win, 'p2p-staged-roster-change', onConnectionChange);
            }
        };
    }
    return { describeWorksiteHeader, collectWorksiteHeaderInput, mount };
});
