const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Header = require('../mini-worksite-header.js');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function baseInput(overrides = {}) {
  return {
    online: true,
    email: '',
    accountName: '',
    projects: [],
    selectedProjectId: '',
    notices: [],
    ...overrides
  };
}

test('unlinked phone keeps local work and offers only the connect action', () => {
  const view = Header.describeWorksiteHeader(baseInput());
  assert.equal(view.state, 'unlinked');
  assert.equal(view.tone, 'info');
  assert.equal(view.workName, 'Mini');
  assert.equal(view.stateLabel, 'En este teléfono');
  assert.equal(view.statusText, 'Mini · En este teléfono');
  assert.equal(view.showProjectPicker, false);
  assert.deepEqual(view.chips, [{ action: 'connect', label: 'Conectar con mi obra', tone: 'info' }]);
  assert.equal(view.noticesLabel, 'Avisos: todo al día');
  assert.deepEqual(view.account, { kind: 'icon', initial: '', label: 'Mi cuenta' });
});

test('ready worksite shows selected work, online state and send/update actions', () => {
  const view = Header.describeWorksiteHeader(baseInput({
    email: 'ana@obra.do',
    accountName: 'ana pérez',
    projects: [
      { id: 'P-1', name: 'Torre Norte' },
      { id: 'P-2', name: 'Planta Sur' }
    ],
    selectedProjectId: 'P-2'
  }));
  assert.equal(view.state, 'ready');
  assert.equal(view.tone, 'ok');
  assert.equal(view.signedIn, true);
  assert.equal(view.workName, 'Planta Sur');
  assert.equal(view.stateLabel, 'En línea');
  assert.equal(view.statusText, 'Planta Sur · En línea');
  assert.equal(view.showProjectPicker, true);
  assert.equal(view.selectedProjectId, 'P-2');
  assert.deepEqual(view.chips, [
    { action: 'send', label: 'Enviar asistencia', tone: 'info' },
    { action: 'roster', label: 'Actualizar equipo', tone: 'info' }
  ]);
  assert.deepEqual(view.account, { kind: 'initial', initial: 'A', label: 'Cuenta · ana@obra.do' });
});

test('single authorized work hides the quick picker and falls back to the first option', () => {
  const view = Header.describeWorksiteHeader(baseInput({
    email: 'ana@obra.do',
    projects: [{ id: 'P-1', name: 'Torre Norte' }],
    selectedProjectId: 'missing'
  }));
  assert.equal(view.showProjectPicker, false);
  assert.equal(view.workName, 'Torre Norte');
  assert.equal(view.selectedProjectId, 'P-1');
});

test('signed in without authorized works asks to join a worksite', () => {
  const view = Header.describeWorksiteHeader(baseInput({ email: 'ana@obra.do' }));
  assert.equal(view.state, 'no-work');
  assert.equal(view.tone, 'warn');
  assert.equal(view.workName, 'Mi obra');
  assert.equal(view.stateLabel, 'Sin obra asignada');
  assert.deepEqual(view.chips, [{ action: 'connect', label: 'Unirme a una obra', tone: 'info' }]);
});

test('pending notices surface the review chip first without hiding daily actions', () => {
  const view = Header.describeWorksiteHeader(baseInput({
    email: 'ana@obra.do',
    projects: [{ id: 'P-1', name: 'Torre Norte' }],
    selectedProjectId: 'P-1',
    notices: [
      { id: 'event:0:roster', kind: 'roster', title: 'Personal actualizado', description: '2 cambios' },
      { id: 'event:1:attendance', kind: 'attendance', title: 'Asistencia corregida', description: '1 fecha' }
    ]
  }));
  assert.equal(view.state, 'pending');
  assert.equal(view.tone, 'warn');
  assert.equal(view.stateLabel, '2 por revisar');
  assert.equal(view.noticeCount, 2);
  assert.equal(view.noticesLabel, 'Avisos: 2 pendientes');
  assert.deepEqual(view.chips.map(chip => chip.action), ['review', 'send', 'roster']);
  assert.equal(view.notices.length, 2);
});

test('offline state wins over other signals and shows no action chips', () => {
  const view = Header.describeWorksiteHeader(baseInput({
    online: false,
    email: 'ana@obra.do',
    projects: [{ id: 'P-1', name: 'Torre Norte' }]
  }));
  assert.equal(view.state, 'offline');
  assert.equal(view.tone, 'warn');
  assert.equal(view.stateLabel, 'Sin conexión');
  assert.equal(view.workName, 'Torre Norte');
  assert.deepEqual(view.chips, []);
  assert.equal(view.noticesLabel, 'Avisos: todo al día');
});

test('collects projects, account, cloud events, local pending and staged rosters from the DOM', () => {
  const status = { dataset: { accountEmail: 'ana@obra.do', accountName: 'Ana' } };
  const projectSelect = {
    value: 'P-2',
    options: [
      { value: 'P-1', textContent: 'Torre Norte' },
      { value: 'P-2', textContent: 'Planta Sur' }
    ]
  };
  const updates = {
    dataset: {
      events: JSON.stringify([
        { kind: 'roster', title: 'Personal actualizado', description: 'Cambios en obra', count: 2 },
        { bad: true }
      ]),
      localPending: '2'
    }
  };
  const doc = {
    getElementById(id) {
      if (id === 'firebase-link-status') return status;
      if (id === 'supabase-mini-project') return projectSelect;
      if (id === 'cloud-field-updates') return updates;
      return null;
    }
  };
  const win = {
    navigator: { onLine: true },
    MiniP2PActivityUi: {
      stagedList: () => [{ peerId: 'sa-1', peerName: 'Supervisor', employeeCount: 1 }, { peerId: '' }]
    }
  };
  const input = Header.collectWorksiteHeaderInput(doc, win);
  assert.equal(input.online, true);
  assert.equal(input.email, 'ana@obra.do');
  assert.equal(input.accountName, 'Ana');
  assert.deepEqual(input.projects, [
    { id: 'P-1', name: 'Torre Norte' },
    { id: 'P-2', name: 'Planta Sur' }
  ]);
  assert.equal(input.selectedProjectId, 'P-2');
  assert.deepEqual(input.notices.map(notice => notice.kind), ['roster', 'roster', 'local']);
  assert.match(input.notices[0].title, /Personal de Supervisor listo para revisar/);
  assert.match(input.notices[0].description, /^1 empleado\./);
  assert.equal(input.notices[1].title, 'Personal actualizado');
  assert.equal(input.notices[1].description, 'Cambios en obra');
  assert.match(input.notices[2].description, /2 envíos guardados/);
  const offline = Header.collectWorksiteHeaderInput(doc, { navigator: { onLine: false } });
  assert.equal(offline.online, false);
  assert.equal(offline.notices.length, 2);
});

test('wiring: header has three permanent icon actions, guidance bar, notices dialog, CSS tokens and precache', () => {
  const html = read('index.html');
  const sw = read('sw.js');
  const source = read('src/mini-worksite-header.ts');
  assert.match(html, /class="top-nav"[\s\S]*id="btn-theme-quick"[\s\S]*id="section-title"[\s\S]*id="btn-attendance-link"[\s\S]*id="btn-worksite-notices"[\s\S]*id="btn-worksite-account"/);
  assert.match(html, /id="mini-guidance"[^>]*aria-live="polite"|id="mini-guidance"[\s\S]{0,600}aria-live="polite"/);
  assert.match(html, /id="mini-guidance"[\s\S]*id="mini-guidance-work"[\s\S]*id="mini-guidance-state"[\s\S]*id="mini-guidance-project"[\s\S]*id="mini-guidance-chips"/);
  assert.match(html, /id="btn-worksite-notices"[\s\S]*id="worksite-notices-count"[\s\S]*hidden/);
  assert.match(html, /id="worksite-notices-dialog"[\s\S]*id="worksite-notices-close"[\s\S]*id="worksite-notices-list"/);
  assert.match(html, /id="btn-worksite-account"[\s\S]*id="btn-worksite-account-initial"/);
  assert.match(html, /<script src="\.\/mini-worksite-header\.js"><\/script>/);
  assert.match(html, /MiniWorksiteHeader\??\.mount\(/);
  assert.match(sw, /'\.\/mini-worksite-header\.js'/);
  assert.doesNotMatch(source, /\.style\.[a-zA-Z]+\s*=/, 'no dynamic inline styles in generated HTML');
  assert.match(source, /aria-hidden/);
  assert.match(source, /inert/);
  assert.match(html, /\.mini-guidance-chip\s*\{[^}]*min-height:\s*44px/);
  assert.match(html, /\.mini-guidance-project\s*\{[^}]*min-height:\s*44px/);
  assert.match(html, /\.mini-header-actions[\s\S]*flex-wrap:\s*wrap|\.mini-guidance-chips\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(html, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*mini-guidance/);
});
