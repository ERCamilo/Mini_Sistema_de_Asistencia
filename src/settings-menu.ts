type SettingsMenuGroup = 'appearance' | 'attendance' | 'connections' | 'backups' | 'employees' | 'storage' | 'help';
interface SettingsMenuCategory { id: SettingsMenuGroup; title: string; destination: string }
interface SettingsMenuOptions {
  root: HTMLElement;
  openDirect(group: 'appearance' | 'connections'): void;
  refresh(): void;
}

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

  function mount(options: SettingsMenuOptions) {
    const { root } = options, document = root.ownerDocument;
    const home = root.querySelector<HTMLElement>('#settings-home')!;
    const detail = root.querySelector<HTMLElement>('#settings-detail')!;
    const heading = root.querySelector<HTMLElement>('#settings-title')!;
    const backButton = root.querySelector<HTMLButtonElement>('#settings-back')!;
    const navigation = createNavigation();
    let origin: HTMLElement | null = null, modalTrigger: HTMLElement | null = null;
    let homeScroll = 0;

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

  return { CATEGORIES, destination, createNavigation, mount };
});
