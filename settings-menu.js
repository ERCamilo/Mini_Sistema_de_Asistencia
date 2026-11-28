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
    function mount(options) {
        const { root } = options, document = root.ownerDocument;
        const home = root.querySelector('#settings-home');
        const detail = root.querySelector('#settings-detail');
        const heading = root.querySelector('#settings-title');
        const backButton = root.querySelector('#settings-back');
        const navigation = createNavigation();
        let origin = null, modalTrigger = null;
        let homeScroll = 0;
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
    return { CATEGORIES, destination, createNavigation, mount };
});
