(function exposeMiniHeader(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module) module.exports = api;
  if (root) root.MiniHeader = api;
  if (root?.document) root.document.addEventListener('DOMContentLoaded', () =>
    root.MiniHeader.mount(root.document, () => root.openP2PTransferModal(), Boolean(root.miniSupabaseSyncView)));
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function mount(d: Document, connections: () => Promise<void>, configured: boolean) {
    const el = (id:string) => d.getElementById(id)!;
    const cloud = el('mini-cloud'), link = el('btn-attendance-link');
    const badge = link.querySelector<HTMLElement>('[data-p2p-header-pending]')!;
    const select = el('supabase-mini-project') as HTMLSelectElement;
    const account = el('firebase-link-status');
    const dialog = el('mini-header-panel') as HTMLDialogElement;
    const avatar = el('mini-avatar'), guest = avatar.querySelector('svg')!;
    const action = el('mini-panel-go');
    const alertCount = el('mini-alert-count');
    const task = el('mini-roster-task') as HTMLButtonElement;
    const send = el('mini-send-task') as HTMLButtonElement;
    let profile = false;
    let opening = false;
    function render() {
      const email = account?.dataset.accountEmail || '';
      const name = account?.dataset.accountName || email;
      const project = configured && select.value ? select.selectedOptions[0]?.textContent : '';
      const online = d.defaultView?.navigator.onLine !== false;
      const state = link.dataset.p2pHeaderState;
      const direct = !!state && state !== 'unlinked';
      const pending = badge.hidden ? '' : badge.textContent || '';
      const label = project || (direct ? 'Vínculo directo' : 'Sin obra vinculada');
      el('mini-work-name').textContent = label;
      el('mini-work-state').textContent = !online ? '· Sin Internet' : project ? '· SA' :
        direct ? (link.dataset.p2pState === 'connected' ? '· En línea' : '· Guardado') : '';
      el('mini-task-label').textContent = pending ? 'Revisar personal' : direct || project ? 'Conexiones' : 'Conectar con SA';
      cloud.dataset.tone = !online ? 'offline' : pending ? 'pending' : project || link.dataset.p2pState === 'connected' ? 'online' : 'idle';
      task.hidden = send.hidden = !project || !online;
      link.toggleAttribute('data-compact', !!project && online && !pending);
      send.disabled = task.disabled = (el('supabase-mini-roster') as HTMLButtonElement).disabled;
      if (alertCount.textContent !== pending) alertCount.textContent = pending;
      alertCount.hidden = !pending;
      el('mini-alerts').setAttribute('aria-label',pending ? 'Avisos · ' + pending + ' pendientes' : 'Avisos');
      avatar.replaceChildren(name ? name.slice(0,1).toUpperCase() : guest);
      avatar.classList.toggle('signed',!!name);
      if (dialog.open) {
        el('mini-panel-title').textContent = profile ? 'Cuenta' : 'Avisos';
        el('mini-panel-message').textContent = profile ?
          (name ? [name,email !== name ? email : '',label].filter(Boolean).join(' · ') :
            configured ? 'Inicia sesión en Conexiones para vincular tu obra.' : 'Modo local. En esta dirección puedes conectar directamente con SA.') :
          pending ? 'Personal pendiente de revisión en Conexiones (' + pending + ').' :
          !online ? 'Sin Internet. Puedes seguir registrando asistencia en Mini.' : 'Sin avisos pendientes en este dispositivo.';
        action.textContent = profile && configured ? 'Mi cuenta' : 'Abrir Conexiones';
      }
    }
    async function openConnections(showAccount = false) {
      if (opening) return;
      opening = true;
      try {
        await connections();
        if (showAccount) d.querySelector<HTMLButtonElement>('[data-connection-account-open]')?.click();
      } catch {
        dialog.showModal();
        el('mini-panel-message').textContent = 'No se pudo abrir Conexiones. Intenta de nuevo.';
      } finally { opening = false; }
    }
    if (!configured) {
      cloud.removeAttribute('aria-controls');
      cloud.addEventListener('click', () => void openConnections());
    }
    for (const id of ['mini-profile','mini-alerts']) {
      el(id).onclick = () => {
        profile = id === 'mini-profile';
        dialog.showModal();
        render();
      };
    }
    action.onclick = () => { dialog.close(); void openConnections(profile && configured); };
    send.onclick = () => {
      cloud.click();
      if ((el('mini-exchange') as HTMLDialogElement).open) el('exchange-upload').click();
    };
    task.onclick = () => {
      cloud.click();
      if ((el('mini-exchange') as HTMLDialogElement).open) el('exchange-download').click();
    };
    const observer = new MutationObserver(render);
    observer.observe(link,{attributes:true,attributeFilter:['data-p2p-state','data-p2p-header-state']});
    observer.observe(badge,{attributes:true,childList:true});
    observer.observe(select,{childList:true});
    observer.observe(el('supabase-mini-roster'),{attributes:true,attributeFilter:['disabled']});
    if (account) observer.observe(account,{attributes:true,attributeFilter:['data-account-name','data-account-email']});
    select.addEventListener('change',render);
    d.defaultView?.addEventListener('online',render);
    d.defaultView?.addEventListener('offline',render);
    render();
  }
  return {mount};
});
