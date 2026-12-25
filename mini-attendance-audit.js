"use strict";
(function exposeMiniAttendanceAudit(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module && module.exports)
        module.exports = api;
    if (root)
        root.MiniAttendanceAudit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const PREFIX = 'mini-audit-event-v1:';
    function canonical(value) {
        if (typeof value !== 'string' || !value || value.length > 128 || /[\s\x00-\x1f\x7f]/.test(value))
            return null;
        return value;
    }
    // A configurable alias may contain an email address. Do not include it.
    function label(value) {
        if (typeof value !== 'string')
            return null;
        const cleaned = value.trim();
        if (!cleaned || cleaned.includes('@') || /[\x00-\x1f\x7f]/.test(cleaned))
            return null;
        return cleaned.slice(0, 120);
    }
    function snapshot(record) {
        const hours = Number(record === null || record === void 0 ? void 0 : record.hours);
        return (record === null || record === void 0 ? void 0 : record.status) === 'present' && Number.isFinite(hours) && hours > 0
            ? { status: 'present', totalHours: hours }
            : { status: 'unmarked', totalHours: 0 };
    }
    function validSnapshot(value) {
        return !!value && (value.status === 'present' || value.status === 'unmarked') &&
            Number.isFinite(value.totalHours) && value.totalHours >= 0 && value.totalHours <= 48 &&
            (value.status === 'present' ? value.totalHours > 0 : value.totalHours === 0);
    }
    function canSend(item, uid, allowed) {
        var _a, _b;
        const event = item === null || item === void 0 ? void 0 : item.event;
        return (item === null || item === void 0 ? void 0 : item.remote) === true && (event === null || event === void 0 ? void 0 : event.schemaVersion) === 1 && event.source === 'mini' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.eventId) &&
            ['attendance.mark', 'attendance.edit', 'attendance.clear'].includes(event.eventType) &&
            ((_a = event.actor) === null || _a === void 0 ? void 0 : _a.uid) === uid && allowed.has(event.projectId) &&
            !!canonical(event.projectId) && !!canonical(event.employeeId) && !!canonical((_b = event.device) === null || _b === void 0 ? void 0 : _b.id) &&
            !event.projectId.startsWith('local:') && !event.employeeId.startsWith('local:') &&
            /^\d{4}-\d{2}-\d{2}$/.test(event.date) && Number.isFinite(Date.parse(event.date)) &&
            new Date(event.date).toISOString().slice(0, 10) === event.date && Number.isFinite(Date.parse(event.occurredAt)) &&
            validSnapshot(event.before) && validSnapshot(event.after);
    }
    function createLocalQueue(storage) {
        function keys() {
            const result = [];
            for (let i = 0; i < storage.length; ++i) {
                const key = storage.key(i);
                if (key === null || key === void 0 ? void 0 : key.startsWith(PREFIX))
                    result.push(key);
            }
            return result;
        }
        return {
            list() {
                var _a, _b;
                const items = [];
                for (const key of keys()) {
                    try {
                        const value = JSON.parse(storage.getItem(key) || 'null');
                        // A terminated operation cannot be attributed with certainty.
                        // Retain its reservation locally, but never send it as an edit.
                        if ((value === null || value === void 0 ? void 0 : value.state) === 'ready' && ((_b = (_a = value.item) === null || _a === void 0 ? void 0 : _a.event) === null || _b === void 0 ? void 0 : _b.eventId) === key.slice(PREFIX.length))
                            items.push(value.item);
                    }
                    catch { /* keep unreadable entries intact */ }
                }
                return items;
            },
            reserve(item) {
                const key = PREFIX + item.event.eventId;
                if (storage.getItem(key) !== null)
                    throw new Error('El identificador de auditoría ya existe.');
                storage.setItem(key, JSON.stringify({ state: 'preparing', item }));
            },
            commit(item) {
                // This replaces the longer reservation with a smaller committed value.
                storage.setItem(PREFIX + item.event.eventId, JSON.stringify({ state: 'ready', item }));
            },
            remove(ids) { for (const id of ids)
                storage.removeItem(PREFIX + id); },
            clear() { for (const key of keys())
                storage.removeItem(key); }
        };
    }
    function wrapRepository(options) {
        const repo = options.repository;
        return {
            ...repo,
            setRecord(employeeId, date, status, hours = 8) {
                const before = snapshot(repo.getRecord(employeeId, date));
                // Match the existing repository normalization. Mini has no separate
                // certified absence record: deleting a present mark makes it unmarked.
                const after = snapshot({ status, hours: parseFloat(String(hours)) || 8 });
                const mutate = () => repo.setRecord(employeeId, date, status, hours);
                if (before.status === after.status && before.totalHours === after.totalHours)
                    return mutate();
                const employee = options.getEmployee(employeeId);
                const projectId = canonical(employee === null || employee === void 0 ? void 0 : employee.saProjectId);
                const remoteEmployeeId = canonical(employee === null || employee === void 0 ? void 0 : employee.saEmployeeId);
                const user = options.getActor();
                const actor = { uid: canonical(user === null || user === void 0 ? void 0 : user.uid), name: label(user === null || user === void 0 ? void 0 : user.displayName) };
                const identity = options.getDevice();
                const device = { id: canonical(identity.id), alias: label(identity.alias) };
                const linked = Boolean(projectId && remoteEmployeeId);
                const event = {
                    schemaVersion: 1,
                    eventId: (options.generateId || (() => crypto.randomUUID()))(),
                    source: 'mini',
                    eventType: after.status === 'unmarked' ? 'attendance.clear' : before.status === 'unmarked' ? 'attendance.mark' : 'attendance.edit',
                    projectId: linked ? projectId : 'local:' + (canonical(employee === null || employee === void 0 ? void 0 : employee.workContextId) || 'unassigned'),
                    employeeId: linked ? remoteEmployeeId : 'local:' + employeeId,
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
                let result;
                try {
                    result = mutate();
                }
                catch (error) {
                    // If the previous state is unchanged the reservation is unnecessary.
                    // For an uncertain partial write preserve it, never publish it.
                    const current = snapshot(repo.getRecord(employeeId, date));
                    if (current.status === before.status && current.totalHours === before.totalHours)
                        options.localQueue.remove([event.eventId]);
                    throw error;
                }
                options.localQueue.commit(item);
                return result;
            }
        };
    }
    async function flush(options) {
        if (!options.uid || options.currentUid() !== options.uid)
            return { accepted: 0, pending: 0, failed: false };
        const allowed = new Set(options.projectIds);
        const pending = (await options.list()).filter(item => canSend(item, options.uid, allowed));
        let accepted = 0;
        let failed = false;
        async function sendBatch(project, batch) {
            if (options.currentUid() !== options.uid) {
                failed = true;
                return false;
            }
            try {
                const receipt = await options.send(project, batch);
                if (options.currentUid() !== options.uid) {
                    failed = true;
                    return false;
                }
                if (!Array.isArray(receipt === null || receipt === void 0 ? void 0 : receipt.accepted)) {
                    failed = true;
                    return false;
                }
                const known = new Set(receipt.accepted);
                const ids = batch.map(event => event.eventId).filter(id => known.has(id));
                if (ids.length) {
                    await options.remove(ids);
                    accepted += ids.length;
                }
                if (ids.length < batch.length)
                    failed = true;
                return true;
            }
            catch (error) {
                failed = true;
                const apiError = error;
                // A legacy or now-unlinked record might be rejected by the server.
                // Isolate only explicit invalid-parameter responses, never split on
                // network errors, older API responses or permission denials.
                if ((apiError === null || apiError === void 0 ? void 0 : apiError.status) === 422 && (apiError === null || apiError === void 0 ? void 0 : apiError.code) === 'PARAMETROS_INVALIDOS') {
                    if (batch.length === 1)
                        return true;
                    const midpoint = Math.floor(batch.length / 2);
                    if (!await sendBatch(project, batch.slice(0, midpoint)))
                        return false;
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
                if (options.currentUid() !== options.uid)
                    return { accepted, pending: pending.length - accepted, failed: true };
                const batch = events.slice(offset, offset + 50);
                if (!await sendBatch(project, batch))
                    break;
            }
        }
        return { accepted, pending: pending.length - accepted, failed };
    }
    return { createLocalQueue, wrapRepository, flush };
});
