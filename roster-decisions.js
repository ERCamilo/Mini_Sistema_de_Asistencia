"use strict";
(function exposeRosterDecisions(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module)
        module.exports = api;
    if (root)
        root.MiniRosterDecisions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function snapshot(people) {
        return JSON.stringify(people.map(p => [p.id, p.saProjectId, p.saEmployeeId, p.number,
            p.name, p.position, p.positionSaId, p.extraPositions, p.paused, p.sueldo, p.workContextId]));
    }
    function node(tag, text = '', cls = '') {
        const item = document.createElement(tag);
        item.className = cls;
        item.textContent = text;
        return item;
    }
    function compare(local, incoming) {
        var _a, _b, _c;
        const table = node('div', '', 'roster-compare');
        table.append(node('small', 'Mini'), node('small', 'Obra'));
        function row(label, before, after) {
            if (before === after && label !== 'Nombre')
                return;
            table.append(node('small', label, 'roster-field'), node('span', before || '—'), node('strong', after || '—'));
        }
        row('Nombre', local.name, incoming.name);
        row('Ficha', String(local.number), incoming.number);
        if (incoming.positions || incoming.position !== undefined) {
            const extras = Array.isArray(local.extraPositions) ? local.extraPositions.map(p => p.name) : [];
            const before = [local.position, ...extras].filter(Boolean).join(' · ');
            const after = (_b = (_a = incoming.positions) === null || _a === void 0 ? void 0 : _a.map(p => p.name).join(' · ')) !== null && _b !== void 0 ? _b : [incoming.position, ...extras].filter(Boolean).join(' · ');
            row('Cargo', before, after);
        }
        if (incoming.paused !== undefined)
            row('Estado', local.paused ? 'Pausado' : 'Activo', incoming.paused ? 'Pausado' : 'Activo');
        if (incoming.sueldo !== undefined)
            row('Sueldo', String((_c = local.sueldo) !== null && _c !== void 0 ? _c : ''), String(incoming.sueldo));
        return table;
    }
    function mount(host, plan, people, allowed) {
        const list = plan.reconciliationCandidates;
        const choices = new Map();
        const apply = host.querySelector('[data-apply-roster]');
        const hint = host.querySelector('.mini-roster-hint');
        const container = host.querySelector('.mini-roster-conflicts');
        const status = node('span');
        status.setAttribute('role', 'status');
        const next = node('button', 'Siguiente pendiente');
        next.type = 'button';
        next.dataset.nextConflict = '';
        const cards = new Map();
        const localById = new Map(people.map(p => [p.id, p]));
        const records = new Map(plan.roster.employees.map(p => [p.saEmployeeId, p]));
        let stale = false;
        function update() {
            const left = list.length - choices.size;
            status.textContent = choices.size + ' de ' + list.length + ' revisadas';
            next.hidden = !left;
            apply.disabled = stale || !allowed || left > 0;
            if (allowed)
                hint.textContent = left ? 'Faltan ' + left + ' decisiones.' :
                    'Revisa tu selección antes de aplicar.';
            if (left === 1 && allowed)
                hint.textContent = 'Falta una decisión.';
        }
        function addCard(c) {
            const card = node('section', '', 'mini-roster-conflict-card');
            const state = node('span', 'Pendiente', 'mini-roster-state is-warning');
            const title = node('div', '', 'mini-roster-conflict-head');
            title.append(state, node('strong', 'Ficha ' + c.number));
            card.append(title, node('p', 'La ficha coincide. Comprueba si es la misma persona.'));
            const incoming = records.get(c.saEmployeeId);
            const buttons = [];
            function option(id, text) {
                const btn = node('button', '', 'mini-roster-choice');
                btn.type = 'button';
                if (id === null)
                    btn.dataset.omit = '';
                else
                    btn.dataset.localId = id;
                btn.setAttribute('aria-pressed', 'false');
                const icon = node('span', '', 'roster-radio');
                const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('viewBox', '0 0 24 24');
                const path = document.createElementNS(svg.namespaceURI, 'path');
                path.setAttribute('d', 'M5 12l5 5L19 7');
                svg.append(path);
                icon.append(svg);
                icon.setAttribute('aria-hidden', 'true');
                btn.append(icon, node('strong', text));
                buttons.push(btn);
                btn.addEventListener('click', () => {
                    if (stale)
                        return;
                    choices.set(c, id);
                    for (const button of buttons) {
                        button.classList.toggle('is-selected', button === btn);
                        button.setAttribute('aria-pressed', String(button === btn));
                    }
                    state.textContent = id === null ? 'Se omitirá' : 'Se vinculará';
                    state.className = 'mini-roster-state is-info';
                    card.dataset.decided = '';
                    update();
                });
                card.append(btn);
            }
            for (const candidate of c.candidates) {
                const local = localById.get(candidate.id);
                if (!local)
                    continue;
                card.append(compare(local, incoming));
                if (local.saEmployeeId || local.saProjectId) {
                    card.append(node('p', 'Ya tiene un vínculo con SA. Se conservará la identidad actual.'));
                }
                else {
                    option(local.id, 'Vincular con ' + local.name);
                }
            }
            option(null, 'Omitir esta ficha');
            cards.set(c, card);
            container === null || container === void 0 ? void 0 : container.append(card);
        }
        if (container) {
            const header = node('div', '', 'mini-roster-section-head');
            header.append(node('h4', 'Resolver vínculos'), status);
            container.append(header, node('p', 'Al vincular se conserva el historial de Mini. Omitir deja la ficha fuera de esta actualización.'));
            for (const item of list)
                addCard(item);
            hint.before(next);
            next.onclick = () => {
                var _a;
                const pending = list.find(item => !choices.has(item));
                if (!pending)
                    return;
                const card = cards.get(pending);
                (_a = card.querySelector('button')) === null || _a === void 0 ? void 0 : _a.focus({ preventScroll: true });
                card.scrollIntoView({ block: 'center' });
            };
            update();
        }
        function invalidate(refresh) {
            stale = true;
            apply.disabled = true;
            next.hidden = true;
            container === null || container === void 0 ? void 0 : container.querySelectorAll('button').forEach(b => b.disabled = true);
            const notice = node('div', '', 'mini-roster-notice');
            notice.dataset.reviewStale = '';
            notice.setAttribute('role', 'alert');
            const reload = node('button', 'Volver a revisar');
            reload.type = 'button';
            reload.onclick = refresh;
            notice.append(node('span', 'El personal cambió. Revisa los datos actuales.'), reload);
            hint.replaceChildren(notice);
            reload.focus();
        }
        function links() {
            if (stale || choices.size !== list.length || !allowed)
                throw new Error('Revisión incompleta.');
            return Array.from(choices).flatMap(([c, localId]) => localId === null ? [] :
                [{ saProjectId: c.saProjectId, saEmployeeId: c.saEmployeeId, localId }]);
        }
        return { links, invalidate };
    }
    return { mount, snapshot };
});
