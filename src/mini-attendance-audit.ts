// Capture only local mutation entry points; imports/restores of remote snapshots
// continue to use the raw repository. Shared wire envelope: audit event v1.
interface MiniAuditSnapshot {
  status: 'present' | 'unmarked';
  totalHours: number;
}
interface MiniAuditEvent {
  schemaVersion: 1;
  eventId: string;
  source: 'mini';
  eventType: 'attendance.mark' | 'attendance.edit' | 'attendance.clear';
  projectId: string;
  employeeId: string;
  date: string;
  occurredAt: string;
  actor: { uid: string | null; name: string | null };
  device: { id: string | null; alias: string | null };
  before: MiniAuditSnapshot;
  after: MiniAuditSnapshot;
}
interface MiniAuditQueuedEvent {
  remote: boolean;
  event: MiniAuditEvent;
}
interface MiniAuditEmployee {
  id: string;
  saProjectId?: unknown;
  saEmployeeId?: unknown;
  workContextId?: unknown;
}
type MiniAuditStatus = 'present' | 'absent' | 'pending';
type MiniAuditStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;
interface MiniAuditLocalQueue {
  list(): MiniAuditQueuedEvent[];
  reserve(item: MiniAuditQueuedEvent): void;
  commit(item: MiniAuditQueuedEvent): void;
  remove(ids: string[]): void;
  clear(): void;
}
interface MiniAuditRepository {
  getRecord(employeeId: string, date: string): { status?: unknown; hours?: unknown } | null;
  setRecord(employeeId: string, date: string, status: MiniAuditStatus, hours?: number): unknown;
}
interface MiniAuditOptions<T extends MiniAuditRepository> {
  repository: T;
  getEmployee(id: string): MiniAuditEmployee | null;
  getActor(): { uid?: unknown; displayName?: unknown } | null;
  getDevice(): { id?: unknown; alias?: unknown };
  localQueue: MiniAuditLocalQueue;
  getStorage(): { getItem(key: string): string | null; enqueueAudit?(item: MiniAuditQueuedEvent): void };
  now?: () => string;
  generateId?: () => string;
}

(function exposeMiniAttendanceAudit(root: any, factory: () => unknown) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.MiniAttendanceAudit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const PREFIX = 'mini-audit-event-v1:';

  function canonical(value: unknown): string | null {
    if (typeof value !== 'string' || !value || value.length > 128 || /[\s\x00-\x1f\x7f]/.test(value)) return null;
    return value;
  }

  // A configurable alias may contain an email address. Do not include it.
  function label(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const cleaned = value.trim();
    if (!cleaned || cleaned.includes('@') || /[\x00-\x1f\x7f]/.test(cleaned)) return null;
    return cleaned.slice(0, 120);
  }

  function snapshot(record: { status?: unknown; hours?: unknown } | null): MiniAuditSnapshot {
    const hours = Number(record?.hours);
    return record?.status === 'present' && Number.isFinite(hours) && hours > 0
      ? { status: 'present', totalHours: hours }
      : { status: 'unmarked', totalHours: 0 };
  }

  function validSnapshot(value: MiniAuditSnapshot | undefined): boolean {
    return !!value && (value.status === 'present' || value.status === 'unmarked') &&
      Number.isFinite(value.totalHours) && value.totalHours >= 0 && value.totalHours <= 48 &&
      (value.status === 'present' ? value.totalHours > 0 : value.totalHours === 0);
  }

  function canSend(item: MiniAuditQueuedEvent, uid: string, allowed: Set<string>): boolean {
    const event = item?.event;
    return item?.remote === true && event?.schemaVersion === 1 && event.source === 'mini' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.eventId) &&
      ['attendance.mark','attendance.edit','attendance.clear'].includes(event.eventType) &&
      event.actor?.uid === uid && allowed.has(event.projectId) &&
      !!canonical(event.projectId) && !!canonical(event.employeeId) && !!canonical(event.device?.id) &&
      !event.projectId.startsWith('local:') && !event.employeeId.startsWith('local:') &&
      /^\d{4}-\d{2}-\d{2}$/.test(event.date) && Number.isFinite(Date.parse(event.date)) &&
      new Date(event.date).toISOString().slice(0,10) === event.date && Number.isFinite(Date.parse(event.occurredAt)) &&
      validSnapshot(event.before) && validSnapshot(event.after);
  }

  function createLocalQueue(storage: MiniAuditStorage): MiniAuditLocalQueue {
    function keys() {
      const result: string[] = [];
      for (let i = 0; i < storage.length; ++i) {
        const key = storage.key(i);
        if (key?.startsWith(PREFIX)) result.push(key);
      }
      return result;
    }
    return {
      list() {
        const items: MiniAuditQueuedEvent[] = [];
        for (const key of keys()) {
          try {
            const value = JSON.parse(storage.getItem(key) || 'null');
            // A terminated operation cannot be attributed with certainty.
            // Retain its reservation locally, but never send it as an edit.
            if (value?.state === 'ready' && value.item?.event?.eventId === key.slice(PREFIX.length)) items.push(value.item);
          } catch { /* keep unreadable entries intact */ }
        }
        return items;
      },
      reserve(item) {
        const key = PREFIX + item.event.eventId;
        if (storage.getItem(key) !== null) throw new Error('El identificador de auditoría ya existe.');
        storage.setItem(key, JSON.stringify({ state: 'preparing', item }));
      },
      commit(item) {
        // This replaces the longer reservation with a smaller committed value.
        storage.setItem(PREFIX + item.event.eventId, JSON.stringify({ state: 'ready', item }));
      },
      remove(ids) { for (const id of ids) storage.removeItem(PREFIX + id); },
      clear() { for (const key of keys()) storage.removeItem(key); }
    };
  }

  function wrapRepository<T extends MiniAuditRepository>(options: MiniAuditOptions<T>) {
    const repo = options.repository;
    return {
      ...repo,
      setRecord(employeeId: string, date: string, status: MiniAuditStatus, hours = 8) {
        const before = snapshot(repo.getRecord(employeeId, date));
        // Match the existing repository normalization. Mini has no separate
        // certified absence record: deleting a present mark makes it unmarked.
        const after = snapshot({ status, hours: parseFloat(String(hours)) || 8 });
        const mutate = () => repo.setRecord(employeeId, date, status, hours);
        if (before.status === after.status && before.totalHours === after.totalHours) return mutate();
        const employee = options.getEmployee(employeeId);
        const projectId = canonical(employee?.saProjectId);
        const remoteEmployeeId = canonical(employee?.saEmployeeId);
        const user = options.getActor();
        const actor = { uid: canonical(user?.uid), name: label(user?.displayName) };
        const identity = options.getDevice();
        const device = { id: canonical(identity.id), alias: label(identity.alias) };
        const linked = Boolean(projectId && remoteEmployeeId);
        const event: MiniAuditEvent = {
          schemaVersion: 1,
          eventId: (options.generateId || (() => crypto.randomUUID()))(),
          source: 'mini',
          eventType: after.status === 'unmarked' ? 'attendance.clear' : before.status === 'unmarked' ? 'attendance.mark' : 'attendance.edit',
          projectId: linked ? projectId! : 'local:' + (canonical(employee?.workContextId) || 'unassigned'),
          employeeId: linked ? remoteEmployeeId! : 'local:' + employeeId,
          date, occurredAt: (options.now || (() => new Date().toISOString()))(),
          actor, device, before, after
        };
        const item = { remote: linked && Boolean(actor.uid && device.id) && validSnapshot(before) && validSnapshot(after), event };
        const target = options.getStorage();
        if (target.enqueueAudit) {
          const result = mutate();
          // The storage batch contains these events and the actual day writes
          // in the same IndexedDB transaction, not separate async saves.
          target.enqueueAudit(item);
          return result;
        }
        options.localQueue.reserve(item);
        let result: unknown;
        try {
          result = mutate();
        } catch (error) {
          // If the previous state is unchanged the reservation is unnecessary.
          // For an uncertain partial write preserve it, never publish it.
          const current = snapshot(repo.getRecord(employeeId, date));
          if (current.status === before.status && current.totalHours === before.totalHours) options.localQueue.remove([event.eventId]);
          throw error;
        }
        options.localQueue.commit(item);
        return result;
      }
    };
  }

  interface FlushOptions {
    uid: string;
    projectIds: string[];
    currentUid(): string | null;
    list(): MiniAuditQueuedEvent[] | Promise<MiniAuditQueuedEvent[]>;
    remove(ids: string[]): void | Promise<void>;
    send(projectId: string, events: MiniAuditEvent[]): Promise<unknown>;
  }
  async function flush(options: FlushOptions) {
    if (!options.uid || options.currentUid() !== options.uid) return { accepted: 0, pending: 0, failed: false };
    const allowed = new Set(options.projectIds);
    const pending = (await options.list()).filter(item => canSend(item, options.uid, allowed));
    let accepted = 0;
    let failed = false;
    async function sendBatch(project: string, batch: MiniAuditEvent[]): Promise<boolean> {
      if (options.currentUid() !== options.uid) { failed = true; return false; }
      try {
        const receipt = await options.send(project, batch) as { accepted?: unknown };
        if (options.currentUid() !== options.uid) { failed = true; return false; }
        if (!Array.isArray(receipt?.accepted)) { failed = true; return false; }
        const known = new Set(receipt.accepted);
        const ids = batch.map(event => event.eventId).filter(id => known.has(id));
        if (ids.length) { await options.remove(ids); accepted += ids.length; }
        if (ids.length < batch.length) failed = true;
        return true;
      } catch (error) {
        failed = true;
        const apiError = error as { code?: unknown; status?: unknown };
        // A legacy or now-unlinked record might be rejected by the server.
        // Isolate only explicit invalid-parameter responses, never split on
        // network errors, older API responses or permission denials.
        if (apiError?.status === 422 && apiError?.code === 'PARAMETROS_INVALIDOS') {
          if (batch.length === 1) return true;
          const midpoint = Math.floor(batch.length / 2);
          if (!await sendBatch(project, batch.slice(0, midpoint))) return false;
          return sendBatch(project, batch.slice(midpoint));
        }
        return false;
      }
    }
    // Preserve stable capture order within each exact worksite. No relabelling
    // or reassociation if the current roster/session changes.
    for (const project of allowed) {
      const events = pending.filter(item => item.event.projectId === project).map(item => item.event);
      for (let offset = 0; offset < events.length; offset += 50) {
        if (options.currentUid() !== options.uid) return { accepted, pending: pending.length - accepted, failed: true };
        const batch = events.slice(offset, offset + 50);
        if (!await sendBatch(project, batch)) break;
      }
    }
    return { accepted, pending: pending.length - accepted, failed };
  }

  return { createLocalQueue, wrapRepository, flush };
});
