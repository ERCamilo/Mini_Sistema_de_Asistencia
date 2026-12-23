"use strict";
(function exposeSupabaseMini(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.MiniSupabaseSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DEFAULT_ENDPOINT = 'https://odokvayemjbrjgkhbtqj.supabase.co/functions/v1/mini-api';
    const DEFAULT_ACCESS_ENDPOINT = 'https://odokvayemjbrjgkhbtqj.supabase.co/functions/v1/acceso-api';
    const UUID_V4_RE = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
    const ERROR_MESSAGES = {
        AUTH_REQUIRED: 'Inicia sesión con Google para conectar con tu obra.',
        AUTH_CHANGED: 'La cuenta cambió durante la operación. Intenta de nuevo.',
        NO_AUTORIZADO: 'Tu cuenta aún no tiene acceso a esta obra. Pide un enlace o código QR al administrador.',
        CODIGO_INVALIDO: 'El enlace o código de invitación no es válido o ya expiró. Pide uno nuevo al administrador.',
        DEMASIADAS_SOLICITUDES: 'Has enviado demasiadas solicitudes hoy. Intenta nuevamente más tarde.',
        PERIODO_CERRADO: 'Esa fecha pertenece a un periodo cerrado.',
        SUBMISSION_CONFLICT: 'Ya existe un envío distinto con el mismo identificador. Prepara un nuevo envío.',
        PAYLOAD_INVALIDO: 'Los datos de asistencia no tienen un formato válido.',
        NO_DISPONIBLE: 'El servicio no está disponible en este momento.'
    };
    function createApiError(code, status = 0) {
        const message = ERROR_MESSAGES[code] || `No se pudo completar la operación (${code}).`;
        const err = new Error(message);
        err.code = code;
        err.status = status;
        return err;
    }
    function extractInviteCode(raw) {
        const text = String(raw || '').trim();
        if (!text)
            return '';
        const match = UUID_V4_RE.exec(text);
        return match ? match[0].toLowerCase() : '';
    }
    function createClient(options) {
        const endpoint = String(options.endpoint || DEFAULT_ENDPOINT).trim();
        const accessEndpoint = String(options.accessEndpoint || DEFAULT_ACCESS_ENDPOINT).trim();
        const rawFetch = options.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);
        const fetchFn = typeof rawFetch === 'function' ? rawFetch.bind(globalThis) : undefined;
        async function postTo(url, action, params = {}, signal) {
            if (!url || !fetchFn)
                throw createApiError('NO_DISPONIBLE', 0);
            const idToken = await options.getIdToken();
            if (!idToken)
                throw createApiError('AUTH_REQUIRED', 401);
            let response;
            try {
                response = await fetchFn(url, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${idToken}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ action, ...params }),
                    ...(signal ? { signal } : {})
                });
            }
            catch (error) {
                if (error && error.name === 'AbortError')
                    throw error;
                throw new Error('No se pudo conectar. Revisa tu conexión a internet e intenta de nuevo.');
            }
            let payload = null;
            try {
                payload = await response.json();
            }
            catch {
                payload = null;
            }
            if (!response.ok || !payload || payload.ok !== true) {
                const code = typeof (payload === null || payload === void 0 ? void 0 : payload.error) === 'string' ? payload.error : 'NO_DISPONIBLE';
                throw createApiError(code, response.status);
            }
            return payload.data;
        }
        const request = (action, params = {}, signal) => postTo(endpoint, action, params, signal);
        return {
            request,
            me: (signal) => request('me', {}, signal),
            getRoster: (saProjectId, knownVersion, signal) => {
                const body = { sa_project_id: saProjectId };
                if (knownVersion)
                    body.known_version = knownVersion;
                return request('get_roster', body, signal);
            },
            submitAttendance: (payload, bodyHash, signal) => {
                const body = { payload };
                if (bodyHash)
                    body.body_hash = bodyHash;
                return request('submit_attendance', body, signal);
            },
            appendAuditEvents: (saProjectId, events, signal) => request('append_audit_events', { sa_project_id: saProjectId, events }, signal),
            listSubmissions: (saProjectId, desde, hasta, signal) => {
                const body = { sa_project_id: saProjectId };
                if (desde)
                    body.desde = desde;
                if (hasta)
                    body.hasta = hasta;
                return request('list_submissions', body, signal);
            },
            requestInviteAccess: (codigo, enviar = true, signal) => {
                const cleanCode = extractInviteCode(codigo);
                if (!cleanCode)
                    throw createApiError('CODIGO_INVALIDO', 422);
                return postTo(accessEndpoint, 'request_access', {
                    codigo: cleanCode,
                    destino: 'mini',
                    enviar: Boolean(enviar)
                }, signal);
            }
        };
    }
    function todayLocalIso() {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }
    function readInviteCodeFromUrl() {
        try {
            const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
            if (!search)
                return '';
            const params = new URLSearchParams(search);
            return extractInviteCode(params.get('miniInvite') || params.get('invite') || '');
        }
        catch {
            return '';
        }
    }
    function clearInviteFromUrl() {
        var _a;
        try {
            if (typeof globalThis.location === 'undefined' || typeof ((_a = globalThis.history) === null || _a === void 0 ? void 0 : _a.replaceState) !== 'function')
                return;
            const url = new URL(globalThis.location.href);
            if (!url.searchParams.has('miniInvite') && !url.searchParams.has('invite'))
                return;
            url.searchParams.delete('miniInvite');
            url.searchParams.delete('invite');
            globalThis.history.replaceState(null, '', url.pathname + url.search + url.hash);
        }
        catch {
            // Ignorar entornos sin History API.
        }
    }
    function normalizeIsoInstant(raw) {
        if (typeof raw === 'string' && raw.trim()) {
            const parsed = new Date(raw.trim());
            if (!Number.isNaN(parsed.getTime())) {
                return parsed.toISOString();
            }
        }
        return new Date().toISOString();
    }
    function sanitizePositions(raw) {
        var _a, _b;
        if (!Array.isArray(raw))
            return null;
        const result = [];
        const seen = new Set();
        for (const item of raw) {
            if (result.length >= 3)
                break;
            let name = '';
            let id = '';
            if (typeof item === 'string') {
                name = item.trim();
            }
            else if (item && typeof item === 'object') {
                name = String((_a = item.name) !== null && _a !== void 0 ? _a : '').trim();
                const rawId = (_b = item.id) !== null && _b !== void 0 ? _b : item.saPositionId;
                if (typeof rawId === 'string' && rawId.trim())
                    id = rawId.trim();
            }
            if (!name)
                continue;
            const dedupeKey = name.toLowerCase();
            if (seen.has(dedupeKey))
                continue;
            seen.add(dedupeKey);
            result.push(id ? { id, name } : { name });
        }
        return result;
    }
    function sanitizeRosterForReview(data, fallbackProjectId) {
        const rawVersion = data === null || data === void 0 ? void 0 : data.version;
        if (rawVersion !== undefined && rawVersion !== null && rawVersion !== '' && rawVersion !== 1 && String(rawVersion).trim() !== '1') {
            throw createApiError('PAYLOAD_INVALIDO', 422);
        }
        const employees = (Array.isArray(data === null || data === void 0 ? void 0 : data.employees) ? data.employees : []).map((row) => {
            var _a, _b, _c;
            const clean = {
                saEmployeeId: String((_a = row === null || row === void 0 ? void 0 : row.saEmployeeId) !== null && _a !== void 0 ? _a : '').trim(),
                number: String((_b = row === null || row === void 0 ? void 0 : row.number) !== null && _b !== void 0 ? _b : '').trim(),
                name: String((_c = row === null || row === void 0 ? void 0 : row.name) !== null && _c !== void 0 ? _c : '').trim()
            };
            if (typeof (row === null || row === void 0 ? void 0 : row.saProjectId) === 'string' && row.saProjectId.trim()) {
                clean.saProjectId = row.saProjectId.trim();
            }
            if (typeof (row === null || row === void 0 ? void 0 : row.position) === 'string') {
                const trimmedPosition = row.position.trim();
                if (trimmedPosition !== '' || row.position === '') {
                    clean.position = trimmedPosition;
                }
            }
            const positions = sanitizePositions(row === null || row === void 0 ? void 0 : row.positions);
            if (positions !== null) {
                clean.positions = positions;
            }
            if (row && Object.prototype.hasOwnProperty.call(row, 'sueldo')) {
                const rawSueldo = row.sueldo;
                if (typeof rawSueldo === 'string' || (typeof rawSueldo === 'number' && Number.isFinite(rawSueldo))) {
                    clean.sueldo = String(rawSueldo).trim();
                }
            }
            if (typeof (row === null || row === void 0 ? void 0 : row.paused) === 'boolean') {
                clean.paused = row.paused;
            }
            return clean;
        });
        const roster = {
            schema: 'sa-roster/v1',
            version: 1,
            saProjectId: String((data === null || data === void 0 ? void 0 : data.saProjectId) || fallbackProjectId).trim(),
            generatedAt: normalizeIsoInstant(data === null || data === void 0 ? void 0 : data.generatedAt),
            employees
        };
        if (typeof (data === null || data === void 0 ? void 0 : data.rosterVersion) === 'string' && data.rosterVersion.trim()) {
            roster.rosterVersion = data.rosterVersion.trim();
        }
        else if (typeof (data === null || data === void 0 ? void 0 : data.rosterVersion) === 'number' && Number.isFinite(data.rosterVersion)) {
            roster.rosterVersion = String(data.rosterVersion);
        }
        return roster;
    }
    function prepareBatch(payloads) {
        const batch = [];
        for (const payload of payloads) {
            if (payload === null || payload === void 0 ? void 0 : payload.rows.some(row => row.status === 'present')) {
                batch.push({ payload, state: 'ready', error: '' });
            }
        }
        return batch;
    }
    // The server deduplicates by UUID and a hash of the entire envelope, including capturedAt.
    async function reuseSubmission(payload, storage) {
        var _a;
        const { submissionId, capturedAt, ...content } = payload;
        const key = 'mini-supabase-v1:' + JSON.stringify([payload.scope.ownerUid, payload.deviceId, payload.saProjectId, payload.workDate]);
        const bytes = new TextEncoder().encode(JSON.stringify(content));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        function reserve() {
            const raw = storage.getItem(key);
            if (raw) {
                const saved = JSON.parse(raw);
                if ((saved === null || saved === void 0 ? void 0 : saved.hash) === hash && typeof saved.submissionId === 'string' && typeof saved.capturedAt === 'string') {
                    return { ...payload, submissionId: saved.submissionId, capturedAt: saved.capturedAt };
                }
            }
            storage.setItem(key, JSON.stringify({ hash, submissionId, capturedAt }));
            return payload;
        }
        return ((_a = globalThis.navigator) === null || _a === void 0 ? void 0 : _a.locks) ? navigator.locks.request(key, reserve) : reserve();
    }
    function pending(item) {
        return item.state === 'ready' || item.state === 'failed';
    }
    async function sendBatch(batch, submit, options = {}) {
        const { signal, update, storage } = options;
        for (const item of batch) {
            if (signal === null || signal === void 0 ? void 0 : signal.aborted)
                break;
            if (!pending(item))
                continue;
            item.state = 'sending';
            item.error = '';
            update === null || update === void 0 ? void 0 : update(item);
            try {
                if (storage)
                    item.payload = await reuseSubmission(item.payload, storage);
                if (signal === null || signal === void 0 ? void 0 : signal.aborted)
                    break;
                const result = await submit(item.payload);
                if ((result === null || result === void 0 ? void 0 : result.submissionId) !== item.payload.submissionId) {
                    throw new Error('Falta el comprobante de recepción. Reintenta el envío.');
                }
                item.state = result.deduplicated ? 'duplicate' : 'received';
            }
            catch (error) {
                item.state = 'failed';
                item.error = error instanceof Error ? error.message : 'No se pudo enviar.';
            }
            if (!(signal === null || signal === void 0 ? void 0 : signal.aborted))
                update === null || update === void 0 ? void 0 : update(item);
        }
    }
    function mount(options) {
        var _a, _b, _c, _d;
        const d = options.document;
        const panel = d.getElementById('supabase-mini-panel');
        if (!panel)
            return null;
        const statusEl = d.getElementById('supabase-mini-status');
        const auditStatus = d.getElementById('supabase-mini-audit-status');
        const loginBtn = d.getElementById('supabase-mini-login');
        const workBlock = d.getElementById('supabase-mini-work');
        const projectSelect = d.getElementById('supabase-mini-project');
        const refreshBtn = d.getElementById('supabase-mini-refresh');
        const rosterBtn = d.getElementById('supabase-mini-roster');
        const dateInput = d.getElementById('supabase-mini-date');
        const sendBtn = d.getElementById('supabase-mini-send');
        const previewBtn = d.getElementById('supabase-mini-preview');
        const summary = d.getElementById('supabase-mini-summary');
        const results = d.getElementById('supabase-mini-results');
        const inviteDetails = d.getElementById('supabase-mini-invite-details');
        const scanBtn = d.getElementById('supabase-mini-scan-btn');
        const scannerBox = d.getElementById('supabase-mini-scanner');
        const scannerVideo = d.getElementById('supabase-mini-scanner-video');
        const scanStopBtn = d.getElementById('supabase-mini-scan-stop');
        const inviteInput = d.getElementById('supabase-mini-invite-input');
        const inviteBtn = d.getElementById('supabase-mini-invite-btn');
        const inviteStatusEl = d.getElementById('supabase-mini-invite-status');
        if (dateInput && !dateInput.value)
            dateInput.value = todayLocalIso();
        const urlInvite = readInviteCodeFromUrl();
        if (inviteInput && urlInvite && !inviteInput.value) {
            inviteInput.value = urlInvite;
        }
        if (inviteDetails && urlInvite) {
            inviteDetails.open = true;
        }
        let projects = [];
        let busy = false;
        let currentUid = null;
        let refreshAfterTask = false;
        let lastPreviewedCode = '';
        let batch = [];
        let batchScope = '';
        let sending;
        let auditRunning = false;
        let auditRequested = false;
        let auditRetryAt = 0;
        const dayPicker = dateInput && MiniAttendanceDays.mount({
            document: d, input: dateInput, prefix: 'supabase-mini', changed: resetBatch
        });
        const client = createClient({
            endpoint: options.endpoint || DEFAULT_ENDPOINT,
            accessEndpoint: options.accessEndpoint || DEFAULT_ACCESS_ENDPOINT,
            fetchImpl: options.fetchImpl,
            getIdToken: async () => {
                var _a;
                const user = options.hooks.user();
                if (!user || typeof user.getIdToken !== 'function')
                    throw createApiError('AUTH_REQUIRED', 401);
                const expectedUid = user.uid;
                const token = await user.getIdToken();
                if (!token || ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) !== expectedUid)
                    throw createApiError('AUTH_CHANGED', 401);
                return token;
            }
        });
        // A different channel from attendance submissions. An older server or
        // expired authorization keeps the audit queue without failing the usual send.
        async function syncAudit(force = false) {
            var _a, _b;
            const actor = options.hooks.user();
            if (!options.hooks.audit || !actor || actor.uid !== currentUid || offline() ||
                !projects.length || (!force && Date.now() < auditRetryAt))
                return;
            if (auditRunning) {
                auditRequested = true;
                return;
            }
            const uid = actor.uid;
            const expected = revision;
            auditRunning = true;
            const auditClient = createClient({
                endpoint: options.endpoint || DEFAULT_ENDPOINT,
                fetchImpl: options.fetchImpl,
                getIdToken: async () => {
                    var _a, _b;
                    if (((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) !== uid)
                        throw createApiError('AUTH_CHANGED');
                    const token = await actor.getIdToken();
                    if (!token || ((_b = options.hooks.user()) === null || _b === void 0 ? void 0 : _b.uid) !== uid)
                        throw createApiError('AUTH_CHANGED');
                    return token;
                }
            });
            try {
                const result = await options.hooks.audit(uid, projects.map(project => project.saProjectId), async (project, events) => {
                    var _a;
                    if (((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) !== uid)
                        throw createApiError('AUTH_CHANGED');
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 20000);
                    try {
                        return await auditClient.appendAuditEvents(project, events, controller.signal);
                    }
                    finally {
                        clearTimeout(timer);
                    }
                });
                auditRetryAt = result.failed ? Date.now() + 5 * 60000 : 0;
                if (auditStatus && expected === revision && ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) === uid) {
                    auditStatus.textContent = result.pending ? 'Historial: ' + result.pending + ' cambio(s) pendiente(s) de enviar.' : '';
                }
            }
            catch {
                auditRetryAt = Date.now() + 5 * 60000;
                if (auditStatus && expected === revision && ((_b = options.hooks.user()) === null || _b === void 0 ? void 0 : _b.uid) === uid)
                    auditStatus.textContent = 'El historial sigue en Mini. Reintenta al actualizar la conexión.';
            }
            finally {
                auditRunning = false;
                if (auditRequested) {
                    auditRequested = false;
                    void syncAudit();
                }
            }
        }
        function setStatus(message) {
            if (statusEl) {
                delete statusEl.dataset.offline;
                statusEl.textContent = message;
            }
        }
        function setInviteStatus(message) {
            if (inviteStatusEl)
                inviteStatusEl.textContent = message;
        }
        const cloud = d.getElementById('mini-cloud');
        const dialog = d.getElementById('mini-exchange');
        const hint = d.getElementById('exchange-scope');
        const upload = d.getElementById('supabase-mini-upload');
        const days = d.getElementById('exchange-days');
        const quickUpload = d.getElementById('exchange-upload');
        const quickDownload = d.getElementById('exchange-download');
        const connect = d.getElementById('exchange-connect');
        let revision = 0;
        let opening = false;
        const offline = () => { var _a; return ((_a = d.defaultView) === null || _a === void 0 ? void 0 : _a.navigator.onLine) === false; };
        function renderExchange() {
            var _a;
            if (!hint || !quickUpload || !quickDownload || !connect)
                return;
            const signed = ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) === currentUid && !!currentUid;
            const project = signed && projects.find(p => p.saProjectId === (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value));
            const name = project && (project.nombre || project.saProjectId);
            const message = offline() ? 'Sin conexión. Tus datos siguen en Mini.'
                : !signed ? 'Inicia sesión en Conexiones para elegir tu obra.'
                    : busy ? 'Operación en curso…'
                        : !project ? 'Elige o vincula una obra en Conexiones.' : '';
            hint.textContent = [name, message].filter(Boolean).join(' · ');
            quickUpload.hidden = quickDownload.hidden = !project;
            quickUpload.disabled = quickDownload.disabled = busy || offline();
            connect.hidden = !!project && !offline();
        }
        function expandDays(expanded) {
            if (days)
                days.hidden = !expanded;
            upload === null || upload === void 0 ? void 0 : upload.setAttribute('aria-expanded', String(expanded));
        }
        async function enterExchange(action) {
            var _a, _b, _c, _d;
            if (opening || !(dialog === null || dialog === void 0 ? void 0 : dialog.open))
                return;
            const expected = revision;
            const project = projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value;
            opening = true;
            dialog.close();
            try {
                await ((_b = (_a = options.hooks).openModal) === null || _b === void 0 ? void 0 : _b.call(_a));
                if (!(panel === null || panel === void 0 ? void 0 : panel.isConnected) || !panel.getClientRects().length)
                    return;
                if (!action || expected !== revision || project !== (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) ||
                    currentUid !== ((_c = options.hooks.user()) === null || _c === void 0 ? void 0 : _c.uid) || offline() || busy || action.disabled) {
                    (_d = (loginBtn && !loginBtn.hidden ? loginBtn : (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) ? projectSelect : inviteInput)) === null || _d === void 0 ? void 0 : _d.focus();
                    panel.scrollIntoView({ block: 'start' });
                    return;
                }
                action.focus();
                if (action === upload)
                    expandDays(false);
                action.click();
            }
            catch {
                setStatus('No se pudo abrir el intercambio. Vuelve a Conexiones.');
                dialog.showModal();
                if (hint)
                    hint.textContent = 'No se pudo abrir Conexiones. Intenta de nuevo.';
            }
            finally {
                opening = false;
            }
        }
        if (cloud && dialog) {
            cloud.hidden = false;
            cloud.addEventListener('click', () => {
                if (opening || dialog.open)
                    return;
                renderExchange();
                dialog.showModal();
            });
            quickUpload === null || quickUpload === void 0 ? void 0 : quickUpload.addEventListener('click', () => void enterExchange(upload));
            quickDownload === null || quickDownload === void 0 ? void 0 : quickDownload.addEventListener('click', () => void enterExchange(rosterBtn));
            connect === null || connect === void 0 ? void 0 : connect.addEventListener('click', () => void enterExchange());
            (_a = d.defaultView) === null || _a === void 0 ? void 0 : _a.addEventListener('online', syncDisabled);
            (_b = d.defaultView) === null || _b === void 0 ? void 0 : _b.addEventListener('offline', syncDisabled);
        }
        upload === null || upload === void 0 ? void 0 : upload.addEventListener('click', () => {
            var _a;
            if (days && !days.hidden) {
                expandDays(false);
                return;
            }
            expandDays(true);
            (_a = dayPicker === null || dayPicker === void 0 ? void 0 : dayPicker.host.querySelector('[aria-pressed="true"]')) === null || _a === void 0 ? void 0 : _a.focus();
            days === null || days === void 0 ? void 0 : days.scrollIntoView({ block: 'nearest' });
        });
        function syncDisabled() {
            renderExchange();
            if (statusEl && offline() && !busy && !statusEl.textContent) {
                statusEl.textContent = 'Sin conexión. Puedes revisar los días sin enviarlos.';
                statusEl.dataset.offline = 'true';
            }
            else if ((statusEl === null || statusEl === void 0 ? void 0 : statusEl.dataset.offline) && !offline()) {
                setStatus('');
            }
            if (upload)
                upload.disabled = busy || !(projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) || !options.hooks.user();
            const signedIn = Boolean(options.hooks.user());
            const hasProject = Boolean(projectSelect && projectSelect.value);
            if (loginBtn) {
                loginBtn.hidden = signedIn;
                loginBtn.disabled = busy;
            }
            if (workBlock)
                workBlock.hidden = !signedIn || projects.length === 0;
            if (refreshBtn)
                refreshBtn.disabled = busy || !signedIn;
            if (projectSelect)
                projectSelect.disabled = busy || !signedIn || projects.length === 0;
            if (rosterBtn)
                rosterBtn.disabled = busy || !signedIn || !hasProject;
            const locked = busy || !signedIn || !hasProject;
            dayPicker === null || dayPicker === void 0 ? void 0 : dayPicker.setDisabled(locked);
            if (previewBtn) {
                previewBtn.disabled = locked || !!(dayPicker === null || dayPicker === void 0 ? void 0 : dayPicker.host.querySelector('[data-error]'));
                previewBtn.textContent = batch.length ? 'Actualizar vista previa' : 'Revisar asistencia';
                previewBtn.classList.toggle('btn-secondary', !!batch.length);
                previewBtn.classList.toggle('btn-primary', !batch.length);
            }
            if (sendBtn) {
                const count = batch.filter(pending).length;
                sendBtn.hidden = !count && !sending;
                sendBtn.disabled = locked || !count;
                const action = batch.some(item => item.state === 'failed') ? 'Reintentar' : 'Enviar';
                sendBtn.textContent = sending ? 'Enviando…' : `${action} ${count} ${count === 1 ? 'día' : 'días'} a Revisiones`;
            }
            if (inviteInput)
                inviteInput.disabled = busy;
            if (inviteBtn)
                inviteBtn.disabled = busy || !signedIn;
        }
        loginBtn === null || loginBtn === void 0 ? void 0 : loginBtn.addEventListener('click', () => {
            var _a;
            (_a = d.getElementById('firebase-link-login')) === null || _a === void 0 ? void 0 : _a.click();
        });
        function renderProjects() {
            if (!projectSelect)
                return;
            const prev = projectSelect.value;
            projectSelect.innerHTML = '';
            for (const p of projects) {
                const opt = d.createElement('option');
                opt.value = p.saProjectId;
                opt.textContent = p.nombre ? p.nombre : p.saProjectId;
                projectSelect.appendChild(opt);
            }
            if (prev && projects.some(p => p.saProjectId === prev)) {
                projectSelect.value = prev;
            }
            if (prev !== projectSelect.value)
                changeProject();
            if (inviteDetails && projects.length === 0 && options.hooks.user()) {
                inviteDetails.open = true;
            }
            syncDisabled();
        }
        async function runTask(fn, onError = setStatus) {
            if (busy)
                return;
            busy = true;
            syncDisabled();
            try {
                await fn();
            }
            catch (error) {
                onError((error === null || error === void 0 ? void 0 : error.message) || 'Ocurrió un error al conectar.');
            }
            finally {
                busy = false;
                syncDisabled();
                if (refreshAfterTask) {
                    refreshAfterTask = false;
                    void refresh();
                }
            }
        }
        async function previewPendingInvite() {
            const code = extractInviteCode((inviteInput === null || inviteInput === void 0 ? void 0 : inviteInput.value) || '');
            if (!code || !options.hooks.user() || code === lastPreviewedCode)
                return;
            lastPreviewedCode = code;
            let approved = false;
            await runTask(async () => {
                setInviteStatus('Verificando enlace de invitación...');
                const res = await client.requestInviteAccess(code, false);
                const obra = (res === null || res === void 0 ? void 0 : res.obra) || 'esta obra';
                if ((res === null || res === void 0 ? void 0 : res.estado) === 'aprobada') {
                    approved = true;
                    if (inviteInput)
                        inviteInput.value = '';
                    clearInviteFromUrl();
                    setInviteStatus(`Ya tienes acceso aprobado a ${obra}.`);
                }
                else if ((res === null || res === void 0 ? void 0 : res.estado) === 'pendiente') {
                    setInviteStatus(`Tu solicitud para ${obra} está pendiente. Pide al administrador que la apruebe.`);
                }
                else if ((res === null || res === void 0 ? void 0 : res.estado) === 'sin_solicitud') {
                    setInviteStatus(`Invitación lista para ${obra}. Pulsa "Solicitar acceso a esta obra".`);
                }
                else if ((res === null || res === void 0 ? void 0 : res.estado) === 'rechazada' || (res === null || res === void 0 ? void 0 : res.estado) === 'revocada') {
                    setInviteStatus(`La solicitud para ${obra} fue ${res.estado}. Pide un enlace nuevo.`);
                }
            }, setInviteStatus);
            if (approved)
                await refresh();
        }
        async function refresh() {
            const user = options.hooks.user();
            if (!user) {
                projects = [];
                renderProjects();
                setStatus(urlInvite
                    ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                    : 'Inicia sesión con Google para sincronizar tu obra.');
                return;
            }
            await runTask(async () => {
                var _a;
                setStatus('Consultando tus obras autorizadas...');
                const initialRevision = revision;
                const data = await client.me();
                if (initialRevision !== revision || user.uid !== ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid))
                    return;
                projects = Array.isArray(data === null || data === void 0 ? void 0 : data.projects) ? data.projects : [];
                renderProjects();
                if (projects.length === 0) {
                    setStatus('Aún no tienes una obra asignada. Usa el enlace o código de invitación abajo.');
                }
                else {
                    setStatus('');
                }
            });
            if (extractInviteCode((inviteInput === null || inviteInput === void 0 ? void 0 : inviteInput.value) || '')) {
                await previewPendingInvite();
            }
            void syncAudit(true);
        }
        async function requestInvite() {
            const code = extractInviteCode((inviteInput === null || inviteInput === void 0 ? void 0 : inviteInput.value) || '');
            if (!code) {
                setInviteStatus('Pega un enlace o código de invitación válido.');
                return;
            }
            let approved = false;
            await runTask(async () => {
                setInviteStatus('Enviando solicitud de acceso...');
                const res = await client.requestInviteAccess(code, true);
                const obra = (res === null || res === void 0 ? void 0 : res.obra) || 'la obra';
                if ((res === null || res === void 0 ? void 0 : res.estado) === 'aprobada') {
                    approved = true;
                    if (inviteInput)
                        inviteInput.value = '';
                    clearInviteFromUrl();
                    setInviteStatus(`Acceso aprobado para ${obra}. Actualizando tus obras...`);
                }
                else if ((res === null || res === void 0 ? void 0 : res.estado) === 'pendiente') {
                    setInviteStatus(`Solicitud enviada para ${obra}. Pide al administrador que la apruebe en Revisiones.`);
                }
                else if ((res === null || res === void 0 ? void 0 : res.estado) === 'rechazada' || (res === null || res === void 0 ? void 0 : res.estado) === 'revocada') {
                    setInviteStatus(`La solicitud para ${obra} fue ${res.estado}. Pide un enlace nuevo al administrador.`);
                }
                else {
                    setInviteStatus(`Estado de solicitud para ${obra}: ${(res === null || res === void 0 ? void 0 : res.estado) || 'registrada'}.`);
                }
            }, setInviteStatus);
            if (approved) {
                await refresh();
            }
        }
        async function pullRoster() {
            const projectId = (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) || '';
            if (!projectId || busy || !currentUid)
                return;
            if (offline())
                return setStatus('Sin conexión. Vuelve a intentar cuando tengas internet.');
            const expected = revision;
            const valid = () => { var _a; return expected === revision && currentUid === ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) && projectId === (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value); };
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                setStatus('Consultando personal actualizado...');
                const data = await client.getRoster(projectId, (applied === null || applied === void 0 ? void 0 : applied.rosterVersion) || null);
                if (!valid())
                    return;
                if ((data === null || data === void 0 ? void 0 : data.saProjectId) && data.saProjectId !== projectId)
                    throw createApiError('PAYLOAD_INVALIDO');
                if ((data === null || data === void 0 ? void 0 : data.unchanged) === true) {
                    setStatus('El personal de esta obra ya está al día.');
                    return;
                }
                const cleanRoster = sanitizeRosterForReview(data, projectId);
                await options.hooks.review(cleanRoster, valid);
                if (valid())
                    setStatus('Personal recibido. Revisa y aplica los cambios.');
            }, message => { if (valid())
                setStatus(message); });
        }
        function resetBatch() {
            sending === null || sending === void 0 ? void 0 : sending.abort();
            sending = undefined;
            batch = [];
            batchScope = '';
            results === null || results === void 0 ? void 0 : results.replaceChildren();
            if (summary)
                summary.textContent = '';
            syncDisabled();
        }
        function scope() {
            var _a;
            return JSON.stringify([revision, (_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid, projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value, dayPicker === null || dayPicker === void 0 ? void 0 : dayPicker.dates()]);
        }
        async function buildDays(dates) {
            var _a, _b, _c, _d, _e, _f, _g;
            const projectId = projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value;
            const uid = (_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid;
            if (!uid || !projectId)
                throw createApiError('AUTH_REQUIRED');
            const version = ((_d = (_c = (_b = options.hooks).applied) === null || _c === void 0 ? void 0 : _c.call(_b, projectId)) === null || _d === void 0 ? void 0 : _d.rosterVersion) || 'unversioned';
            const device = ((_f = (_e = options.hooks).deviceId) === null || _f === void 0 ? void 0 : _f.call(_e)) || 'mini-web';
            const payloads = [];
            for (const date of dates) {
                const payload = await options.hooks.build(projectId, version, date, device);
                if (((_g = options.hooks.user()) === null || _g === void 0 ? void 0 : _g.uid) !== uid || (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) !== projectId)
                    throw createApiError('AUTH_CHANGED');
                if (payload && (payload.workDate !== date || payload.saProjectId !== projectId || payload.scope.ownerUid !== uid)) {
                    throw createApiError('PAYLOAD_INVALIDO');
                }
                payloads.push(payload);
            }
            return prepareBatch(payloads);
        }
        function showPreview(dates) {
            var _a;
            if (!results || !summary)
                return;
            results.replaceChildren();
            const empty = dates.filter(date => !batch.some(item => item.payload.workDate === date));
            if (!batch.length) {
                summary.textContent = 'No hay asistencia registrada en las fechas seleccionadas.';
                return;
            }
            const project = (_a = projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.selectedOptions[0]) === null || _a === void 0 ? void 0 : _a.textContent;
            summary.textContent = `${project} · ${batch.length} ${batch.length === 1 ? 'día con asistencia' : 'días con asistencia'}`;
            if (empty.length) {
                const skipped = d.createElement('p');
                skipped.textContent = 'Se omiten por falta de asistencia: ' + empty.map(MiniAttendanceDays.formatDate).join(', ');
                results.append(skipped);
            }
            for (const { payload } of batch) {
                const day = d.createElement('details');
                const title = d.createElement('summary');
                const status = d.createElement('span');
                status.id = 'supabase-result-' + payload.workDate;
                const preview = MiniCloudField.makeSendPreview(payload);
                const count = preview.present === 1 ? '1 presente' : `${preview.present} presentes`;
                title.textContent = `${MiniAttendanceDays.formatDate(payload.workDate)} · ${count}`;
                day.append(title);
                for (const person of preview.rows) {
                    const row = d.createElement('div');
                    const name = d.createElement('span');
                    const hours = d.createElement('strong');
                    name.textContent = `#${person.number} ${person.name}`;
                    hours.textContent = person.label;
                    row.append(name, hours);
                    day.append(row);
                }
                if (payload.excludedCount) {
                    const excluded = d.createElement('p');
                    excluded.textContent = `Registros excluidos: ${payload.excludedCount}`;
                    results.append(excluded);
                }
                results.append(day, status);
            }
        }
        async function previewAttendance() {
            if (!dayPicker)
                return;
            await runTask(async () => {
                resetBatch();
                const dates = dayPicker.dates();
                const selected = scope();
                const prepared = await buildDays(dates);
                if (scope() !== selected)
                    return;
                batch = prepared;
                batchScope = selected;
                showPreview(dates);
            }, message => {
                resetBatch();
                if (summary)
                    summary.textContent = message;
            });
        }
        function showProgress(item) {
            const result = d.getElementById('supabase-result-' + item.payload.workDate);
            if (!result || !summary)
                return;
            const labels = {
                ready: '', sending: 'Enviando…', received: 'Recibido · pendiente de revisión',
                duplicate: 'Ya recibido · consulta su revisión en la obra', failed: 'Pendiente · ' + item.error
            };
            result.dataset.state = item.state;
            result.textContent = labels[item.state];
            const received = batch.filter(day => day.state === 'received' || day.state === 'duplicate').length;
            const failed = batch.filter(day => day.state === 'failed').length;
            summary.textContent = `Días recibidos: ${received} de ${batch.length}`
                + (failed ? ` · Pendientes: ${failed}` : '');
        }
        async function sendAttendance() {
            if (!dayPicker || !batch.some(pending))
                return;
            if (offline()) {
                if (summary)
                    summary.textContent = 'Sin conexión. Conservamos la selección para que puedas reintentar.';
                return;
            }
            await runTask(async () => {
                var _a, _b;
                if (scope() !== batchScope) {
                    resetBatch();
                    throw new Error('Revisa la obra y las fechas antes de enviar.');
                }
                const dates = dayPicker.dates();
                const current = await buildDays(dates);
                const fingerprint = (items) => MiniCloudField.batchFingerprint(items.map(item => item.payload));
                if (scope() !== batchScope)
                    return;
                if (fingerprint(current) !== fingerprint(batch)) {
                    resetBatch();
                    throw new Error('La asistencia cambió. Vuelve a revisarla antes de enviar.');
                }
                const controller = new AbortController();
                sending = controller;
                syncDisabled();
                try {
                    await sendBatch(batch, async (payload) => {
                        if (scope() !== batchScope)
                            throw createApiError('AUTH_CHANGED');
                        const request = new AbortController();
                        const abort = () => request.abort();
                        const timer = setTimeout(abort, 20000);
                        controller.signal.addEventListener('abort', abort, { once: true });
                        try {
                            return await client.submitAttendance({ ...payload }, null, request.signal);
                        }
                        catch (error) {
                            if (request.signal.aborted)
                                throw new Error('Se agotó el tiempo de espera. Reintenta esta fecha.');
                            throw error;
                        }
                        finally {
                            clearTimeout(timer);
                            controller.signal.removeEventListener('abort', abort);
                        }
                    }, { signal: controller.signal, update: showProgress, storage: localStorage });
                    if (scope() === batchScope && batch.length && batch.every(day => day.state === 'received' || day.state === 'duplicate')) {
                        (_b = (_a = options.hooks).notice) === null || _b === void 0 ? void 0 : _b.call(_a, 'Asistencia recibida en Revisiones');
                    }
                }
                finally {
                    sending = undefined;
                }
            }, message => { if (summary)
                summary.textContent = message; });
            void syncAudit(true);
        }
        let scanStream = null;
        let scanTimer = null;
        function stopQrScanner() {
            if (scanTimer !== null) {
                clearInterval(scanTimer);
                scanTimer = null;
            }
            if (scanStream) {
                scanStream.getTracks().forEach(t => t.stop());
                scanStream = null;
            }
            if (scannerVideo)
                scannerVideo.srcObject = null;
            if (scannerBox)
                scannerBox.hidden = true;
            if (scanBtn)
                scanBtn.hidden = false;
        }
        async function startQrScanner() {
            const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
            const Detector = globalThis.BarcodeDetector;
            if (!(mediaDevices === null || mediaDevices === void 0 ? void 0 : mediaDevices.getUserMedia) || typeof Detector !== 'function') {
                setInviteStatus('Este navegador no permite escanear QR aquí. Escanea el QR con la cámara de tu teléfono o pega el enlace abajo.');
                return;
            }
            if (!scannerVideo || !scannerBox)
                return;
            stopQrScanner();
            try {
                setInviteStatus('Abriendo cámara para escanear el QR...');
                scanStream = await mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' } },
                    audio: false
                });
                scannerVideo.srcObject = scanStream;
                await scannerVideo.play().catch(() => undefined);
                scannerBox.hidden = false;
                if (scanBtn)
                    scanBtn.hidden = true;
                setInviteStatus('Apunta la cámara al código QR de Revisiones.');
                const detector = new Detector({ formats: ['qr_code'] });
                let checking = false;
                scanTimer = setInterval(async () => {
                    if (checking || !scannerVideo || scannerVideo.readyState < 2)
                        return;
                    checking = true;
                    try {
                        const codes = await detector.detect(scannerVideo);
                        const match = Array.isArray(codes)
                            ? codes.map((c) => extractInviteCode(c === null || c === void 0 ? void 0 : c.rawValue)).find(Boolean)
                            : '';
                        if (match) {
                            stopQrScanner();
                            if (inviteInput)
                                inviteInput.value = match;
                            if (options.hooks.user()) {
                                await requestInvite();
                            }
                            else {
                                setInviteStatus('Código QR leído. Inicia sesión con Google arriba y luego pulsa "Solicitar acceso a esta obra".');
                            }
                        }
                    }
                    catch {
                        // Ignorar errores transitorios de frame.
                    }
                    finally {
                        checking = false;
                    }
                }, 350);
            }
            catch {
                stopQrScanner();
                setInviteStatus('No se pudo abrir la cámara. Revisa los permisos o pega el enlace de invitación.');
            }
        }
        refreshBtn === null || refreshBtn === void 0 ? void 0 : refreshBtn.addEventListener('click', () => { void refresh(); });
        rosterBtn === null || rosterBtn === void 0 ? void 0 : rosterBtn.addEventListener('click', () => { void pullRoster(); });
        previewBtn === null || previewBtn === void 0 ? void 0 : previewBtn.addEventListener('click', () => { void previewAttendance(); });
        sendBtn === null || sendBtn === void 0 ? void 0 : sendBtn.addEventListener('click', () => { void sendAttendance(); });
        inviteBtn === null || inviteBtn === void 0 ? void 0 : inviteBtn.addEventListener('click', () => { void requestInvite(); });
        scanBtn === null || scanBtn === void 0 ? void 0 : scanBtn.addEventListener('click', () => { void startQrScanner(); });
        scanStopBtn === null || scanStopBtn === void 0 ? void 0 : scanStopBtn.addEventListener('click', () => { stopQrScanner(); });
        function changeProject() {
            revision++;
            expandDays(false);
            resetBatch();
            setStatus('');
            syncDisabled();
        }
        projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.addEventListener('change', changeProject);
        if (typeof options.hooks.subscribe === 'function') {
            options.hooks.subscribe(user => {
                const nextUid = (user === null || user === void 0 ? void 0 : user.uid) || null;
                if (nextUid !== currentUid) {
                    revision++;
                    currentUid = nextUid;
                    auditRetryAt = 0;
                    if (auditStatus)
                        auditStatus.textContent = '';
                    projects = [];
                    resetBatch();
                    renderProjects();
                    lastPreviewedCode = '';
                    if (nextUid) {
                        if (busy)
                            refreshAfterTask = true;
                        else
                            void refresh();
                    }
                    else {
                        setStatus(urlInvite
                            ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                            : 'Inicia sesión con Google para sincronizar tu obra.');
                    }
                }
            });
        }
        if (options.hooks.audit)
            (_c = d.defaultView) === null || _c === void 0 ? void 0 : _c.addEventListener('online', () => {
                if (projects.length)
                    void syncAudit(true);
                else if (options.hooks.user())
                    void refresh();
            });
        panel.hidden = false;
        currentUid = ((_d = options.hooks.user()) === null || _d === void 0 ? void 0 : _d.uid) || null;
        renderProjects();
        if (urlInvite && typeof options.hooks.openModal === 'function') {
            setTimeout(() => { var _a, _b; (_b = (_a = options.hooks).openModal) === null || _b === void 0 ? void 0 : _b.call(_a); }, 150);
        }
        if (currentUid) {
            void refresh();
        }
        else {
            setStatus(urlInvite
                ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                : 'Inicia sesión con Google para sincronizar tu obra.');
        }
        return { refresh, pullRoster, previewAttendance, sendAttendance, requestInvite, syncAudit, client };
    }
    return { DEFAULT_ENDPOINT, DEFAULT_ACCESS_ENDPOINT, extractInviteCode, sanitizeRosterForReview, createClient, prepareBatch, reuseSubmission, sendBatch, mount };
});
