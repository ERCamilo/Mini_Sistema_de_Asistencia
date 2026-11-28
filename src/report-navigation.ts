interface ReportNavigationOrigin<T> { view: string; invoker: T | null }
interface ReportNavigationOptions {
  document: Document;
  showView(view: string): void;
  renderIcons(container: HTMLElement): void;
}

(function exposeReportNavigation(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.ReportNavigation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function createReportReturn<T>() {
    let origin: ReportNavigationOrigin<T> | null = null;
    function enter(view: string, invoker: T | null) {
      if (view === 'reports') return;
      origin = ['attendance', 'requests', 'employees', 'more', 'comida'].includes(view)
        ? { view, invoker } : null;
    }
    function reset() { origin = null; }
    function leave(): ReportNavigationOrigin<T> {
      const destination = origin || { view: 'attendance', invoker: null };
      reset();
      return destination;
    }
    return { enter, leave, reset };
  }

  function mount(options: ReportNavigationOptions) {
    const policy = createReportReturn<HTMLElement>();
    const doc = options.document;
    const button = doc.getElementById('nav-add');
    const icon = button?.querySelector<HTMLElement>('[data-icon]');
    const initialTitle = button?.getAttribute('title');
    function transition(from: string, to: string, invoker: HTMLElement | null) {
      if (from !== 'reports' && to !== 'reports') return;
      if (to === 'reports') policy.enter(from, invoker);
      else if (from === 'reports') policy.reset();
      const reports = to === 'reports';
      button?.toggleAttribute('data-report-return', reports);
      button?.setAttribute('aria-label', reports ? 'Volver' : 'Agregar');
      if (reports) button?.setAttribute('title', 'Volver');
      else if (initialTitle === null) button?.removeAttribute('title');
      else if (initialTitle !== undefined) button?.setAttribute('title', initialTitle);
      icon?.setAttribute('data-icon', reports ? 'close' : 'add');
      icon?.toggleAttribute('data-icon-vector', reports);
      if (button) options.renderIcons(button);
    }
    function canFocus(control: HTMLElement | null): control is HTMLElement {
      return !!control && control.isConnected && (control.tabIndex >= 0 || control.hasAttribute('tabindex'))
        && doc.defaultView?.getComputedStyle(control).visibility !== 'hidden' && !control.matches(':disabled, [aria-disabled="true"]')
        && !control.closest('[hidden], .hidden, [inert]') && control.getClientRects().length > 0;
    }
    function close() {
      const destination = policy.leave();
      options.showView(destination.view);
      const control = canFocus(destination.invoker) ? destination.invoker
        : doc.getElementById('nav-' + destination.view);
      if (canFocus(control)) control.focus();
    }
    return { transition, close };
  }
  return { createReportReturn, mount };
});
