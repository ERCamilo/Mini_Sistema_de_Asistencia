type SettingsMenuGroup = 'appearance' | 'attendance' | 'connections' | 'backups' | 'employees' | 'storage' | 'help';
interface SettingsMenuCategory { id: SettingsMenuGroup; title: string; destination: string }
interface SettingsMenuOptions {
  root: HTMLElement;
  openDirect(group: 'appearance' | 'connections'): void;
  refresh(): void;
  openAccount(): void;
  safeAccountPhoto(value: unknown): string;
}

interface SettingsMenuAccountInput { email: string; name: string; available: boolean; online: boolean; busy: boolean }

(function exposeSettingsMenu(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.SettingsMenu = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CATEGORIES: ReadonlyArray<SettingsMenuCategory> = [
    { id: 'appearance', title: 'Apariencia', destination: 'theme-menu' },
    { id: 'attendance', title: 'Asistencia y avisos', destination: 'attendance' },
    { id: 'connections', title: 'Conexiones', destination: 'connections-open' },
    { id: 'backups', title: 'Respaldos y restauración', destination: 'backups' },
    { id: 'employees', title: 'Empleados y planillas', destination: 'employees' },
    { id: 'storage', title: 'Almacenamiento', destination: 'storage' },
    { id: 'help', title: 'Aplicación y ayuda', destination: 'help' }
  ];

  function destination(id: unknown): string | null {
    return CATEGORIES.find(group => group.id === id)?.destination || null;
  }

  function createNavigation() {
    let current: SettingsMenuGroup | null = null;
    return {
      current: () => current,
      open(id: unknown): boolean {
        const group = CATEGORIES.find(group => group.id === id);
        if (!group || group.id === 'appearance' || group.id === 'connections') return false;
        current = group.id;
        return true;
      },
      back(): SettingsMenuGroup | null {
        const previous = current;
        current = null;
        return previous;
      }
    };
  }

  function accountPresentation(input: SettingsMenuAccountInput) {
    if (input.email) return { state: 'connected', title: input.name || input.email, hint: 'Sesión iniciada · ' + input.email, login: false };
    if (!input.available) return { state: 'unavailable', title: 'Cuenta Google', hint: 'El acceso con Google no está habilitado en esta versión.', login: false };
    if (!input.online) return { state: 'offline', title: 'Cuenta Google', hint: 'Sin conexión. Puedes seguir usando Mini.', login: false };
    if (input.busy) return { state: 'busy', title: 'Cuenta Google', hint: 'Verificando…', login: false };
    return { state: 'signed-out', title: 'Continuar con Google', hint: 'Inicia sesión para gestionar tus obras.', login: true };
  }

  function mount(options: SettingsMenuOptions) {
    const { root } = options, document = root.ownerDocument;
    const home = root.querySelector<HTMLElement>('#settings-home')!;
    const detail = root.querySelector<HTMLElement>('#settings-detail')!;
    const heading = root.querySelector<HTMLElement>('#settings-title')!;
    const backButton = root.querySelector<HTMLButtonElement>('#settings-back')!;
    const navigation = createNavigation();
    let origin: HTMLElement | null = null, modalTrigger: HTMLElement | null = null;
    let homeScroll = 0;
    const accountButton = root.querySelector<HTMLButtonElement>('#settings-account')!;
    const status = document.getElementById('firebase-link-status')!;
    const login = document.getElementById('firebase-link-login') as HTMLButtonElement;
    const logout = document.getElementById('firebase-link-logout') as HTMLButtonElement;
    const photo = root.querySelector<HTMLImageElement>('#settings-account-photo')!;
    const initial = root.querySelector<HTMLElement>('#settings-account-initial')!;
    const brand = root.querySelector<HTMLImageElement>('#settings-account-brand')!;

    function accountInput(): SettingsMenuAccountInput {
      return { email: status.dataset.accountEmail || '', name: status.dataset.accountName || '',
        available: !login.hidden || !logout.hidden, online: document.defaultView?.navigator.onLine !== false,
        busy: status.dataset.linkBusy === 'true' || login.disabled || logout.disabled };
    }

    function renderAccount() {
      const input = accountInput(), presentation = accountPresentation(input);
      accountButton.dataset.accountState = presentation.state;
      accountButton.disabled = input.busy;
      root.querySelector<HTMLElement>('#settings-account-title')!.textContent = presentation.title;
      root.querySelector<HTMLElement>('#settings-account-hint')!.textContent = presentation.hint;
      initial.textContent = (input.name || input.email).trim().slice(0, 1).toUpperCase();
      const url = input.email ? options.safeAccountPhoto(status.dataset.accountPhoto) : '';
      if (photo.getAttribute('src') !== url) {
        photo.hidden = true;
        if (url) photo.src = url; else photo.removeAttribute('src');
      }
      brand.hidden = !!input.email;
      initial.hidden = !input.email || !photo.hidden;
    }
    photo.onload = () => {
      if (accountInput().email && photo.getAttribute('src') === options.safeAccountPhoto(status.dataset.accountPhoto)) {
        photo.hidden = false; initial.hidden = true;
      }
    };
    photo.onerror = () => { photo.hidden = true; initial.hidden = !accountInput().email; };
    accountButton.addEventListener('click', () => {
      if (accountInput().busy) return;
      // Keep the existing login controller on the original user gesture, before opening any async UI.
      if (accountPresentation(accountInput()).login) login.click();
      options.openAccount();
    });
    const accountObserver = new MutationObserver(renderAccount);
    accountObserver.observe(status, { attributes: true, attributeFilter: ['data-account-email', 'data-account-name', 'data-account-photo', 'data-link-busy'] });
    for (const control of [login, logout]) accountObserver.observe(control, { attributes: true, attributeFilter: ['hidden', 'disabled'] });
    document.defaultView?.addEventListener('online', renderAccount);
    document.defaultView?.addEventListener('offline', renderAccount);
    renderAccount();

    function restoreFocus() {
      if (modalTrigger?.isConnected && modalTrigger.getClientRects().length) modalTrigger.focus({ preventScroll: true });
    }

    function open(id: unknown): boolean {
      const group = CATEGORIES.find(group => group.id === id);
      if (!group) return false;
      const trigger = root.querySelector<HTMLElement>(`[data-settings-category="${group.id}"]`);
      if (group.id === 'appearance' || group.id === 'connections') {
        modalTrigger = trigger;
        options.openDirect(group.id);
        return true;
      }
      homeScroll = document.defaultView?.scrollY || 0;
      origin = trigger;
      navigation.open(group.id);
      root.querySelectorAll<HTMLElement>('[data-settings-panel]').forEach(panel => { panel.hidden = panel.dataset.settingsPanel !== group.id; });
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

    function reset(restore = false): boolean {
      if (!navigation.back()) return false;
      detail.hidden = true;
      document.body.classList.remove('settings-detail-open');
      document.documentElement.classList.remove('settings-detail-open');
      home.hidden = false;
      if (restore) {
        document.defaultView?.scrollTo(0, homeScroll);
        origin?.focus({ preventScroll: true });
      }
      return true;
    }

    // Remember the actual control before a modal moves focus, without cloning handlers.
    root.addEventListener('click', event => {
      const target = event.target as Element;
      const button = target.closest<HTMLElement>('button');
      if (button && root.contains(button)) modalTrigger = button;
    }, true);
    root.querySelectorAll<HTMLButtonElement>('[data-settings-category]').forEach(button => {
      button.addEventListener('click', () => open(button.dataset.settingsCategory));
    });
    backButton.addEventListener('click', () => reset(true));
    return { open, back: () => reset(true), reset: () => reset(), restoreFocus, current: navigation.current };
  }

  return { CATEGORIES, destination, createNavigation, accountPresentation, mount };
});
