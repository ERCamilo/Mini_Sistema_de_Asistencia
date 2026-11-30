"use strict";
(function exposeSettingsMenu(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.SettingsMenu = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const CATEGORIES = [
        { id: 'appearance', title: 'Apariencia', destination: 'theme-menu' },
        { id: 'attendance', title: 'Asistencia y avisos', destination: 'attendance' },
        { id: 'connections', title: 'Conexiones', destination: 'connections-open' },
        { id: 'backups', title: 'Respaldos y restauración', destination: 'backups' },
        { id: 'employees', title: 'Empleados y planillas', destination: 'employees' },
        { id: 'storage', title: 'Almacenamiento', destination: 'storage' },
        { id: 'help', title: 'Aplicación y ayuda', destination: 'help' }
    ];
    function destination(id) {
        var _a;
        return ((_a = CATEGORIES.find(group => group.id === id)) === null || _a === void 0 ? void 0 : _a.destination) || null;
    }
    function createNavigation() {
        let current = null;
        return {
            current: () => current,
            open(id) {
                const group = CATEGORIES.find(group => group.id === id);
                if (!group || group.id === 'appearance' || group.id === 'connections')
                    return false;
                current = group.id;
                return true;
            },
            back() {
                const previous = current;
                current = null;
                return previous;
            }
        };
    }
    function accountPresentation(input) {
        if (input.email)
            return { state: 'connected', title: input.name || input.email, hint: 'Sesión iniciada · ' + input.email, login: false };
        if (!input.available)
            return { state: 'unavailable', title: 'Cuenta Google', hint: 'El acceso con Google no está habilitado en esta versión.', login: false };
        if (!input.online)
            return { state: 'offline', title: 'Cuenta Google', hint: 'Sin conexión. Puedes seguir usando Mini.', login: false };
        if (input.busy)
            return { state: 'busy', title: 'Cuenta Google', hint: 'Verificando…', login: false };
        return { state: 'signed-out', title: 'Continuar con Google', hint: 'Inicia sesión para gestionar tus obras.', login: true };
    }
    function mount(options) {
        var _a, _b;
        const { root } = options, document = root.ownerDocument;
        const home = root.querySelector('#settings-home');
        const detail = root.querySelector('#settings-detail');
        const heading = root.querySelector('#settings-title');
        const backButton = root.querySelector('#settings-back');
        const navigation = createNavigation();
        let origin = null, modalTrigger = null;
        let homeScroll = 0;
        const accountButton = root.querySelector('#settings-account');
        const status = document.getElementById('firebase-link-status');
        const login = document.getElementById('firebase-link-login');
        const logout = document.getElementById('firebase-link-logout');
        const photo = root.querySelector('#settings-account-photo');
        const initial = root.querySelector('#settings-account-initial');
        const brand = root.querySelector('#settings-account-brand');
        function accountInput() {
            var _a;
            return { email: status.dataset.accountEmail || '', name: status.dataset.accountName || '',
                available: !login.hidden || !logout.hidden, online: ((_a = document.defaultView) === null || _a === void 0 ? void 0 : _a.navigator.onLine) !== false,
                busy: status.dataset.linkBusy === 'true' || login.disabled || logout.disabled };
        }
        function renderAccount() {
            const input = accountInput(), presentation = accountPresentation(input);
            accountButton.dataset.accountState = presentation.state;
            accountButton.disabled = input.busy;
            root.querySelector('#settings-account-title').textContent = presentation.title;
            root.querySelector('#settings-account-hint').textContent = presentation.hint;
            initial.textContent = (input.name || input.email).trim().slice(0, 1).toUpperCase();
            const url = input.email ? options.safeAccountPhoto(status.dataset.accountPhoto) : '';
            if (photo.getAttribute('src') !== url) {
                photo.hidden = true;
                if (url)
                    photo.src = url;
                else
                    photo.removeAttribute('src');
            }
            brand.hidden = !!input.email;
            initial.hidden = !input.email || !photo.hidden;
        }
        photo.onload = () => {
            if (accountInput().email && photo.getAttribute('src') === options.safeAccountPhoto(status.dataset.accountPhoto)) {
                photo.hidden = false;
                initial.hidden = true;
            }
        };
        photo.onerror = () => { photo.hidden = true; initial.hidden = !accountInput().email; };
        accountButton.addEventListener('click', () => {
            if (accountInput().busy)
                return;
            // Keep the existing login controller on the original user gesture, before opening any async UI.
            if (accountPresentation(accountInput()).login)
                login.click();
            options.openAccount();
        });
        const accountObserver = new MutationObserver(renderAccount);
        accountObserver.observe(status, { attributes: true, attributeFilter: ['data-account-email', 'data-account-name', 'data-account-photo', 'data-link-busy'] });
        for (const control of [login, logout])
            accountObserver.observe(control, { attributes: true, attributeFilter: ['hidden', 'disabled'] });
        (_a = document.defaultView) === null || _a === void 0 ? void 0 : _a.addEventListener('online', renderAccount);
        (_b = document.defaultView) === null || _b === void 0 ? void 0 : _b.addEventListener('offline', renderAccount);
        renderAccount();
        function restoreFocus() {
            if ((modalTrigger === null || modalTrigger === void 0 ? void 0 : modalTrigger.isConnected) && modalTrigger.getClientRects().length)
                modalTrigger.focus({ preventScroll: true });
        }
        function open(id) {
            var _a;
            const group = CATEGORIES.find(group => group.id === id);
            if (!group)
                return false;
            const trigger = root.querySelector(`[data-settings-category="${group.id}"]`);
            if (group.id === 'appearance' || group.id === 'connections') {
                modalTrigger = trigger;
                options.openDirect(group.id);
                return true;
            }
            homeScroll = ((_a = document.defaultView) === null || _a === void 0 ? void 0 : _a.scrollY) || 0;
            origin = trigger;
            navigation.open(group.id);
            root.querySelectorAll('[data-settings-panel]').forEach(panel => { panel.hidden = panel.dataset.settingsPanel !== group.id; });
            heading.textContent = group.title;
            home.hidden = true;
            detail.hidden = false;
            document.body.classList.add('settings-detail-open');
            document.documentElement.classList.add('settings-detail-open');
            detail.scrollTop = 0;
            options.refresh();
            backButton.focus({ preventScroll: true });
            return true;
        }
        function reset(restore = false) {
            var _a;
            if (!navigation.back())
                return false;
            detail.hidden = true;
            document.body.classList.remove('settings-detail-open');
            document.documentElement.classList.remove('settings-detail-open');
            home.hidden = false;
            if (restore) {
                (_a = document.defaultView) === null || _a === void 0 ? void 0 : _a.scrollTo(0, homeScroll);
                origin === null || origin === void 0 ? void 0 : origin.focus({ preventScroll: true });
            }
            return true;
        }
        // Remember the actual control before a modal moves focus, without cloning handlers.
        root.addEventListener('click', event => {
            const target = event.target;
            const button = target.closest('button');
            if (button && root.contains(button))
                modalTrigger = button;
        }, true);
        root.querySelectorAll('[data-settings-category]').forEach(button => {
            button.addEventListener('click', () => open(button.dataset.settingsCategory));
        });
        backButton.addEventListener('click', () => reset(true));
        return { open, back: () => reset(true), reset: () => reset(), restoreFocus, current: navigation.current };
    }
    return { CATEGORIES, destination, createNavigation, accountPresentation, mount };
});
