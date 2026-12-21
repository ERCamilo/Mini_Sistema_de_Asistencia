"use strict";
(function exposeOcrClient(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.MiniOcrClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const endpoint = 'https://ocr-api.erlin.do/v1/employees/ocr';
    function requireUser(getUser) {
        const user = getUser();
        if (!(user === null || user === void 0 ? void 0 : user.uid))
            throw new Error('Inicia sesión con Google desde Mi cuenta para importar fotos. Puedes agregar empleados manualmente.');
        return user;
    }
    function errorFor(status) {
        if (status === 401 || status === 403)
            return 'Inicia sesión con Google desde Mi cuenta para importar fotos.';
        if (status === 429)
            return 'Alcanzaste el límite de lecturas. Intenta más tarde o agrega empleados manualmente.';
        if (status === 413 || status === 400)
            return 'La foto no es válida o es demasiado grande. Prueba con otra.';
        return 'El reconocimiento no está disponible. Intenta más tarde o agrega empleados manualmente.';
    }
    function rows(value) {
        const body = value;
        if (!body || body.ok !== true || !Array.isArray(body.employees) || body.employees.length > 500)
            throw new Error(errorFor(502));
        return body.employees.map(item => {
            if (!item || typeof item !== 'object')
                throw new Error(errorFor(502));
            const row = item;
            const field = (name) => { const v = row[name]; if (typeof v !== 'string' || v.length > 256)
                throw new Error(errorFor(502)); return v; };
            return { name: field('name'), number: field('number'), position: field('position'), sueldo: field('sueldo') };
        });
    }
    async function request(imageBase64, getUser, fetcher = fetch) {
        const user = requireUser(getUser);
        const assertAccount = () => { if (getUser() !== user)
            throw new Error('La cuenta cambió. Vuelve a seleccionar la foto.'); };
        if (typeof imageBase64 !== 'string' || imageBase64.length > 2800000 || !imageBase64.startsWith('/9j/'))
            throw new Error(errorFor(413));
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 35000);
        try {
            let token;
            try {
                token = await user.getIdToken();
            }
            catch {
                throw new Error('No se pudo verificar tu sesión. Revisa tu conexión y vuelve a intentar.');
            }
            assertAccount();
            let response;
            try {
                response = await fetcher(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                    body: JSON.stringify({ imageBase64 }), signal: controller.signal, redirect: 'error', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
            }
            catch {
                throw new Error(controller.signal.aborted ? 'La lectura tardó demasiado. Intenta más tarde.' : 'Sin conexión con el servicio de reconocimiento.');
            }
            assertAccount();
            if (!response.ok)
                throw new Error(errorFor(response.status));
            let body;
            try {
                body = await response.json();
            }
            catch {
                throw new Error(errorFor(502));
            }
            assertAccount();
            return rows(body);
        }
        finally {
            clearTimeout(timer);
        }
    }
    return { request, requireUser };
});
