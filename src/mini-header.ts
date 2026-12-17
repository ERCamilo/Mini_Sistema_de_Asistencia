(function exposeMiniHeader(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module) module.exports = api;
  if (root) root.MiniHeader = api;
  if (root?.document) root.document.addEventListener('DOMContentLoaded', () =>
    root.MiniHeader.mount(root.document, () => root.openP2PTransferModal(), Boolean(root.miniSupabaseSyncView), {
      safePhoto: (value: unknown) => root.ConnectionMenu?.safeAccountPhoto(value) || '',
      staged: () => root.MiniP2PActivityUi?.stagedList?.() || [],
      review: (id: string) => root.MiniP2PActivityUi?.reviewStaged?.(id)
    }));
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  interface MiniHeaderSources {
    safePhoto(value: unknown): string;
    staged(): Array<{peerId?: string;peerName?: string;employeeCount?: number}>;
    review(id: string): Promise<void>;
  }
  function mount(d: Document, connections: () => Promise<void>, configured: boolean, sources: MiniHeaderSources) {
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
    const picker = el('mini-header-project') as HTMLSelectElement;
    const notices = el('mini-panel-notices');
    let photoKey = '', projectsKey = '', noticesKey = '';
    type HeaderNotice = { title: string; description: string; review(): void };
    let profile = false;
    let opening = false;
    function render() {
      const email = account?.dataset.accountEmail || '';
      const name = email ? account?.dataset.accountName || email : '';
      const project = configured && select.value ? select.selectedOptions[0]?.textContent : '';
      const online = d.defaultView?.navigator.onLine !== false;
      const state = link.dataset.p2pHeaderState;
      const direct = !!state && state !== 'unlinked';
      const pending = badge.hidden ? '' : badge.textContent || '';
      const records: HeaderNotice[] = [];
      const seen = new Set<string>();
      for (const row of sources.staged()) {
        const id = row.peerId;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        records.push({title:'Personal de ' + (row.peerName || 'SA'),description:
          'Pendiente de revisión' + (row.employeeCount ? ' · ' + row.employeeCount + ' empleados' : ''),
          review:() => { dialog.close(); void connections().then(() => sources.review(id)).catch(() => void openConnections()); }});
      }
      const holder = d.getElementById('cloud-field-updates');
      if (email) {
        try {
          const events: ConnectionNoticeEvent[] = JSON.parse(holder?.dataset.events || '[]');
          for (const event of events) {
            if (!event?.title || !event.scope?.projectId) continue;
            records.push({title:event.title,description:event.description || '',
              review:() => {
                dialog.close();
                d.dispatchEvent(new CustomEvent('connection-open-notice',{detail:{app:'mini',event}}));
              }});
          }
        } catch { /* No available notices. */ }
      }
      const count = records.length || (pending ? Number(pending.replace('+','')) : 0);
      const countLabel = count > 99 ? '99+' : String(count || '');
      const projects = configured ? Array.from(select.options).filter(o=>o.value).map(o=>[o.value,o.textContent || o.value]) : [];
      const signature = JSON.stringify(projects);
      if (projectsKey !== signature) {
        projectsKey = signature;
        picker.replaceChildren(...projects.map(([id,label]) => {
          const option = d.createElement('option'); option.value=id; option.textContent=label; return option;
        }));
      }
      picker.hidden = projects.length < 2;
      picker.disabled = select.disabled;
      picker.value = select.value;
      el('mini-work-name').hidden = !picker.hidden;
      const label = project || (direct ? 'Vínculo directo' : 'Sin obra vinculada');
      el('mini-work-name').textContent = label;
      el('mini-work-state').textContent = !online ? '· Sin Internet' : project ? '· SA' :
        direct ? (link.dataset.p2pState === 'connected' ? '· En línea' : '· Guardado') : '';
      el('mini-task-label').textContent = pending ? 'Revisar personal' : direct || project ? 'Conexiones' : 'Conectar con SA';
      cloud.dataset.tone = !online ? 'offline' : count ? 'pending' : project || link.dataset.p2pState === 'connected' ? 'online' : 'idle';
      task.hidden = send.hidden = !project || !online;
      link.toggleAttribute('data-compact', !!project && online && !pending);
      send.disabled = task.disabled = (el('supabase-mini-roster') as HTMLButtonElement).disabled;
      if (alertCount.textContent !== countLabel) alertCount.textContent = countLabel;
      alertCount.hidden = !count;
      el('mini-alerts').setAttribute('aria-label',count ? 'Avisos · ' + countLabel + ' pendientes' : 'Avisos');
      const photo = email ? sources.safePhoto(account?.dataset.accountPhoto) : '';
      const key = JSON.stringify([email,name,photo]);
      if (photoKey !== key) {
        photoKey = key;
        avatar.replaceChildren(name ? name.slice(0,1).toUpperCase() : guest);
        if (photo) {
          const img = d.createElement('img');
          img.alt = ''; img.referrerPolicy = 'no-referrer'; img.hidden = true;
          img.onload = () => {
            if (photoKey === key && img.isConnected) { img.hidden = false; avatar.replaceChildren(img); }
          };
          img.onerror = () => { img.remove(); };
          avatar.append(img);
          img.src = photo;
        }
      }
      avatar.classList.toggle('signed',!!name);
      el('mini-profile').setAttribute('aria-label',name ? 'Cuenta · ' + name : 'Cuenta');
      if (dialog.open) {
        el('mini-panel-title').textContent = profile ? 'Cuenta' : 'Avisos';
        el('mini-panel-message').textContent = profile ?
          (name ? [name,email !== name ? email : '',label].filter(Boolean).join(' · ') :
            configured ? 'Inicia sesión en Conexiones para vincular tu obra.' : 'Modo local. En esta dirección puedes conectar directamente con SA.') :
          count ? 'Tienes ' + countLabel + ' avisos por revisar.' :
          !online ? 'Sin Internet. Puedes seguir registrando asistencia en Mini.' : 'Sin avisos pendientes en este dispositivo.';
        action.textContent = profile && configured ? 'Mi cuenta' : 'Abrir Conexiones';
        notices.hidden = profile || !records.length;
        const signature = JSON.stringify([email,records.map(r=>[r.title,r.description])]);
        if (signature !== noticesKey) {
          noticesKey = signature;
          notices.replaceChildren(...records.map(record => {
            const li = d.createElement('li'), copy = d.createElement('div');
            const title = d.createElement('strong'), hint = d.createElement('small'), btn = d.createElement('button');
            title.textContent = record.title; hint.textContent = record.description; copy.append(title,hint);
            btn.type='button'; btn.textContent='Revisar'; btn.className='btn-secondary'; btn.onclick=record.review;
            li.append(copy,btn); return li;
          }));
        }
        Array.from(notices.querySelectorAll('button')).forEach((btn,index)=>{btn.onclick=records[index]?.review || null;});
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
    observer.observe(select,{childList:true,attributes:true,attributeFilter:['disabled']});
    observer.observe(el('supabase-mini-roster'),{attributes:true,attributeFilter:['disabled']});
    if (account) observer.observe(account,{attributes:true,attributeFilter:['data-account-name','data-account-email','data-account-photo']});
    select.addEventListener('change',render);
    picker.addEventListener('change',()=>{
      if (picker.disabled || select.disabled || !Array.from(select.options).some(o=>o.value===picker.value)) return render();
      select.value = picker.value;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    });
    d.addEventListener('connection-updates',render);
    d.addEventListener('connection-data-applied',render);
    d.addEventListener('p2p-staged-roster-change',render);
    d.defaultView?.addEventListener('online',render);
    d.defaultView?.addEventListener('offline',render);
    render();
  }
  return {mount};
});
