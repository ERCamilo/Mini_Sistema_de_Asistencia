(function exposeSupabaseMini(root: any, factory: () => any) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.MiniSupabaseSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DEFAULT_ENDPOINT = 'https://odokvayemjbrjgkhbtqj.supabase.co/functions/v1/mini-api';

    const ERROR_MESSAGES: Record<string, string> = {
        AUTH_REQUIRED: 'Inicia sesión con Google para conectar con Supabase.',
        AUTH_CHANGED: 'La cuenta cambió durante la operación. Intenta de nuevo.',
        NO_AUTORIZADO: 'Tu cuenta aún no tiene alta como encargado de Mini en esta obra. Pide al administrador que te dé de alta en SA.',
        PERIODO_CERRADO: 'Esa fecha pertenece a un periodo cerrado en SA.',
        SUBMISSION_CONFLICT: 'Ya existe un envío distinto con el mismo identificador. Prepara un nuevo envío.',
        PAYLOAD_INVALIDO: 'Los datos de asistencia no tienen un formato válido.',
        NO_DISPONIBLE: 'El servidor de Supabase no está disponible en este momento.'
    };

    interface AuthUser {
        uid: string;
        email?: string | null;
        displayName?: string | null;
        getIdToken: () => Promise<string>;
    }

    interface ClientOptions {
        endpoint?: string;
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
    }

    interface MountOptions {
        document: Document;
        endpoint?: string;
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

    function createClient(options: ClientOptions) {
        const endpoint = String(options.endpoint || DEFAULT_ENDPOINT).trim();
        const rawFetch = options.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : undefined);
        const fetchFn = typeof rawFetch === 'function' ? rawFetch.bind(globalThis) : undefined;

        async function request(action: string, params: Record<string, unknown> = {}, signal?: AbortSignal): Promise<any> {
            if (!endpoint || !fetchFn) throw createApiError('NO_DISPONIBLE', 0);
            const idToken = await options.getIdToken();
            if (!idToken) throw createApiError('AUTH_REQUIRED', 401);

            let response: Response;
            try {
                response = await fetchFn(endpoint, {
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
                throw new Error('No se pudo conectar con Supabase. Revisa tu conexión e intenta de nuevo.');
            }

            let payload: any = null;
            try { payload = await response.json(); } catch { payload = null; }

            if (!response.ok || !payload || payload.ok !== true) {
                const code = typeof payload?.error === 'string' ? payload.error : 'NO_DISPONIBLE';
                throw createApiError(code, response.status);
            }
            return payload.data;
        }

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
            }
        };
    }

    function todayLocalIso(): string {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }

    function mount(options: MountOptions) {
        const d = options.document;
        const panel = d.getElementById('supabase-mini-panel');
        if (!panel) return null;

        const statusEl = d.getElementById('supabase-mini-status');
        const projectSelect = d.getElementById('supabase-mini-project') as HTMLSelectElement | null;
        const refreshBtn = d.getElementById('supabase-mini-refresh') as HTMLButtonElement | null;
        const rosterBtn = d.getElementById('supabase-mini-roster') as HTMLButtonElement | null;
        const dateInput = d.getElementById('supabase-mini-date') as HTMLInputElement | null;
        const sendBtn = d.getElementById('supabase-mini-send') as HTMLButtonElement | null;

        if (dateInput && !dateInput.value) dateInput.value = todayLocalIso();

        let projects: Array<{ saProjectId: string; nombre?: string | null; operatorName?: string | null }> = [];
        let busy = false;
        let currentUid: string | null = null;

        const client = createClient({
            endpoint: options.endpoint || DEFAULT_ENDPOINT,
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

        function syncDisabled() {
            const signedIn = Boolean(options.hooks.user());
            const hasProject = Boolean(projectSelect && projectSelect.value);
            if (refreshBtn) refreshBtn.disabled = busy || !signedIn;
            if (projectSelect) projectSelect.disabled = busy || !signedIn || projects.length === 0;
            if (rosterBtn) rosterBtn.disabled = busy || !signedIn || !hasProject;
            if (sendBtn) sendBtn.disabled = busy || !signedIn || !hasProject;
        }

        function renderProjects() {
            if (!projectSelect) return;
            const prev = projectSelect.value;
            projectSelect.innerHTML = '';
            for (const p of projects) {
                const opt = d.createElement('option');
                opt.value = p.saProjectId;
                opt.textContent = p.nombre ? `${p.nombre} (${p.saProjectId})` : p.saProjectId;
                projectSelect.appendChild(opt);
            }
            if (prev && projects.some(p => p.saProjectId === prev)) {
                projectSelect.value = prev;
            }
            syncDisabled();
        }

        async function runTask(fn: () => Promise<void>) {
            if (busy) return;
            busy = true;
            syncDisabled();
            try {
                await fn();
            } catch (error: any) {
                setStatus(error?.message || 'Ocurrió un error al comunicar con Supabase.');
            } finally {
                busy = false;
                syncDisabled();
            }
        }

        async function refresh() {
            const user = options.hooks.user();
            if (!user) {
                projects = [];
                renderProjects();
                setStatus('Inicia sesión con Google para consultar tus obras en Supabase.');
                return;
            }
            await runTask(async () => {
                setStatus('Consultando obras autorizadas en Supabase...');
                const data = await client.me();
                projects = Array.isArray(data?.projects) ? data.projects : [];
                renderProjects();
                if (projects.length === 0) {
                    setStatus('Tu cuenta aún no tiene alta en ninguna obra. Pide al administrador que te agregue en SA → Ajustes → Encargados de Mini.');
                } else {
                    setStatus(`${projects.length} obra(s) autorizada(s) en Supabase.`);
                }
            });
        }

        async function pullRoster() {
            const projectId = projectSelect?.value || '';
            if (!projectId) return;
            await runTask(async () => {
                const applied = options.hooks.applied ? options.hooks.applied(projectId) : null;
                setStatus('Consultando personal en Supabase...');
                const data = await client.getRoster(projectId, applied?.rosterVersion || null);
                if (data?.unchanged === true) {
                    setStatus('El personal de esta obra ya está actualizado.');
                    return;
                }
                setStatus('Personal recibido. Revisa y aplica los cambios.');
                await options.hooks.review(data);
                setStatus('Personal sincronizado desde Supabase.');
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
                setStatus('Enviando asistencia a Supabase...');
                const res = await client.submitAttendance(payload);
                if (res?.deduplicated) {
                    setStatus(`La asistencia del ${workDate} ya estaba registrada en Supabase (${res.rowCount} filas).`);
                } else {
                    setStatus(`Asistencia del ${workDate} enviada a Supabase (${res?.rowCount ?? payload.rows?.length ?? 0} filas).`);
                }
            });
        }

        refreshBtn?.addEventListener('click', () => { void refresh(); });
        rosterBtn?.addEventListener('click', () => { void pullRoster(); });
        sendBtn?.addEventListener('click', () => { void sendAttendance(); });
        projectSelect?.addEventListener('change', () => { syncDisabled(); });

        if (typeof options.hooks.subscribe === 'function') {
            options.hooks.subscribe(user => {
                const nextUid = user?.uid || null;
                if (nextUid !== currentUid) {
                    currentUid = nextUid;
                    if (nextUid) {
                        void refresh();
                    } else {
                        projects = [];
                        renderProjects();
                        setStatus('Inicia sesión con Google para conectar con Supabase.');
                    }
                }
            });
        }

        panel.hidden = false;
        currentUid = options.hooks.user()?.uid || null;
        renderProjects();
        if (currentUid) {
            void refresh();
        } else {
            setStatus('Inicia sesión con Google para conectar con Supabase.');
        }

        return { refresh, pullRoster, sendAttendance, client };
    }

    return { DEFAULT_ENDPOINT, createClient, mount };
});
