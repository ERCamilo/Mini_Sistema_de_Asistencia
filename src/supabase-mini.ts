declare const MiniCloudField: {
    makeSendPreview(payload: AttExportSubmissionEnvelope): {
        present: number;
        unmarked: number;
        rows: Array<{ number: string; name: string; label: string }>;
    };
    batchFingerprint(payloads: AttExportSubmissionEnvelope[]): string;
};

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

    type Submission = AttExportSubmissionEnvelope;
    type Receipt = { submissionId: string; deduplicated?: boolean };
    type BatchItem = {
        payload: Submission;
        state: 'ready' | 'sending' | 'received' | 'duplicate' | 'failed';
        error: string;
    };

    interface MountHooks {
        user: () => AuthUser | null;
        subscribe?: (cb: (user: AuthUser | null) => void) => (() => void) | void;
        review: (roster: any, valid?: () => boolean) => Promise<void>;
        applied?: (projectId: string) => { rosterVersion?: string; generatedAt?: string } | null;
        build: (projectId: string, rosterVersion: string, workDate: string, deviceId: string) => Promise<Submission | null>;
        deviceId?: () => string;
        openModal?: () => void | Promise<void>;
        notice?: (message: string) => void;
        audit?: (uid: string, projectIds: string[], send: (project: string, events: MiniAuditEvent[]) => Promise<unknown>) =>
            Promise<{ accepted: number; pending: number; failed: boolean }>;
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
            appendAuditEvents: (saProjectId: string, events: MiniAuditEvent[], signal?: AbortSignal) =>
                request('append_audit_events', { sa_project_id: saProjectId, events }, signal),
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

    function prepareBatch(payloads: Array<Submission | null>): BatchItem[] {
        const batch: BatchItem[] = [];
        for (const payload of payloads) {
            if (payload?.rows.some(row => row.status === 'present')) {
                batch.push({ payload, state: 'ready', error: '' });
            }
        }
        return batch;
    }

    // The server deduplicates by UUID and a hash of the entire envelope, including capturedAt.
    async function reuseSubmission(payload: Submission, storage: Pick<Storage, 'getItem' | 'setItem'>): Promise<Submission> {
        const { submissionId, capturedAt, ...content } = payload;
        const key = 'mini-supabase-v1:' + JSON.stringify([payload.scope.ownerUid, payload.deviceId, payload.saProjectId, payload.workDate]);
        const bytes = new TextEncoder().encode(JSON.stringify(content));
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        function reserve() {
            const raw = storage.getItem(key);
            if (raw) {
                const saved = JSON.parse(raw);
                if (saved?.hash === hash && typeof saved.submissionId === 'string' && typeof saved.capturedAt === 'string') {
                    return { ...payload, submissionId: saved.submissionId, capturedAt: saved.capturedAt };
                }
            }
            storage.setItem(key, JSON.stringify({ hash, submissionId, capturedAt }));
            return payload;
        }
        return globalThis.navigator?.locks ? navigator.locks.request(key, reserve) : reserve();
    }

    function pending(item: BatchItem) {
        return item.state === 'ready' || item.state === 'failed';
    }

    async function sendBatch(
        batch: BatchItem[],
        submit: (payload: Submission) => Promise<Receipt>,
        options: {
            signal?: AbortSignal;
            update?: (item: BatchItem) => void;
            storage?: Pick<Storage, 'getItem' | 'setItem'>;
        } = {}
    ) {
        const { signal, update, storage } = options;
        for (const item of batch) {
            if (signal?.aborted) break;
            if (!pending(item)) continue;
            item.state = 'sending';
            item.error = '';
            update?.(item);
            try {
                if (storage) item.payload = await reuseSubmission(item.payload, storage);
                if (signal?.aborted) break;
                const result = await submit(item.payload);
                if (result?.submissionId !== item.payload.submissionId) {
                    throw new Error('Falta el comprobante de recepción. Reintenta el envío.');
                }
                item.state = result.deduplicated ? 'duplicate' : 'received';
            } catch (error) {
                item.state = 'failed';
                item.error = error instanceof Error ? error.message : 'No se pudo enviar.';
            }
            if (!signal?.aborted) update?.(item);
        }
    }

    function mount(options: MountOptions) {
        const d = options.document;
        const panel = d.getElementById('supabase-mini-panel');
        if (!panel) return null;

        const statusEl = d.getElementById('supabase-mini-status');
        const auditStatus = d.getElementById('supabase-mini-audit-status');
        const loginBtn = d.getElementById('supabase-mini-login') as HTMLButtonElement | null;
        const workBlock = d.getElementById('supabase-mini-work');
        const projectSelect = d.getElementById('supabase-mini-project') as HTMLSelectElement | null;
        const refreshBtn = d.getElementById('supabase-mini-refresh') as HTMLButtonElement | null;
        const rosterBtn = d.getElementById('supabase-mini-roster') as HTMLButtonElement | null;
        const dateInput = d.getElementById('supabase-mini-date') as HTMLInputElement | null;
        const sendBtn = d.getElementById('supabase-mini-send') as HTMLButtonElement | null;
        const previewBtn = d.getElementById('supabase-mini-preview') as HTMLButtonElement | null;
        const summary = d.getElementById('supabase-mini-summary');
        const results = d.getElementById('supabase-mini-results');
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
        let refreshAfterTask = false;
        let lastPreviewedCode = '';
        let batch: BatchItem[] = [];
        let batchScope = '';
        let sending: AbortController | undefined;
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
                const user = options.hooks.user();
                if (!user || typeof user.getIdToken !== 'function') throw createApiError('AUTH_REQUIRED', 401);
                const expectedUid = user.uid;
                const token = await user.getIdToken();
                if (!token || options.hooks.user()?.uid !== expectedUid) throw createApiError('AUTH_CHANGED', 401);
                return token;
            }
        });

        // A different channel from attendance submissions. An older server or
        // expired authorization keeps the audit queue without failing the usual send.
        async function syncAudit(force = false) {
            const actor = options.hooks.user();
            if (!options.hooks.audit || !actor || actor.uid !== currentUid || offline() ||
                !projects.length || (!force && Date.now() < auditRetryAt)) return;
            if (auditRunning) { auditRequested = true; return; }
            const uid = actor.uid;
            const expected = revision;
            auditRunning = true;
            const auditClient = createClient({
                endpoint: options.endpoint || DEFAULT_ENDPOINT,
                fetchImpl: options.fetchImpl,
                getIdToken: async () => {
                    if (options.hooks.user()?.uid !== uid) throw createApiError('AUTH_CHANGED');
                    const token = await actor.getIdToken();
                    if (!token || options.hooks.user()?.uid !== uid) throw createApiError('AUTH_CHANGED');
                    return token;
                }
            });
            try {
                const result = await options.hooks.audit(uid, projects.map(project => project.saProjectId), async (project, events) => {
                    if (options.hooks.user()?.uid !== uid) throw createApiError('AUTH_CHANGED');
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 20000);
                    try { return await auditClient.appendAuditEvents(project, events, controller.signal); }
                    finally { clearTimeout(timer); }
                });
                auditRetryAt = result.failed ? Date.now() + 5 * 60_000 : 0;
                if (auditStatus && expected === revision && options.hooks.user()?.uid === uid) {
                    auditStatus.textContent = result.pending ? 'Historial: ' + result.pending + ' cambio(s) pendiente(s) de enviar.' : '';
                }
            } catch {
                auditRetryAt = Date.now() + 5 * 60_000;
                if (auditStatus && expected === revision && options.hooks.user()?.uid === uid)
                    auditStatus.textContent = 'El historial sigue en Mini. Reintenta al actualizar la conexión.';
            } finally {
                auditRunning = false;
                if (auditRequested) {
                    auditRequested = false;
                    void syncAudit();
                }
            }
        }

        function setStatus(message: string) {
            if (statusEl) {
                delete statusEl.dataset.offline;
                statusEl.textContent = message;
            }
        }

        function setInviteStatus(message: string) {
            if (inviteStatusEl) inviteStatusEl.textContent = message;
        }

        const cloud = d.getElementById('mini-cloud') as HTMLButtonElement | null;
        const dialog = d.getElementById('mini-exchange') as HTMLDialogElement | null;
        const hint = d.getElementById('exchange-scope');
        const upload = d.getElementById('supabase-mini-upload') as HTMLButtonElement | null;
        const days = d.getElementById('exchange-days');
        const quickUpload = d.getElementById('exchange-upload') as HTMLButtonElement | null;
        const quickDownload = d.getElementById('exchange-download') as HTMLButtonElement | null;
        const connect = d.getElementById('exchange-connect');
        let revision = 0;
        let opening = false;
        const offline = () => d.defaultView?.navigator.onLine === false;

        function renderExchange() {
            if (!hint || !quickUpload || !quickDownload || !connect) return;
            const signed = options.hooks.user()?.uid === currentUid && !!currentUid;
            const project = signed && projects.find(p => p.saProjectId === projectSelect?.value);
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

        function expandDays(expanded: boolean) {
            if (days) days.hidden = !expanded;
            upload?.setAttribute('aria-expanded', String(expanded));
        }

        async function enterExchange(action?: HTMLButtonElement | null) {
            if (opening || !dialog?.open) return;
            const expected = revision;
            const project = projectSelect?.value;
            opening = true;
            dialog.close();
            try {
                await options.hooks.openModal?.();
                if (!panel?.isConnected || !panel.getClientRects().length) return;
                if (!action || expected !== revision || project !== projectSelect?.value ||
                    currentUid !== options.hooks.user()?.uid || offline() || busy || action.disabled) {
                    (loginBtn && !loginBtn.hidden ? loginBtn : projectSelect?.value ? projectSelect : inviteInput)?.focus();
                    panel.scrollIntoView({block:'start'});
                    return;
                }
                action.focus();
                if (action === upload) expandDays(false);
                action.click();
            } catch {
                setStatus('No se pudo abrir el intercambio. Vuelve a Conexiones.');
                dialog.showModal();
                if (hint) hint.textContent = 'No se pudo abrir Conexiones. Intenta de nuevo.';
            } finally {
                opening = false;
            }
        }

        if (cloud && dialog) {
            cloud.hidden = false;
            cloud.addEventListener('click', () => {
                if (opening || dialog.open) return;
                renderExchange();
                dialog.showModal();
            });
            quickUpload?.addEventListener('click', () => void enterExchange(upload));
            quickDownload?.addEventListener('click', () => void enterExchange(rosterBtn));
            connect?.addEventListener('click', () => void enterExchange());
            d.defaultView?.addEventListener('online', syncDisabled);
            d.defaultView?.addEventListener('offline', syncDisabled);
        }
        upload?.addEventListener('click', () => {
            if (days && !days.hidden) {
                expandDays(false);
                return;
            }
            expandDays(true);
            dayPicker?.host.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
            days?.scrollIntoView({block:'nearest'});
        });

        function syncDisabled() {
            renderExchange();
            if (statusEl && offline() && !busy && !statusEl.textContent) {
                statusEl.textContent = 'Sin conexión. Puedes revisar los días sin enviarlos.';
                statusEl.dataset.offline = 'true';
            } else if (statusEl?.dataset.offline && !offline()) {
                setStatus('');
            }
            if (upload) upload.disabled = busy || !projectSelect?.value || !options.hooks.user();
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
            const locked = busy || !signedIn || !hasProject;
            dayPicker?.setDisabled(locked);
            if (previewBtn) {
                previewBtn.disabled = locked || !!dayPicker?.host.querySelector('[data-error]');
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
            if (prev !== projectSelect.value) changeProject();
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
                if (refreshAfterTask) {
                    refreshAfterTask = false;
                    void refresh();
                }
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
                const initialRevision = revision;
                const data = await client.me();
                if (initialRevision !== revision || user.uid !== options.hooks.user()?.uid) return;
                projects = Array.isArray(data?.projects) ? data.projects : [];
                renderProjects();
                if (projects.length === 0) {
                    setStatus('Aún no tienes una obra asignada. Usa el enlace o código de invitación abajo.');
                } else {
                    setStatus('');
                }
            });
            if (extractInviteCode(inviteInput?.value || '')) {
                await previewPendingInvite();
            }
            void syncAudit(true);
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
            if (!projectId || busy || !currentUid) return;
            if (offline()) return setStatus('Sin conexión. Vuelve a intentar cuando tengas internet.');
            const expected = revision;
            const valid = () => expected === revision && currentUid === options.hooks.user()?.uid && projectId === projectSelect?.value;
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                setStatus('Consultando personal actualizado...');
                const data = await client.getRoster(projectId, applied?.rosterVersion || null);
                if (!valid()) return;
                if (data?.saProjectId && data.saProjectId !== projectId) throw createApiError('PAYLOAD_INVALIDO');
                if (data?.unchanged === true) {
                    setStatus('El personal de esta obra ya está al día.');
                    return;
                }
                const cleanRoster = sanitizeRosterForReview(data, projectId);
                await options.hooks.review(cleanRoster, valid);
                if (valid()) setStatus('Personal recibido. Revisa y aplica los cambios.');
            }, message => { if (valid()) setStatus(message); });
        }

        function resetBatch() {
            sending?.abort();
            sending = undefined;
            batch = [];
            batchScope = '';
            results?.replaceChildren();
            if (summary) summary.textContent = '';
            syncDisabled();
        }

        function scope() {
            return JSON.stringify([revision, options.hooks.user()?.uid, projectSelect?.value, dayPicker?.dates()]);
        }

        async function buildDays(dates: string[]) {
            const projectId = projectSelect?.value;
            const uid = options.hooks.user()?.uid;
            if (!uid || !projectId) throw createApiError('AUTH_REQUIRED');
            const version = options.hooks.applied?.(projectId)?.rosterVersion || 'unversioned';
            const device = options.hooks.deviceId?.() || 'mini-web';
            const payloads = [];
            for (const date of dates) {
                const payload = await options.hooks.build(projectId, version, date, device);
                if (options.hooks.user()?.uid !== uid || projectSelect?.value !== projectId) throw createApiError('AUTH_CHANGED');
                if (payload && (payload.workDate !== date || payload.saProjectId !== projectId || payload.scope.ownerUid !== uid)) {
                    throw createApiError('PAYLOAD_INVALIDO');
                }
                payloads.push(payload);
            }
            return prepareBatch(payloads);
        }

        function showPreview(dates: string[]) {
            if (!results || !summary) return;
            results.replaceChildren();
            const empty = dates.filter(date => !batch.some(item => item.payload.workDate === date));
            if (!batch.length) {
                summary.textContent = 'No hay asistencia registrada en las fechas seleccionadas.';
                return;
            }
            const project = projectSelect?.selectedOptions[0]?.textContent;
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
            if (!dayPicker) return;
            await runTask(async () => {
                resetBatch();
                const dates = dayPicker.dates();
                const selected = scope();
                const prepared = await buildDays(dates);
                if (scope() !== selected) return;
                batch = prepared;
                batchScope = selected;
                showPreview(dates);
            }, message => {
                resetBatch();
                if (summary) summary.textContent = message;
            });
        }

        function showProgress(item: BatchItem) {
            const result = d.getElementById('supabase-result-' + item.payload.workDate);
            if (!result || !summary) return;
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
            if (!dayPicker || !batch.some(pending)) return;
            if (offline()) {
                if (summary) summary.textContent = 'Sin conexión. Conservamos la selección para que puedas reintentar.';
                return;
            }
            await runTask(async () => {
                if (scope() !== batchScope) {
                    resetBatch();
                    throw new Error('Revisa la obra y las fechas antes de enviar.');
                }
                const dates = dayPicker.dates();
                const current = await buildDays(dates);
                const fingerprint = (items: BatchItem[]) => MiniCloudField.batchFingerprint(items.map(item => item.payload));
                if (scope() !== batchScope) return;
                if (fingerprint(current) !== fingerprint(batch)) {
                    resetBatch();
                    throw new Error('La asistencia cambió. Vuelve a revisarla antes de enviar.');
                }
                const controller = new AbortController();
                sending = controller;
                syncDisabled();
                try {
                    await sendBatch(batch, async payload => {
                        if (scope() !== batchScope) throw createApiError('AUTH_CHANGED');
                        const request = new AbortController();
                        const abort = () => request.abort();
                        const timer = setTimeout(abort, 20000);
                        controller.signal.addEventListener('abort', abort, { once: true });
                        try {
                            return await client.submitAttendance({ ...payload }, null, request.signal);
                        } catch (error) {
                            if (request.signal.aborted) throw new Error('Se agotó el tiempo de espera. Reintenta esta fecha.');
                            throw error;
                        } finally {
                            clearTimeout(timer);
                            controller.signal.removeEventListener('abort', abort);
                        }
                    }, { signal: controller.signal, update: showProgress, storage: localStorage });
                    if (scope() === batchScope && batch.length && batch.every(day => day.state === 'received' || day.state === 'duplicate')) {
                        options.hooks.notice?.('Asistencia recibida en Revisiones');
                    }
                } finally {
                    sending = undefined;
                }
            }, message => { if (summary) summary.textContent = message; });
            void syncAudit(true);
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
        previewBtn?.addEventListener('click', () => { void previewAttendance(); });
        sendBtn?.addEventListener('click', () => { void sendAttendance(); });
        inviteBtn?.addEventListener('click', () => { void requestInvite(); });
        scanBtn?.addEventListener('click', () => { void startQrScanner(); });
        scanStopBtn?.addEventListener('click', () => { stopQrScanner(); });
        function changeProject() {
            revision++;
            expandDays(false);
            resetBatch();
            setStatus('');
            syncDisabled();
        }
        projectSelect?.addEventListener('change', changeProject);

        if (typeof options.hooks.subscribe === 'function') {
            options.hooks.subscribe(user => {
                const nextUid = user?.uid || null;
                if (nextUid !== currentUid) {
                    revision++;
                    currentUid = nextUid;
                    auditRetryAt = 0;
                    if (auditStatus) auditStatus.textContent = '';
                    projects = [];
                    resetBatch();
                    renderProjects();
                    lastPreviewedCode = '';
                    if (nextUid) {
                        if (busy) refreshAfterTask = true;
                        else void refresh();
                    } else {
                        setStatus(urlInvite
                            ? 'Tienes una invitación lista. Inicia sesión con Google arriba para unirte a la obra.'
                            : 'Inicia sesión con Google para sincronizar tu obra.');
                    }
                }
            });
        }

        if (options.hooks.audit) d.defaultView?.addEventListener('online', () => {
            if (projects.length) void syncAudit(true);
            else if (options.hooks.user()) void refresh();
        });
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

        return { refresh, pullRoster, previewAttendance, sendAttendance, requestInvite, syncAudit, client };
    }

    return { DEFAULT_ENDPOINT, DEFAULT_ACCESS_ENDPOINT, extractInviteCode, sanitizeRosterForReview, createClient, prepareBatch, reuseSubmission, sendBatch, mount };
});
