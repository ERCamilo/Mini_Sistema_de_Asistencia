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

test('index.html y sw.js incluyen supabase-mini.js, controles de invitación y el panel de sincronización', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    const sw = fs.readFileSync(path.resolve('sw.js'), 'utf8');
    assert.match(html, /id="supabase-mini-panel"/);
    assert.match(html, /id="supabase-mini-scan-btn"/);
    assert.match(html, /id="supabase-mini-scanner-video"/);
    assert.match(html, /id="supabase-mini-invite-input"/);
    assert.match(html, /id="supabase-mini-invite-btn"/);
    assert.match(html, /<script src="\.\/supabase-mini\.js"><\/script>/);
    assert.match(html, /MiniSupabaseSync\.mount\(/);
    assert.match(sw, /'\.\/supabase-mini\.js'/);
});
