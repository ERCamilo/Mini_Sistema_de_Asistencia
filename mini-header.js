"use strict";
(function exposeMiniHeader(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module)
        module.exports = api;
    if (root)
        root.MiniHeader = api;
    if (root === null || root === void 0 ? void 0 : root.document)
        root.document.addEventListener('DOMContentLoaded', () => root.MiniHeader.mount(root.document, () => root.openP2PTransferModal(), Boolean(root.miniSupabaseSyncView), {
            safePhoto: (value) => { var _a; return ((_a = root.ConnectionMenu) === null || _a === void 0 ? void 0 : _a.safeAccountPhoto(value)) || ''; },
            staged: () => { var _a, _b; return ((_b = (_a = root.MiniP2PActivityUi) === null || _a === void 0 ? void 0 : _a.stagedList) === null || _b === void 0 ? void 0 : _b.call(_a)) || []; },
            review: (id) => { var _a, _b; return (_b = (_a = root.MiniP2PActivityUi) === null || _a === void 0 ? void 0 : _a.reviewStaged) === null || _b === void 0 ? void 0 : _b.call(_a, id); }
        }));
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function mount(d, connections, configured, sources) {
        var _a, _b;
        const el = (id) => d.getElementById(id);
        const cloud = el('mini-cloud'), link = el('btn-attendance-link');
        const badge = link.querySelector('[data-p2p-header-pending]');
        const select = el('supabase-mini-project');
        const account = el('firebase-link-status');
        const dialog = el('mini-header-panel');
        const avatar = el('mini-avatar'), guest = avatar.querySelector('svg');
        const action = el('mini-panel-go');
        const alertCount = el('mini-alert-count');
        const task = el('mini-roster-task');
        const send = el('mini-send-task');
        const picker = el('mini-header-project');
        const notices = el('mini-panel-notices');
        let photoKey = '', projectsKey = '', noticesKey = '';
        let profile = false;
        let opening = false;
        function render() {
            var _a, _b, _c;
            const email = (account === null || account === void 0 ? void 0 : account.dataset.accountEmail) || '';
            const name = email ? (account === null || account === void 0 ? void 0 : account.dataset.accountName) || email : '';
            const project = configured && select.value ? (_a = select.selectedOptions[0]) === null || _a === void 0 ? void 0 : _a.textContent : '';
            const online = ((_b = d.defaultView) === null || _b === void 0 ? void 0 : _b.navigator.onLine) !== false;
            const state = link.dataset.p2pHeaderState;
            const direct = !!state && state !== 'unlinked';
            const pending = badge.hidden ? '' : badge.textContent || '';
            const records = [];
            const seen = new Set();
            for (const row of sources.staged()) {
                const id = row.peerId;
                if (!id || seen.has(id))
                    continue;
                seen.add(id);
                records.push({ title: 'Personal de ' + (row.peerName || 'SA'), description: 'Pendiente de revisión' + (row.employeeCount ? ' · ' + row.employeeCount + ' empleados' : ''),
                    review: () => { dialog.close(); void connections().then(() => sources.review(id)).catch(() => void openConnections()); } });
            }
            const holder = d.getElementById('cloud-field-updates');
            if (email) {
                try {
                    const events = JSON.parse((holder === null || holder === void 0 ? void 0 : holder.dataset.events) || '[]');
                    for (const event of events) {
                        if (!(event === null || event === void 0 ? void 0 : event.title) || !((_c = event.scope) === null || _c === void 0 ? void 0 : _c.projectId))
                            continue;
                        records.push({ title: event.title, description: event.description || '',
                            review: () => {
                                dialog.close();
                                d.dispatchEvent(new CustomEvent('connection-open-notice', { detail: { app: 'mini', event } }));
                            } });
                    }
                }
                catch { /* No available notices. */ }
            }
            const count = records.length || (pending ? Number(pending.replace('+', '')) : 0);
            const countLabel = count > 99 ? '99+' : String(count || '');
            const projects = configured ? Array.from(select.options).filter(o => o.value).map(o => [o.value, o.textContent || o.value]) : [];
            const signature = JSON.stringify(projects);
            if (projectsKey !== signature) {
                projectsKey = signature;
                picker.replaceChildren(...projects.map(([id, label]) => {
                    const option = d.createElement('option');
                    option.value = id;
                    option.textContent = label;
                    return option;
                }));
            }
            picker.hidden = projects.length < 2;
            picker.disabled = select.disabled;
            picker.value = select.value;
            el('mini-work-name').hidden = !picker.hidden;
            const label = project || (direct ? 'Vínculo directo' : 'Sin obra vinculada');
            el('mini-work-name').textContent = label;
            el('mini-work-state').textContent = !online ? '· Sin Internet' : project ? '· SA' :
                direct ? (link.dataset.p2pState === 'connected' ? '· En línea' : '· Guardado') : '';
            el('mini-task-label').textContent = pending ? 'Revisar personal' : direct || project ? 'Conexiones' : 'Conectar con SA';
            cloud.dataset.tone = !online ? 'offline' : count ? 'pending' : project || link.dataset.p2pState === 'connected' ? 'online' : 'idle';
            task.hidden = send.hidden = !project || !online;
            link.toggleAttribute('data-compact', !!project && online && !pending);
            send.disabled = task.disabled = el('supabase-mini-roster').disabled;
            if (alertCount.textContent !== countLabel)
                alertCount.textContent = countLabel;
            alertCount.hidden = !count;
            el('mini-alerts').setAttribute('aria-label', count ? 'Avisos · ' + countLabel + ' pendientes' : 'Avisos');
            const photo = email ? sources.safePhoto(account === null || account === void 0 ? void 0 : account.dataset.accountPhoto) : '';
            const key = JSON.stringify([email, name, photo]);
            if (photoKey !== key) {
                photoKey = key;
                avatar.replaceChildren(name ? name.slice(0, 1).toUpperCase() : guest);
                if (photo) {
                    const img = d.createElement('img');
                    img.alt = '';
                    img.referrerPolicy = 'no-referrer';
                    img.hidden = true;
                    img.onload = () => {
                        if (photoKey === key && img.isConnected) {
                            img.hidden = false;
                            avatar.replaceChildren(img);
                        }
                    };
                    img.onerror = () => { img.remove(); };
                    avatar.append(img);
                    img.src = photo;
                }
            }
            avatar.classList.toggle('signed', !!name);
            el('mini-profile').setAttribute('aria-label', name ? 'Cuenta · ' + name : 'Cuenta');
            if (dialog.open) {
                el('mini-panel-title').textContent = profile ? 'Cuenta' : 'Avisos';
                el('mini-panel-message').textContent = profile ?
                    (name ? [name, email !== name ? email : '', label].filter(Boolean).join(' · ') :
                        configured ? 'Inicia sesión en Conexiones para vincular tu obra.' : 'Modo local. En esta dirección puedes conectar directamente con SA.') :
                    count ? 'Tienes ' + countLabel + ' avisos por revisar.' :
                        !online ? 'Sin Internet. Puedes seguir registrando asistencia en Mini.' : 'Sin avisos pendientes en este dispositivo.';
                action.textContent = profile && configured ? 'Mi cuenta' : 'Abrir Conexiones';
                notices.hidden = profile || !records.length;
                const signature = JSON.stringify([email, records.map(r => [r.title, r.description])]);
                if (signature !== noticesKey) {
                    noticesKey = signature;
                    notices.replaceChildren(...records.map(record => {
                        const li = d.createElement('li'), copy = d.createElement('div');
                        const title = d.createElement('strong'), hint = d.createElement('small'), btn = d.createElement('button');
                        title.textContent = record.title;
                        hint.textContent = record.description;
                        copy.append(title, hint);
                        btn.type = 'button';
                        btn.textContent = 'Revisar';
                        btn.className = 'btn-secondary';
                        btn.onclick = record.review;
                        li.append(copy, btn);
                        return li;
                    }));
                }
                Array.from(notices.querySelectorAll('button')).forEach((btn, index) => { var _a; btn.onclick = ((_a = records[index]) === null || _a === void 0 ? void 0 : _a.review) || null; });
            }
        }
        async function openConnections(showAccount = false) {
            var _a;
            if (opening)
                return;
            opening = true;
            try {
                await connections();
                if (showAccount)
                    (_a = d.querySelector('[data-connection-account-open]')) === null || _a === void 0 ? void 0 : _a.click();
            }
            catch {
                dialog.showModal();
                el('mini-panel-message').textContent = 'No se pudo abrir Conexiones. Intenta de nuevo.';
            }
            finally {
                opening = false;
            }
        }
        if (!configured) {
            cloud.removeAttribute('aria-controls');
            cloud.addEventListener('click', () => void openConnections());
        }
        for (const id of ['mini-profile', 'mini-alerts']) {
            el(id).onclick = () => {
                profile = id === 'mini-profile';
                dialog.showModal();
                render();
            };
        }
        action.onclick = () => { dialog.close(); void openConnections(profile && configured); };
        send.onclick = () => {
            cloud.click();
            if (el('mini-exchange').open)
                el('exchange-upload').click();
        };
        task.onclick = () => {
            cloud.click();
            if (el('mini-exchange').open)
                el('exchange-download').click();
        };
        const observer = new MutationObserver(render);
        observer.observe(link, { attributes: true, attributeFilter: ['data-p2p-state', 'data-p2p-header-state'] });
        observer.observe(badge, { attributes: true, childList: true });
        observer.observe(select, { childList: true, attributes: true, attributeFilter: ['disabled'] });
        observer.observe(el('supabase-mini-roster'), { attributes: true, attributeFilter: ['disabled'] });
        if (account)
            observer.observe(account, { attributes: true, attributeFilter: ['data-account-name', 'data-account-email', 'data-account-photo'] });
        select.addEventListener('change', render);
        picker.addEventListener('change', () => {
            if (picker.disabled || select.disabled || !Array.from(select.options).some(o => o.value === picker.value))
                return render();
            select.value = picker.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        d.addEventListener('connection-updates', render);
        d.addEventListener('connection-data-applied', render);
        d.addEventListener('p2p-staged-roster-change', render);
        (_a = d.defaultView) === null || _a === void 0 ? void 0 : _a.addEventListener('online', render);
        (_b = d.defaultView) === null || _b === void 0 ? void 0 : _b.addEventListener('offline', render);
        render();
    }
    return { mount };
});
