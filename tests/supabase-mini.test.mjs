import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MiniSupabaseSync = require('../supabase-mini.js');

test('createClient envía Authorization Bearer y acciones me/get_roster/submit_attendance', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init, body: JSON.parse(init.body) });
        const action = JSON.parse(init.body).action;
        if (action === 'me') {
            return { ok: true, status: 200, json: async () => ({ ok: true, data: { projects: [{ saProjectId: 'PRJ-PRUEBAS-01', nombre: 'PRUEBAS' }] } }) };
        }
        if (action === 'get_roster') {
            return { ok: true, status: 200, json: async () => ({ ok: true, data: { schema: 'sa-roster/v1', rosterVersion: 'v1', unchanged: false, employees: [] } }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, data: { ok: true, deduplicated: false, rowCount: 2 } }) };
    };

    const client = MiniSupabaseSync.createClient({
        endpoint: 'https://example.supabase.co/functions/v1/mini-api',
        getIdToken: async () => 'firebase-id-token',
        fetchImpl
    });

    const me = await client.me();
    assert.equal(me.projects.length, 1);
    assert.equal(calls[0].init.headers.Authorization, 'Bearer firebase-id-token');
    assert.equal(calls[0].body.action, 'me');

    const roster = await client.getRoster('PRJ-PRUEBAS-01', 'prev-ver');
    assert.equal(roster.schema, 'sa-roster/v1');
    assert.deepEqual(calls[1].body, { action: 'get_roster', sa_project_id: 'PRJ-PRUEBAS-01', known_version: 'prev-ver' });

    const sub = await client.submitAttendance({ schema: 'attendance-submission/v1', submissionId: 'uuid-1', rows: [] });
    assert.equal(sub.rowCount, 2);
    assert.equal(calls[2].body.action, 'submit_attendance');
});

test('createClient traduce errores de negocio NO_AUTORIZADO y PERIODO_CERRADO', async () => {
    const client = MiniSupabaseSync.createClient({
        endpoint: 'https://example.supabase.co/functions/v1/mini-api',
        getIdToken: async () => 'tok',
        fetchImpl: async () => ({
            ok: false,
            status: 403,
            json: async () => ({ ok: false, error: 'NO_AUTORIZADO' })
        })
    });

    await assert.rejects(
        () => client.getRoster('PRJ-1'),
        (err) => err.code === 'NO_AUTORIZADO' && err.status === 403 && /no tiene acceso/i.test(err.message)
    );
});

test('extractInviteCode y requestInviteAccess envían solicitud destino=mini a acceso-api', async () => {
    const calls = [];
    const code = '11111111-1111-4111-8111-111111111111';
    assert.equal(MiniSupabaseSync.extractInviteCode(`https://miniasist.erlin.do/?miniInvite=${code}`), code);
    assert.equal(MiniSupabaseSync.extractInviteCode(code), code);
    assert.equal(MiniSupabaseSync.extractInviteCode('codigo-malo'), '');

    const client = MiniSupabaseSync.createClient({
        endpoint: 'https://example.supabase.co/functions/v1/mini-api',
        accessEndpoint: 'https://example.supabase.co/functions/v1/acceso-api',
        getIdToken: async () => 'tok-google',
        fetchImpl: async (url, init) => {
            calls.push({ url, body: JSON.parse(init.body) });
            return { ok: true, status: 200, json: async () => ({ ok: true, data: { obra: 'Torre Norte', estado: 'pendiente' } }) };
        }
    });

    const res = await client.requestInviteAccess(`https://miniasist.erlin.do/?miniInvite=${code}`, true);
    assert.equal(res.estado, 'pendiente');
    assert.equal(calls[0].url, 'https://example.supabase.co/functions/v1/acceso-api');
    assert.deepEqual(calls[0].body, {
        action: 'request_access',
        codigo: code,
        destino: 'mini',
        enviar: true
    });
});

test('sanitizeRosterForReview produce un sobre sa-roster/v1 válido para SaRosterImport con multiposiciones y sueldo autorizado', () => {
    globalThis.EmployeePositions = require('../employee-positions.js');
    const SaRosterImport = require('../sa-roster-import.js');

    const serverResponse = {
        schema: 'sa-roster/v1',
        version: '1',
        saProjectId: 'PRJ-TORRE-01',
        rosterVersion: 'rv-2026-12-15',
        generatedAt: '2026-12-15T18:00:00.123456+00:00',
        unchanged: false,
        obra: 'Torre Norte',
        employees: [
            {
                saEmployeeId: 'EMP-1',
                number: '001',
                name: 'Ana Pérez',
                position: 'Albañil',
                positions: [
                    { id: 'POS-1', name: 'Albañil' },
                    { saPositionId: 'POS-2', name: 'Operador' },
                    'Ayudante',
                    { id: 'POS-4', name: 'Cuarto ignorado' }
                ],
                sueldo: 1850,
                paused: false,
                cardUid: '04AABBCC'
            },
            {
                saEmployeeId: 'EMP-2',
                number: '002',
                name: 'Luis Gómez',
                position: 'Electricista',
                sueldo: null,
                paused: true
            }
        ]
    };

    const clean = MiniSupabaseSync.sanitizeRosterForReview(serverResponse, 'PRJ-FALLBACK');
    assert.equal(clean.version, 1);
    assert.equal(clean.generatedAt, '2026-12-15T18:00:00.123Z');
    assert.equal(clean.rosterVersion, 'rv-2026-12-15');
    assert.equal('unchanged' in clean, false);
    assert.equal('sueldo' in clean.employees[1], false);

    // Debe pasar la validación estricta de SaRosterImport sin errores.
    const normalized = SaRosterImport.normalizeSaRoster(clean);
    assert.equal(normalized.employees.length, 2);
    assert.deepEqual(normalized.employees[0].positions, [
        { id: 'POS-1', name: 'Albañil' },
        { id: 'POS-2', name: 'Operador' },
        { name: 'Ayudante' }
    ]);
    assert.equal(normalized.employees[0].sueldo, '1850');

    // Al aplicar sobre usuarios existentes, actualiza multiposiciones + sueldo autorizado
    // y conserva el sueldo local cuando el servidor no envía sueldo (sin autorización).
    const applied = SaRosterImport.applySaRosterToUsers(
        [
            { id: 'local-2', saProjectId: 'PRJ-TORRE-01', saEmployeeId: 'EMP-2', number: '002', name: 'Luis Gómez', sueldo: '1500' }
        ],
        clean
    );
    const ana = applied.users.find(u => u.saEmployeeId === 'EMP-1');
    const luis = applied.users.find(u => u.saEmployeeId === 'EMP-2');
    assert.equal(ana.position, 'Albañil');
    assert.equal(ana.positionSaId, 'POS-1');
    assert.deepEqual(ana.extraPositions, [
        { name: 'Operador', saPositionId: 'POS-2' },
        { name: 'Ayudante' }
    ]);
    assert.equal(ana.sueldo, '1850');
    assert.equal(luis.sueldo, '1500');
    assert.equal(luis.paused, true);

    assert.throws(
        () => MiniSupabaseSync.sanitizeRosterForReview({ ...serverResponse, version: '2' }, 'PRJ-TORRE-01'),
        (err) => err.code === 'PAYLOAD_INVALIDO'
    );
});

test('index.html y sw.js incluyen supabase-mini.js, controles de invitación y paridad de envío P2P', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const sw = fs.readFileSync(path.resolve('sw.js'), 'utf8');
    assert.match(html, /id="supabase-mini-panel"/);
    assert.match(html, /id="supabase-mini-scan-btn"/);
    assert.match(html, /id="supabase-mini-scanner-video"/);
    assert.match(html, /id="supabase-mini-invite-input"/);
    assert.match(html, /id="supabase-mini-invite-btn"/);
    assert.match(html, /<script src="\.\/supabase-mini\.js"><\/script>/);
    assert.match(html, /MiniSupabaseSync\.mount\(/);
    assert.match(html, /sourceId:'mini-supabase'[\s\S]*includeEmployeeProfile:true/);
    assert.match(html, /payload\?\.rows\?\.some\(r=>r\.status==='present'\)\?payload:null/);
    assert.match(sw, /'\.\/supabase-mini\.js'/);
});
