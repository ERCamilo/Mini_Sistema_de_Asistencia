const CACHE_VERSION = 'asistencia-v2.25.0-20261223-100613-589';

importScripts('./app-shell-refresh.js?__v=' + CACHE_VERSION, './prepared-app-shell.js?__v=' + CACHE_VERSION);

// Todos los archivos que necesita la app para funcionar offline
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './build-info.js',
  './app-version.js',
  './app-update-manager.js',
  './app-updates.js',
  './app-shell-refresh.js',
  './prepared-app-shell.js',
  './app-update-worker.js',
  './update-feedback.js',
  './app-updates.css',
  './app-release.json',
  './employee-number-rules.js',
  './employee-number-modal.js',
  './employee-repository.js',
  './employee-change-report.js',
  './employee-report-ui.js',
  './employee-report.css',
  './draft-import.js',
  './attendance-report.js',
  './attendance-report-ui.js',
  './attendance-report.css',
  './attendance-report-csv.js',
  './attendance-report-files.js',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './vendor/xlsx-js-style.min.js',
  './vendor/whatsapp-official-logo.png',
  './mini-data.js',
  './attendance-repository.js',
  './mini-attendance-audit.js',
  './attendance-coordinator.js',
  './attendance-export.js',
  './import-history-repository.js',
  './work-context.js',
  './firebase-link.js',
  './cloud-field.js',
  './supabase-mini.js',
  './mini-header.js',
  './attendance-days.js',
  './connection-notifications.js',
  './connection-presentation.js',
  './connection-screens.css',
  './organization-share.js',
  './firebase-field-config.js',
  './firebase-link.css',
  './google-sign-in.css',
  './vendor/google-g.png',
  './vendor/firebase-app-compat.js',
  './vendor/firebase-auth-compat.js',
  './bulk-actions.js',
  './local-date.js',
  './report-send-guard.js',
  './storage-maintenance.js',
  './attendance-archive.js',
  './storage-help.js',
  './guided-tour.js',
  './tutorials.js',
  './tutorial-player.js',
  // Tutorial captions: tiny, so the steps show even offline (videos are not precached).
  './tutorials/marcar-asistencia.json',
  './tutorials/agregar-empleado.json',
  './tutorials/liberar-espacio.json',
  './icon-set.js',
  './theme-switch.js',
  './check-cycle.js',
  './local-db.js',
  './mini-sa-envelope.js',
  './roster-package.js',
  './employee-proposal.js',
  './employee-proposal-sender.js',
  './employee-positions.js',
  './sheet-import.js',
  './sa-roster-import.js',
  './roster-decisions.js',
  './p2p-core.js',
  './private-turn.js',
  './private-turn-bootstrap.js',
  './private-turn-production.js',
  './p2p-pairing.js',
  './p2p-peer-alias-store.js',
  './p2p-activity-store.js',
  './sa-roster-version-guard.js',
  './mini-notice.js',
  './mini-notice.css',
  './mini-peer-session-manager.js',
  './p2p-demand-negotiation.js',
  './mini-peer-availability.js',
  './p2p-backup-consent.js',
  './mini-backup-summary.js',
  './mini-backup-review.js',
  './comida-ledger.js',
  './comida-store.js',
  './comida-repository.js',
  './comida-ui.js',
  './comida.css',
  './settings-menu.js',
  './settings-menu.css',
  './p2p-backup-bridge.js',
  './vendor/qrcode.js',
  './back-navigation.js',
  './report-navigation.js',
  './mini-welcome.js',
  './p2p-roster-ui.js',
  './connection-menu.js',
  './p2p-transfer.css',
  './field-requests.js',
  './field-requests-coordinator.js',
  './field-requests-repository.js',
  './manifest.json',
  './icon.svg',
  './sa-app-icon.svg',
  './icon.png',
  './icon-192.png',
  './icon-512.png'
];
const preparedShell = MiniPreparedShell.createPreparedShell({
  build: CACHE_VERSION, cacheName: CACHE_VERSION, assets: PRECACHE_ASSETS, scope: self.registration.scope,
  storage: caches, fetcher: fetch, refresh: AppShellRefresh.refreshAppShell,
  clients: self.clients, skipWaiting: () => self.skipWaiting()
});


// Fresh copy of an asset: skips the browser HTTP cache (GitHub Pages sends
// max-age=600) and the CDN edge (unique query per version), so a new version
// never precaches the previous version's files.
function freshRequest(asset) {
  const url = new URL(asset, self.location.href);
  url.searchParams.set('__v', CACHE_VERSION);
  return new Request(url.toString(), { cache: 'reload' });
}

// Instalar: precachear todos los assets (bytes frescos, clave sin query)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(cache => Promise.all(PRECACHE_ASSETS.map(async asset => {
      const response = await fetch(freshRequest(asset));
      if (!response.ok || !preparedShell.hasValidContent(asset, response)) throw new Error('Precache failed: ' + asset + ' ' + response.status);
      await cache.put(new Request(new URL(asset, self.location.href).toString()), response);
    })))
  );
});

// Keep previous shells until the new page confirms its verified version.
// Tutorial media and caches belonging to other scopes are preserved.
self.addEventListener('activate', event => {
  event.waitUntil(preparedShell.initialize().then(() => self.clients.claim()));
});

// HTML: network-first so an online user always gets the latest version;
// falls back to the cached page when offline or when the network is too slow.
const NAVIGATION_TIMEOUT_MS = 4000;
async function networkFirstNavigation(request, event) {
  const selected = await preparedShell.getResponse(request, event);
  if (selected) return selected;
  const fresh = await AppShellRefresh.getFreshShellResponse(request, caches, CACHE_VERSION);
  if (fresh) return fresh;
  const fromCache = () => caches.open(CACHE_VERSION)
    .then(cache => cache.match(request, { ignoreSearch: true }))
    .then(cached => cached || caches.match('./index.html'));
  const network = fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }))
    .then(response => {
      if (response && response.status === 200) {
        const copy = response.clone();
        const key = new URL(request.url);
        key.search = '';
        caches.open(CACHE_VERSION).then(cache => cache.put(key.toString(), copy));
      }
      return response;
    });
  const timeout = new Promise(resolve => setTimeout(resolve, NAVIGATION_TIMEOUT_MS)).then(fromCache);
  return Promise.race([network.catch(fromCache), timeout])
    .then(response => response || network.catch(fromCache));
}

// Fetch: estrategia segun tipo de recurso
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  if (url.origin === self.location.origin && url.pathname.endsWith('/app-release.json') && url.searchParams.has('__incoming')) return;

  // Tutorial videos stream with range requests: let the browser handle them.
  if (url.pathname.endsWith('.webm')) return;

  // Cache-busting requests (update check) must always reach the network.
  if (url.searchParams.has('__v') && event.request.mode !== 'navigate') return;

  // Para navegacion (HTML): network-first con respaldo offline
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    event.respondWith(networkFirstNavigation(event.request, event));
    return;
  }

  // Para assets estaticos (iconos, manifest): cache-first
  event.respondWith(
    preparedShell.getResponse(event.request, event).then(selected => selected || caches.match(event.request)).then(cached => {
      if (cached) return cached;

      return fetch(event.request).then(response => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => {
        // Fallback: si es una pagina, devolver index.html cacheado
        return caches.match('./index.html');
      });
    })
  );
});

// Renew only application files and acknowledge completion before the page reloads.
self.addEventListener('message', event => {
  if (preparedShell.handleMessage(event)) return;
  if (event.data === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());

});
