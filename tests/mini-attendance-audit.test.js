const test = require('node:test');
const assert = require('node:assert/strict');
const audit = require('../mini-attendance-audit.js');
const attendance = require('../attendance-repository.js');
const coordinator = require('../attendance-coordinator.js');
const miniData = require('../mini-data.js');
const sheetImport = require('../sheet-import.js');

function localStore() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key(i) { return [...data.keys()][i] || null; },
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); }
  };
}
const emp = { id: 'local-1', saProjectId: 'PRJ-1', saEmployeeId: 'EMP-1', name: 'Personal privado', number: '001' };
const date = '2026-12-21';
const session = { uid: 'editor-A', displayName: 'Ana' };
const device = { id: 'device-A', alias: 'Teléfono A' };
function setup(storage, target, employee = emp, user = () => session) {
  const raw = attendance.createAttendanceRepository({ storage: target });
  const queue = audit.createLocalQueue(storage);
  let seq = 0;
  const wrapped = audit.wrapRepository({
    repository: raw,
    getEmployee: () => employee,
    getActor: user,
    getDevice: () => device,
    localQueue: queue,
    getStorage: () => target,
    now: () => '2026-12-23T09:00:00.000Z',
    generateId: () => 'f7a45ab0-33b8-4000-8000-' + String(++seq).padStart(12,'0')
  });
  const ui = coordinator.createAttendanceCoordinator({ repository: wrapped, storage });
  return { raw, queue, wrapped, ui };
}

test('flujo real del coordinador: alta, edición y eliminación, no-op sin evento; restaura sin atribuir cambios', () => {
  const storage = localStore(), {raw, queue, ui} = setup(storage, storage);
  ui.recordAttendance(emp, date, 'present', 8);
  ui.recordAttendance(emp, date, 'present', 8);
  ui.recordAttendance(emp, date, 'present', 5.5);
  ui.recordAttendance(emp, date, 'absent', 0);
  ui.recordAttendance(emp, date, 'absent', 0);
  raw.importBatch({[date]:{'local-1':{status:'present',hours:11}}});
  raw.restoreSnapshot({attendance:{},tombstones:[]});
  const items = audit.createLocalQueue(storage).list();
  assert.deepEqual(items.map(x => x.event.eventType), ['attendance.mark', 'attendance.edit', 'attendance.clear']);
  assert.deepEqual(items[1].event.before, {status:'present',totalHours:8});
  assert.deepEqual(items[1].event.after, {status:'present',totalHours:5.5});
  assert.deepEqual(items[2].event.after, {status:'unmarked',totalHours:0});
  assert.deepEqual(items[0].event.actor, {uid:'editor-A',name:'Ana'});
  assert.deepEqual(items[0].event.device, device);
  assert.equal(items[0].event.employeeId, 'EMP-1');
  assert.equal(items[0].event.projectId, 'PRJ-1');
  assert.equal(items[0].event.date, date);
  assert.equal(JSON.stringify(items).includes('Personal privado'), false);
  assert.equal(queue.list().length, 3);
});

test('planilla local usa el repositorio auditado pero no inventa ausencias para celdas borradas', () => {
  const storage = localStore(), {wrapped, queue} = setup(storage, storage);
  sheetImport.applySheetImport({entries:[{line:1,employee:emp,changes:[
    {date,action:'set',hours:9},{date,action:'clear',hours:0}
  ]}]}, [1], wrapped);
  assert.deepEqual(queue.list().map(x=>x.event.eventType), ['attendance.mark','attendance.clear']);
});

test('modo local: no se reatribuye al iniciar sesión, sin vínculo exacto nunca se envía', async () => {
  const storage = localStore(), {ui,queue} = setup(storage, storage, {...emp,saEmployeeId:undefined},()=>null);
  ui.recordAttendance(emp,date,'present',8);
  const [item] = queue.list();
  assert.equal(item.remote, false);
  assert.equal(item.event.actor.uid, null);
  let sent = 0;
  await audit.flush({uid:session.uid,projectIds:['PRJ-1'],currentUid:()=>session.uid,list:()=>queue.list(),remove:ids=>queue.remove(ids),send:async()=>{sent++;return {accepted:[]};}});
  assert.equal(sent,0);
  assert.equal(queue.list().length,1);
});

test('un fallo al guardar la asistencia no produce un evento enviable', () => {
  const storage = localStore();
  const original = storage.setItem;
  storage.setItem = (key,value) => { if(key==='attendance') throw new Error('cuota'); original(key,value); };
  const {ui,queue,raw} = setup(storage,storage);
  assert.throws(()=>ui.recordAttendance(emp,date,'present',8),/cuota/);
  assert.equal(raw.getRecord(emp.id,date),null);
  assert.equal(queue.list().length,0);
});

test('IndexedDB: asistencia y evento se escriben juntos, no se informa persistencia tras fallo', async () => {
  const storage = localStore(), db = miniData.createMemoryBackend();
  let fail = true;
  const writes = [];
  const backend = {...db,write:async batch=>{if(fail)throw new Error('IDB');writes.push(batch);return db.write(batch);}};
  const target=miniData.createDayStorage({backend,fallback:storage});
  await target.hydrate();
  const {ui,queue}=setup(storage,target);
  ui.recordAttendance(emp,date,'present',8);
  await target.flush();
  assert.equal(target.isPersisted(),false);
  assert.deepEqual((await db.readAll()).days,{});
  assert.equal((await miniData.listAuditEvents(db)).length,0);
  assert.equal(queue.list().length,0);
  fail=false;
  await target.retry();
  assert.equal(target.isPersisted(),true);
  assert.equal(writes.length,1);
  assert.equal(writes[0].puts[0].records[emp.id].hours,8);
  assert.equal(Object.values(writes[0].meta).some(v=>v?.event?.eventType==='attendance.mark'),true);
  const [item]=await miniData.listAuditEvents(db);
  assert.equal(item.event.employeeId,'EMP-1');
  const next=miniData.createDayStorage({backend,fallback:storage});
  await next.hydrate();
  assert.equal(JSON.parse(next.getItem('attendance'))[date][emp.id].hours,8);
  await miniData.removeAuditEvents(db,[item.event.eventId]);
  assert.equal((await miniData.listAuditEvents(db)).length,0);
  assert.equal((await db.readAll()).days[date][emp.id].hours,8);
});

test('lotes exactos por cuenta/obra, máximo 50; recibos parciales y desconocidos, reintento con mismos IDs', async () => {
  const storage=localStore(),{ui,queue}=setup(storage,storage);
  for(let i=0;i<52;i++)ui.recordAttendance(emp,date,'present',i%2?7:8);
  const all=queue.list();
  const unrelated={...all[0],event:{...all[0].event,eventId:'other',actor:{uid:'editor-B',name:'Otro'}}};
  const otherProject={...all[0],event:{...all[0].event,eventId:'other-project',projectId:'PRJ-2'}};
  const local=[...queue.list(),unrelated,otherProject];
  const calls=[];
  let uid=session.uid;
  const removed=[];
  await audit.flush({uid,projectIds:['PRJ-1'],currentUid:()=>uid,list:()=>local,
    remove:ids=>{removed.push(...ids);queue.remove(ids);},
    send:async(project,events)=>{calls.push({project,events});return {accepted:[events[0].eventId,'other','other-project']};}});
  assert.deepEqual(calls.map(x=>x.events.length),[50,2]);
  assert.deepEqual(removed,[calls[0].events[0].eventId,calls[1].events[0].eventId]);
  const remaining=queue.list();
  await audit.flush({uid,projectIds:['PRJ-1'],currentUid:()=>uid,list:()=>remaining,remove:ids=>queue.remove(ids),
    send:async(_,events)=>{uid='changed';return {accepted:events.map(e=>e.eventId)};}});
  assert.equal(queue.list().length,50,'no retirar recibo al cambiar cuenta');
  uid=session.uid;
  await audit.flush({uid,projectIds:['PRJ-1'],currentUid:()=>uid,list:()=>queue.list(),remove:ids=>queue.remove(ids),
    send:async()=>{throw new Error('API anterior');}});
  assert.equal(queue.list().length,50);
});

test('borrado interrumpido completa la eliminación de eventos junto con jornadas al reabrir',async()=>{
  const storage=localStore(),db=miniData.createMemoryBackend();
  const first=miniData.createDayStorage({backend:db,fallback:storage});await first.hydrate();
  const {ui}=setup(storage,first);ui.recordAttendance(emp,date,'present',8);await first.flush();
  assert.equal((await miniData.listAuditEvents(db)).length,1);
  storage.setItem(miniData.RESET_KEY,'true'); // Simular cierre antes de procesar reset.
  const next=miniData.createDayStorage({backend:db,fallback:storage});await next.hydrate();
  assert.equal((await miniData.listAuditEvents(db)).length,0);
  assert.deepEqual((await db.readAll()).days,{});
});

test('la cola local conserva reservas no confirmadas y no expone correo como nombre',()=>{
  const storage=localStore(),{ui,queue}=setup(storage,storage,emp,()=>({uid:'ed',displayName:'correo@example.com'}));
  ui.recordAttendance(emp,date,'present',8);
  const [entry]=queue.list();
  assert.equal(entry.event.actor.name,null);
  queue.reserve({...entry,event:{...entry.event,eventId:'interrupted'}});
  assert.equal(queue.list().length,1);
  assert.equal(audit.createLocalQueue(storage).list().length,1);
  queue.clear();
  assert.equal(queue.list().length,0);
  assert.equal(storage.getItem('mini-audit-event-v1:interrupted'),null);
});


test('valores no compatibles quedan locales e invalidación de una ficha no bloquea las demás',async()=>{
  const storage=localStore(),{ui,queue}=setup(storage,storage);
  ui.recordAttendance(emp,date,'present',8);
  ui.recordAttendance(emp,date,'present',60);
  ui.recordAttendance(emp,date,'absent',0);
  ui.recordAttendance(emp,date,'present',7);
  const all=queue.list();
  assert.deepEqual(all.map(item=>item.remote),[true,false,false,true]);
  const first=all[0].event.eventId, last=all[3].event.eventId;
  await audit.flush({uid:session.uid,projectIds:['PRJ-1'],currentUid:()=>session.uid,list:()=>queue.list(),remove:ids=>queue.remove(ids),
    send:async(_,events)=>{
      if(events.some(event=>event.eventId===first))throw Object.assign(new Error('Ficha no válida'),{code:'PARAMETROS_INVALIDOS',status:422});
      return {accepted:events.map(event=>event.eventId)};
    }});
  assert.equal(queue.list().some(i=>i.event.eventId===last),false);
  assert.equal(queue.list().length,3);
});
