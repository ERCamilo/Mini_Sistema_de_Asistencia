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
    function mount(options) {
        var _a;
        const d = options.document;
        const panel = d.getElementById('supabase-mini-panel');
        if (!panel)
            return null;
        const statusEl = d.getElementById('supabase-mini-status');
        const loginBtn = d.getElementById('supabase-mini-login');
        const workBlock = d.getElementById('supabase-mini-work');
        const projectSelect = d.getElementById('supabase-mini-project');
        const refreshBtn = d.getElementById('supabase-mini-refresh');
        const rosterBtn = d.getElementById('supabase-mini-roster');
        const dateInput = d.getElementById('supabase-mini-date');
        const sendBtn = d.getElementById('supabase-mini-send');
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
        let lastPreviewedCode = '';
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
        function setStatus(message) {
            if (statusEl)
                statusEl.textContent = message;
        }
        function setInviteStatus(message) {
            if (inviteStatusEl)
                inviteStatusEl.textContent = message;
        }
        function syncDisabled() {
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
            if (sendBtn)
                sendBtn.disabled = busy || !signedIn || !hasProject;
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
                setStatus('Consultando tus obras autorizadas...');
                const data = await client.me();
                projects = Array.isArray(data === null || data === void 0 ? void 0 : data.projects) ? data.projects : [];
                renderProjects();
                if (projects.length === 0) {
                    setStatus('Aún no tienes una obra asignada. Usa el enlace o código de invitación abajo.');
                }
                else {
                    setStatus(`${projects.length} obra(s) lista(s) para sincronizar.`);
                }
            });
            if (extractInviteCode((inviteInput === null || inviteInput === void 0 ? void 0 : inviteInput.value) || '')) {
                await previewPendingInvite();
            }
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
            if (!projectId)
                return;
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                setStatus('Consultando personal actualizado...');
                const data = await client.getRoster(projectId, (applied === null || applied === void 0 ? void 0 : applied.rosterVersion) || null);
                if ((data === null || data === void 0 ? void 0 : data.unchanged) === true) {
                    setStatus('El personal de esta obra ya está al día.');
                    return;
                }
                const cleanRoster = sanitizeRosterForReview(data, projectId);
                await options.hooks.review(cleanRoster);
                setStatus('Personal recibido. Revisa y aplica los cambios.');
            });
        }
        async function sendAttendance() {
            const projectId = (projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.value) || '';
            const workDate = (dateInput === null || dateInput === void 0 ? void 0 : dateInput.value) || '';
            if (!projectId)
                return;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
                setStatus('Elige una fecha válida antes de enviar.');
                return;
            }
            await runTask(async () => {
                var _a, _b, _c;
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                const rosterVersion = (applied === null || applied === void 0 ? void 0 : applied.rosterVersion) || 'unversioned';
                const deviceId = options.hooks.deviceId ? options.hooks.deviceId() : 'mini-web';
                setStatus('Preparando asistencia...');
                const payload = await options.hooks.build(projectId, rosterVersion, workDate, deviceId);
                if (!payload) {
                    setStatus('No hay asistencia registrada para esta fecha.');
                    return;
                }
                setStatus('Enviando asistencia...');
                const res = await client.submitAttendance(payload);
                if (res === null || res === void 0 ? void 0 : res.deduplicated) {
                    setStatus(`La asistencia del ${workDate} ya estaba registrada (${res.rowCount} filas).`);
                }
                else {
                    setStatus(`Asistencia del ${workDate} enviada (${(_c = (_a = res === null || res === void 0 ? void 0 : res.rowCount) !== null && _a !== void 0 ? _a : (_b = payload.rows) === null || _b === void 0 ? void 0 : _b.length) !== null && _c !== void 0 ? _c : 0} filas).`);
                }
            });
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
        sendBtn === null || sendBtn === void 0 ? void 0 : sendBtn.addEventListener('click', () => { void sendAttendance(); });
        inviteBtn === null || inviteBtn === void 0 ? void 0 : inviteBtn.addEventListener('click', () => { void requestInvite(); });
        scanBtn === null || scanBtn === void 0 ? void 0 : scanBtn.addEventListener('click', () => { void startQrScanner(); });
        scanStopBtn === null || scanStopBtn === void 0 ? void 0 : scanStopBtn.addEventListener('click', () => { stopQrScanner(); });
        projectSelect === null || projectSelect === void 0 ? void 0 : projectSelect.addEventListener('change', () => { syncDisabled(); });
        if (typeof options.hooks.subscribe === 'function') {
            options.hooks.subscribe(user => {
                const nextUid = (user === null || user === void 0 ? void 0 : user.uid) || null;
                if (nextUid !== currentUid) {
                    currentUid = nextUid;
                    lastPreviewedCode = '';
                    if (nextUid) {
                        void refresh();
                    }
                    else {
                        projects = [];
                        renderProjects();
                        setStatus(urlInvite
                            ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                            : 'Inicia sesión con Google para sincronizar tu obra.');
                    }
                }
            });
        }
        panel.hidden = false;
        currentUid = ((_a = options.hooks.user()) === null || _a === void 0 ? void 0 : _a.uid) || null;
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
        return { refresh, pullRoster, sendAttendance, requestInvite, client };
    }
    return { DEFAULT_ENDPOINT, DEFAULT_ACCESS_ENDPOINT, extractInviteCode, sanitizeRosterForReview, createClient, mount };
});
