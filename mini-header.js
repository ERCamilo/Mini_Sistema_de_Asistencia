"use strict";
(function exposeMiniHeader(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module)
        module.exports = api;
    if (root)
        root.MiniHeader = api;
    if (root === null || root === void 0 ? void 0 : root.document)
        root.document.addEventListener('DOMContentLoaded', () => root.MiniHeader.mount(root.document, () => root.openP2PTransferModal(), Boolean(root.miniSupabaseSyncView)));
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function mount(d, connections, configured) {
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
        let profile = false;
        let opening = false;
        function render() {
            var _a, _b;
            const email = (account === null || account === void 0 ? void 0 : account.dataset.accountEmail) || '';
            const name = (account === null || account === void 0 ? void 0 : account.dataset.accountName) || email;
            const project = configured && select.value ? (_a = select.selectedOptions[0]) === null || _a === void 0 ? void 0 : _a.textContent : '';
            const online = ((_b = d.defaultView) === null || _b === void 0 ? void 0 : _b.navigator.onLine) !== false;
            const state = link.dataset.p2pHeaderState;
            const direct = !!state && state !== 'unlinked';
            const pending = badge.hidden ? '' : badge.textContent || '';
            const label = project || (direct ? 'Vínculo directo' : 'Sin obra vinculada');
            el('mini-work-name').textContent = label;
            el('mini-work-state').textContent = !online ? '· Sin Internet' : project ? '· SA' :
                direct ? (link.dataset.p2pState === 'connected' ? '· En línea' : '· Guardado') : '';
            el('mini-task-label').textContent = pending ? 'Revisar personal' : direct || project ? 'Conexiones' : 'Conectar con SA';
            cloud.dataset.tone = !online ? 'offline' : pending ? 'pending' : project || link.dataset.p2pState === 'connected' ? 'online' : 'idle';
            task.hidden = send.hidden = !project || !online;
            link.toggleAttribute('data-compact', !!project && online && !pending);
            send.disabled = task.disabled = el('supabase-mini-roster').disabled;
            if (alertCount.textContent !== pending)
                alertCount.textContent = pending;
            alertCount.hidden = !pending;
            el('mini-alerts').setAttribute('aria-label', pending ? 'Avisos · ' + pending + ' pendientes' : 'Avisos');
            avatar.replaceChildren(name ? name.slice(0, 1).toUpperCase() : guest);
            avatar.classList.toggle('signed', !!name);
            if (dialog.open) {
                el('mini-panel-title').textContent = profile ? 'Cuenta' : 'Avisos';
                el('mini-panel-message').textContent = profile ?
                    (name ? [name, email !== name ? email : '', label].filter(Boolean).join(' · ') :
                        configured ? 'Inicia sesión en Conexiones para vincular tu obra.' : 'Modo local. En esta dirección puedes conectar directamente con SA.') :
                    pending ? 'Personal pendiente de revisión en Conexiones (' + pending + ').' :
                        !online ? 'Sin Internet. Puedes seguir registrando asistencia en Mini.' : 'Sin avisos pendientes en este dispositivo.';
                action.textContent = profile && configured ? 'Mi cuenta' : 'Abrir Conexiones';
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
        observer.observe(select, { childList: true });
        observer.observe(el('supabase-mini-roster'), { attributes: true, attributeFilter: ['disabled'] });
        if (account)
            observer.observe(account, { attributes: true, attributeFilter: ['data-account-name', 'data-account-email'] });
        select.addEventListener('change', render);
        (_a = d.defaultView) === null || _a === void 0 ? void 0 : _a.addEventListener('online', render);
        (_b = d.defaultView) === null || _b === void 0 ? void 0 : _b.addEventListener('offline', render);
        render();
    }
    return { mount };
});
