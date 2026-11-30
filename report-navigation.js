"use strict";
(function exposeReportNavigation(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.ReportNavigation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function createReportReturn() {
        let origin = null;
        function enter(view, invoker) {
            if (view === 'reports')
                return;
            origin = ['attendance', 'requests', 'employees', 'more', 'comida'].includes(view)
                ? { view, invoker } : null;
        }
        function reset() { origin = null; }
        function leave() {
            const destination = origin || { view: 'attendance', invoker: null };
            reset();
            return destination;
        }
        return { enter, leave, reset };
    }
    function mount(options) {
        const policy = createReportReturn();
        const doc = options.document;
        const button = doc.getElementById('nav-add');
        const icon = button === null || button === void 0 ? void 0 : button.querySelector('[data-icon]');
        const initialTitle = button === null || button === void 0 ? void 0 : button.getAttribute('title');
        function transition(from, to, invoker) {
            if (from !== 'reports' && to !== 'reports')
                return;
            if (to === 'reports')
                policy.enter(from, invoker);
            else if (from === 'reports')
                policy.reset();
            const reports = to === 'reports';
            button === null || button === void 0 ? void 0 : button.toggleAttribute('data-report-return', reports);
            button === null || button === void 0 ? void 0 : button.setAttribute('aria-label', reports ? 'Volver' : 'Agregar');
            if (reports)
                button === null || button === void 0 ? void 0 : button.setAttribute('title', 'Volver');
            else if (initialTitle === null)
                button === null || button === void 0 ? void 0 : button.removeAttribute('title');
            else if (initialTitle !== undefined)
                button === null || button === void 0 ? void 0 : button.setAttribute('title', initialTitle);
            icon === null || icon === void 0 ? void 0 : icon.setAttribute('data-icon', reports ? 'close' : 'add');
            icon === null || icon === void 0 ? void 0 : icon.toggleAttribute('data-icon-vector', reports);
            if (button)
                options.renderIcons(button);
        }
        function canFocus(control) {
            var _a;
            return !!control && control.isConnected && (control.tabIndex >= 0 || control.hasAttribute('tabindex'))
                && ((_a = doc.defaultView) === null || _a === void 0 ? void 0 : _a.getComputedStyle(control).visibility) !== 'hidden' && !control.matches(':disabled, [aria-disabled="true"]')
                && !control.closest('[hidden], .hidden, [inert]') && control.getClientRects().length > 0;
        }
        function close() {
            const destination = policy.leave();
            options.showView(destination.view);
            const control = canFocus(destination.invoker) ? destination.invoker
                : doc.getElementById('nav-' + destination.view);
            if (canFocus(control))
                control.focus();
        }
        return { transition, close };
    }
    return { createReportReturn, mount };
});
