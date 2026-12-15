(function exposeSupabaseMini(root: any, factory: () => any) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.MiniSupabaseSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DEFAULT_ENDPOINT = 'https://odokvayemjbrjgkhbtqj.supabase.co/functions/v1/mini-api';
    const DEFAULT_ACCESS_ENDPOINT = 'https://odokvayemjbrjgkhbtqj.supabase.co/functions/v1/acceso-api';
    const UUID_V4_RE = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

    const ERROR_MESSAGES: Record<string, string> = {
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

    interface AuthUser {
        uid: string;
        email?: string | null;
        displayName?: string | null;
        getIdToken: () => Promise<string>;
    }

    interface ClientOptions {
        endpoint?: string;
        accessEndpoint?: string;
        getIdToken: () => Promise<string>;
        fetchImpl?: typeof fetch;
    }

    interface MountHooks {
        user: () => AuthUser | null;
        subscribe?: (cb: (user: AuthUser | null) => void) => (() => void) | void;
        review: (roster: any) => Promise<void>;
        applied?: (projectId: string) => { rosterVersion?: string; generatedAt?: string } | null;
        build: (projectId: string, rosterVersion: string, workDate: string, deviceId: string) => Promise<any>;
        deviceId?: () => string;
        openModal?: () => void;
    }

    interface MountOptions {
        document: Document;
        endpoint?: string;
        accessEndpoint?: string;
        fetchImpl?: typeof fetch;
        hooks: MountHooks;
    }

    function createApiError(code: string, status = 0): Error & { code: string; status: number } {
        const message = ERROR_MESSAGES[code] || `No se pudo completar la operación (${code}).`;
        const err = new Error(message) as Error & { code: string; status: number };
        err.code = code;
        err.status = status;
        return err;
    }

    function extractInviteCode(raw: string | null | undefined): string {
        const text = String(raw || '').trim();
        if (!text) return '';
        const match = UUID_V4_RE.exec(text);
        return match ? match[0].toLowerCase() : '';
    }

    function createClient(options: ClientOptions) {
        const endpoint = String(options.endpoint || DEFAULT_ENDPOINT).trim();
        const accessEndpoint = String(options.accessEndpoint || DEFAULT_ACCESS_ENDPOINT).trim();
        const rawFetch = options.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);
        const fetchFn = typeof rawFetch === 'function' ? rawFetch.bind(globalThis) : undefined;

        async function postTo(url: string, action: string, params: Record<string, unknown> = {}, signal?: AbortSignal): Promise<any> {
            if (!url || !fetchFn) throw createApiError('NO_DISPONIBLE', 0);
            const idToken = await options.getIdToken();
            if (!idToken) throw createApiError('AUTH_REQUIRED', 401);

            let response: Response;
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
            } catch (error: any) {
                if (error && error.name === 'AbortError') throw error;
                throw new Error('No se pudo conectar. Revisa tu conexión a internet e intenta de nuevo.');
            }

            let payload: any = null;
            try { payload = await response.json(); } catch { payload = null; }

            if (!response.ok || !payload || payload.ok !== true) {
                const code = typeof payload?.error === 'string' ? payload.error : 'NO_DISPONIBLE';
                throw createApiError(code, response.status);
            }
            return payload.data;
        }

        const request = (action: string, params: Record<string, unknown> = {}, signal?: AbortSignal) =>
            postTo(endpoint, action, params, signal);

        return {
            request,
            me: (signal?: AbortSignal) => request('me', {}, signal),
            getRoster: (saProjectId: string, knownVersion?: string | null, signal?: AbortSignal) => {
                const body: Record<string, unknown> = { sa_project_id: saProjectId };
                if (knownVersion) body.known_version = knownVersion;
                return request('get_roster', body, signal);
            },
            submitAttendance: (payload: Record<string, unknown>, bodyHash?: string | null, signal?: AbortSignal) => {
                const body: Record<string, unknown> = { payload };
                if (bodyHash) body.body_hash = bodyHash;
                return request('submit_attendance', body, signal);
            },
            listSubmissions: (saProjectId: string, desde?: string | null, hasta?: string | null, signal?: AbortSignal) => {
                const body: Record<string, unknown> = { sa_project_id: saProjectId };
                if (desde) body.desde = desde;
                if (hasta) body.hasta = hasta;
                return request('list_submissions', body, signal);
            },
            requestInviteAccess: (codigo: string, enviar = true, signal?: AbortSignal) => {
                const cleanCode = extractInviteCode(codigo);
                if (!cleanCode) throw createApiError('CODIGO_INVALIDO', 422);
                return postTo(accessEndpoint, 'request_access', {
                    codigo: cleanCode,
                    destino: 'mini',
                    enviar: Boolean(enviar)
                }, signal);
            }
        };
    }

    function todayLocalIso(): string {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }

    function readInviteCodeFromUrl(): string {
        try {
            const search = typeof globalThis.location !== 'undefined' ? globalThis.location.search : '';
            if (!search) return '';
            const params = new URLSearchParams(search);
            return extractInviteCode(params.get('miniInvite') || params.get('invite') || '');
        } catch {
            return '';
        }
    }

    function clearInviteFromUrl() {
        try {
            if (typeof globalThis.location === 'undefined' || typeof globalThis.history?.replaceState !== 'function') return;
            const url = new URL(globalThis.location.href);
            if (!url.searchParams.has('miniInvite') && !url.searchParams.has('invite')) return;
            url.searchParams.delete('miniInvite');
            url.searchParams.delete('invite');
            globalThis.history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch {
            // Ignorar entornos sin History API.
        }
    }

    function normalizeIsoInstant(raw: unknown): string {
        if (typeof raw === 'string' && raw.trim()) {
            const parsed = new Date(raw.trim());
            if (!Number.isNaN(parsed.getTime())) {
                return parsed.toISOString();
            }
        }
        return new Date().toISOString();
    }

    function sanitizePositions(raw: unknown): Array<{ name: string; id?: string }> | null {
        if (!Array.isArray(raw)) return null;
        const result: Array<{ name: string; id?: string }> = [];
        const seen = new Set<string>();
        for (const item of raw) {
            if (result.length >= 3) break;
            let name = '';
            let id = '';
            if (typeof item === 'string') {
                name = item.trim();
            } else if (item && typeof item === 'object') {
                name = String((item as any).name ?? '').trim();
                const rawId = (item as any).id ?? (item as any).saPositionId;
                if (typeof rawId === 'string' && rawId.trim()) id = rawId.trim();
            }
            if (!name) continue;
            const dedupeKey = name.toLowerCase();
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            result.push(id ? { id, name } : { name });
        }
        return result;
    }

    function sanitizeRosterForReview(data: any, fallbackProjectId: string) {
        const rawVersion = data?.version;
        if (rawVersion !== undefined && rawVersion !== null && rawVersion !== '' && rawVersion !== 1 && String(rawVersion).trim() !== '1') {
            throw createApiError('PAYLOAD_INVALIDO', 422);
        }
        const employees = (Array.isArray(data?.employees) ? data.employees : []).map((row: any) => {
            const clean: Record<string, unknown> = {
                saEmployeeId: String(row?.saEmployeeId ?? '').trim(),
                number: String(row?.number ?? '').trim(),
                name: String(row?.name ?? '').trim()
            };
            if (typeof row?.saProjectId === 'string' && row.saProjectId.trim()) {
                clean.saProjectId = row.saProjectId.trim();
            }
            if (typeof row?.position === 'string') {
                const trimmedPosition = row.position.trim();
                if (trimmedPosition !== '' || row.position === '') {
                    clean.position = trimmedPosition;
                }
            }
            const positions = sanitizePositions(row?.positions);
            if (positions !== null) {
                clean.positions = positions;
            }
            if (row && Object.prototype.hasOwnProperty.call(row, 'sueldo')) {
                const rawSueldo = row.sueldo;
                if (typeof rawSueldo === 'string' || (typeof rawSueldo === 'number' && Number.isFinite(rawSueldo))) {
                    clean.sueldo = String(rawSueldo).trim();
                }
            }
            if (typeof row?.paused === 'boolean') {
                clean.paused = row.paused;
            }
            return clean;
        });
        const roster: Record<string, unknown> = {
            schema: 'sa-roster/v1',
            version: 1,
            saProjectId: String(data?.saProjectId || fallbackProjectId).trim(),
            generatedAt: normalizeIsoInstant(data?.generatedAt),
            employees
        };
        if (typeof data?.rosterVersion === 'string' && data.rosterVersion.trim()) {
            roster.rosterVersion = data.rosterVersion.trim();
        } else if (typeof data?.rosterVersion === 'number' && Number.isFinite(data.rosterVersion)) {
            roster.rosterVersion = String(data.rosterVersion);
        }
        return roster;
    }

    function mount(options: MountOptions) {
        const d = options.document;
        const panel = d.getElementById('supabase-mini-panel');
        if (!panel) return null;

        const statusEl = d.getElementById('supabase-mini-status');
        const loginBtn = d.getElementById('supabase-mini-login') as HTMLButtonElement | null;
        const workBlock = d.getElementById('supabase-mini-work');
        const projectSelect = d.getElementById('supabase-mini-project') as HTMLSelectElement | null;
        const refreshBtn = d.getElementById('supabase-mini-refresh') as HTMLButtonElement | null;
        const rosterBtn = d.getElementById('supabase-mini-roster') as HTMLButtonElement | null;
        const dateInput = d.getElementById('supabase-mini-date') as HTMLInputElement | null;
        const sendBtn = d.getElementById('supabase-mini-send') as HTMLButtonElement | null;
        const inviteDetails = d.getElementById('supabase-mini-invite-details') as HTMLDetailsElement | null;
        const scanBtn = d.getElementById('supabase-mini-scan-btn') as HTMLButtonElement | null;
        const scannerBox = d.getElementById('supabase-mini-scanner') as HTMLElement | null;
        const scannerVideo = d.getElementById('supabase-mini-scanner-video') as HTMLVideoElement | null;
        const scanStopBtn = d.getElementById('supabase-mini-scan-stop') as HTMLButtonElement | null;
        const inviteInput = d.getElementById('supabase-mini-invite-input') as HTMLInputElement | null;
        const inviteBtn = d.getElementById('supabase-mini-invite-btn') as HTMLButtonElement | null;
        const inviteStatusEl = d.getElementById('supabase-mini-invite-status');

        if (dateInput && !dateInput.value) dateInput.value = todayLocalIso();

        const urlInvite = readInviteCodeFromUrl();
        if (inviteInput && urlInvite && !inviteInput.value) {
            inviteInput.value = urlInvite;
        }
        if (inviteDetails && urlInvite) {
            inviteDetails.open = true;
        }

        let projects: Array<{ saProjectId: string; nombre?: string | null; operatorName?: string | null }> = [];
        let busy = false;
        let currentUid: string | null = null;
        let lastPreviewedCode = '';

        const client = createClient({
            endpoint: options.endpoint || DEFAULT_ENDPOINT,
            accessEndpoint: options.accessEndpoint || DEFAULT_ACCESS_ENDPOINT,
            fetchImpl: options.fetchImpl,
            getIdToken: async () => {
                const user = options.hooks.user();
                if (!user || typeof user.getIdToken !== 'function') throw createApiError('AUTH_REQUIRED', 401);
                const expectedUid = user.uid;
                const token = await user.getIdToken();
                if (!token || options.hooks.user()?.uid !== expectedUid) throw createApiError('AUTH_CHANGED', 401);
                return token;
            }
        });

        function setStatus(message: string) {
            if (statusEl) statusEl.textContent = message;
        }

        function setInviteStatus(message: string) {
            if (inviteStatusEl) inviteStatusEl.textContent = message;
        }

        function syncDisabled() {
            const signedIn = Boolean(options.hooks.user());
            const hasProject = Boolean(projectSelect && projectSelect.value);
            if (loginBtn) {
                loginBtn.hidden = signedIn;
                loginBtn.disabled = busy;
            }
            if (workBlock) workBlock.hidden = !signedIn || projects.length === 0;
            if (refreshBtn) refreshBtn.disabled = busy || !signedIn;
            if (projectSelect) projectSelect.disabled = busy || !signedIn || projects.length === 0;
            if (rosterBtn) rosterBtn.disabled = busy || !signedIn || !hasProject;
            if (sendBtn) sendBtn.disabled = busy || !signedIn || !hasProject;
            if (inviteInput) inviteInput.disabled = busy;
            if (inviteBtn) inviteBtn.disabled = busy || !signedIn;
        }

        loginBtn?.addEventListener('click', () => {
            (d.getElementById('firebase-link-login') as HTMLButtonElement | null)?.click();
        });

        function renderProjects() {
            if (!projectSelect) return;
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

        async function runTask(fn: () => Promise<void>, onError: (msg: string) => void = setStatus) {
            if (busy) return;
            busy = true;
            syncDisabled();
            try {
                await fn();
            } catch (error: any) {
                onError(error?.message || 'Ocurrió un error al conectar.');
            } finally {
                busy = false;
                syncDisabled();
            }
        }

        async function previewPendingInvite() {
            const code = extractInviteCode(inviteInput?.value || '');
            if (!code || !options.hooks.user() || code === lastPreviewedCode) return;
            lastPreviewedCode = code;
            let approved = false;
            await runTask(async () => {
                setInviteStatus('Verificando enlace de invitación...');
                const res = await client.requestInviteAccess(code, false);
                const obra = res?.obra || 'esta obra';
                if (res?.estado === 'aprobada') {
                    approved = true;
                    if (inviteInput) inviteInput.value = '';
                    clearInviteFromUrl();
                    setInviteStatus(`Ya tienes acceso aprobado a ${obra}.`);
                } else if (res?.estado === 'pendiente') {
                    setInviteStatus(`Tu solicitud para ${obra} está pendiente. Pide al administrador que la apruebe.`);
                } else if (res?.estado === 'sin_solicitud') {
                    setInviteStatus(`Invitación lista para ${obra}. Pulsa "Solicitar acceso a esta obra".`);
                } else if (res?.estado === 'rechazada' || res?.estado === 'revocada') {
                    setInviteStatus(`La solicitud para ${obra} fue ${res.estado}. Pide un enlace nuevo.`);
                }
            }, setInviteStatus);
            if (approved) await refresh();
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
                projects = Array.isArray(data?.projects) ? data.projects : [];
                renderProjects();
                if (projects.length === 0) {
                    setStatus('Aún no tienes una obra asignada. Usa el enlace o código de invitación abajo.');
                } else {
                    setStatus(`${projects.length} obra(s) lista(s) para sincronizar.`);
                }
            });
            if (extractInviteCode(inviteInput?.value || '')) {
                await previewPendingInvite();
            }
        }

        async function requestInvite() {
            const code = extractInviteCode(inviteInput?.value || '');
            if (!code) {
                setInviteStatus('Pega un enlace o código de invitación válido.');
                return;
            }
            let approved = false;
            await runTask(async () => {
                setInviteStatus('Enviando solicitud de acceso...');
                const res = await client.requestInviteAccess(code, true);
                const obra = res?.obra || 'la obra';
                if (res?.estado === 'aprobada') {
                    approved = true;
                    if (inviteInput) inviteInput.value = '';
                    clearInviteFromUrl();
                    setInviteStatus(`Acceso aprobado para ${obra}. Actualizando tus obras...`);
                } else if (res?.estado === 'pendiente') {
                    setInviteStatus(`Solicitud enviada para ${obra}. Pide al administrador que la apruebe en Revisiones.`);
                } else if (res?.estado === 'rechazada' || res?.estado === 'revocada') {
                    setInviteStatus(`La solicitud para ${obra} fue ${res.estado}. Pide un enlace nuevo al administrador.`);
                } else {
                    setInviteStatus(`Estado de solicitud para ${obra}: ${res?.estado || 'registrada'}.`);
                }
            }, setInviteStatus);

            if (approved) {
                await refresh();
            }
        }

        async function pullRoster() {
            const projectId = projectSelect?.value || '';
            if (!projectId) return;
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                setStatus('Consultando personal actualizado...');
                const data = await client.getRoster(projectId, applied?.rosterVersion || null);
                if (data?.unchanged === true) {
                    setStatus('El personal de esta obra ya está al día.');
                    return;
                }
                const cleanRoster = sanitizeRosterForReview(data, projectId);
                await options.hooks.review(cleanRoster);
                setStatus('Personal recibido. Revisa y aplica los cambios.');
            });
        }

        async function sendAttendance() {
            const projectId = projectSelect?.value || '';
            const workDate = dateInput?.value || '';
            if (!projectId) return;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) {
                setStatus('Elige una fecha válida antes de enviar.');
                return;
            }
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                const rosterVersion = applied?.rosterVersion || 'unversioned';
                const deviceId = options.hooks.deviceId ? options.hooks.deviceId() : 'mini-web';
                setStatus('Preparando asistencia...');
                const payload = await options.hooks.build(projectId, rosterVersion, workDate, deviceId);
                if (!payload) {
                    setStatus('No hay asistencia registrada para esta fecha.');
                    return;
                }
                setStatus('Enviando asistencia...');
                const res = await client.submitAttendance(payload);
                if (res?.deduplicated) {
                    setStatus(`La asistencia del ${workDate} ya estaba registrada (${res.rowCount} filas).`);
                } else {
                    setStatus(`Asistencia del ${workDate} enviada (${res?.rowCount ?? payload.rows?.length ?? 0} filas).`);
                }
            });
        }

        let scanStream: MediaStream | null = null;
        let scanTimer: number | null = null;

        function stopQrScanner() {
            if (scanTimer !== null) {
                clearInterval(scanTimer);
                scanTimer = null;
            }
            if (scanStream) {
                scanStream.getTracks().forEach(t => t.stop());
                scanStream = null;
            }
            if (scannerVideo) scannerVideo.srcObject = null;
            if (scannerBox) scannerBox.hidden = true;
            if (scanBtn) scanBtn.hidden = false;
        }

        async function startQrScanner() {
            const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
            const Detector = (globalThis as any).BarcodeDetector;
            if (!mediaDevices?.getUserMedia || typeof Detector !== 'function') {
                setInviteStatus('Este navegador no permite escanear QR aquí. Escanea el QR con la cámara de tu teléfono o pega el enlace abajo.');
                return;
            }
            if (!scannerVideo || !scannerBox) return;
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
                if (scanBtn) scanBtn.hidden = true;
                setInviteStatus('Apunta la cámara al código QR de Revisiones.');

                const detector = new Detector({ formats: ['qr_code'] });
                let checking = false;
                scanTimer = setInterval(async () => {
                    if (checking || !scannerVideo || scannerVideo.readyState < 2) return;
                    checking = true;
                    try {
                        const codes = await detector.detect(scannerVideo);
                        const match = Array.isArray(codes)
                            ? codes.map((c: any) => extractInviteCode(c?.rawValue)).find(Boolean)
                            : '';
                        if (match) {
                            stopQrScanner();
                            if (inviteInput) inviteInput.value = match;
                            if (options.hooks.user()) {
                                await requestInvite();
                            } else {
                                setInviteStatus('Código QR leído. Inicia sesión con Google arriba y luego pulsa "Solicitar acceso a esta obra".');
                            }
                        }
                    } catch {
                        // Ignorar errores transitorios de frame.
                    } finally {
                        checking = false;
                    }
                }, 350) as unknown as number;
            } catch {
                stopQrScanner();
                setInviteStatus('No se pudo abrir la cámara. Revisa los permisos o pega el enlace de invitación.');
            }
        }

        refreshBtn?.addEventListener('click', () => { void refresh(); });
        rosterBtn?.addEventListener('click', () => { void pullRoster(); });
        sendBtn?.addEventListener('click', () => { void sendAttendance(); });
        inviteBtn?.addEventListener('click', () => { void requestInvite(); });
        scanBtn?.addEventListener('click', () => { void startQrScanner(); });
        scanStopBtn?.addEventListener('click', () => { stopQrScanner(); });
        projectSelect?.addEventListener('change', () => { syncDisabled(); });

        if (typeof options.hooks.subscribe === 'function') {
            options.hooks.subscribe(user => {
                const nextUid = user?.uid || null;
                if (nextUid !== currentUid) {
                    currentUid = nextUid;
                    lastPreviewedCode = '';
                    if (nextUid) {
                        void refresh();
                    } else {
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
        currentUid = options.hooks.user()?.uid || null;
        renderProjects();
        if (urlInvite && typeof options.hooks.openModal === 'function') {
            setTimeout(() => { options.hooks.openModal?.(); }, 150);
        }
        if (currentUid) {
            void refresh();
        } else {
            setStatus(urlInvite
                ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                : 'Inicia sesión con Google para sincronizar tu obra.');
        }

        return { refresh, pullRoster, sendAttendance, requestInvite, client };
    }

    return { DEFAULT_ENDPOINT, DEFAULT_ACCESS_ENDPOINT, extractInviteCode, sanitizeRosterForReview, createClient, mount };
});
