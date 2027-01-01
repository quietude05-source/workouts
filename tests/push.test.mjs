// Run with: node --no-warnings tests/push.test.mjs (Node 22.5 or newer, for its built-in SQLite)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { nextAt, sendDue } from '../push/worker.js';

const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(new URL('../push/schema.sql', import.meta.url), 'utf8'));
// the few D1 calls the worker uses
const DB = {
  prepare(q) {
    const run = (args) => ({
      run: async () => sql.prepare(q).run(...args), first: async () => sql.prepare(q).get(...args), all: async () => ({ results: sql.prepare(q).all(...args) })
    });
    return { bind: (...args) => run(q.includes('?1') ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : args) };
  }
};
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const env = {
  DB, APP_ORIGIN: 'https://app.test',
  VAPID_PUBLIC: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'),
  VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey))
};
const post = (path, body, origin = env.APP_ORIGIN) => worker.fetch(new Request(`https://w.test${path}`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) }), env);
const rows = () => sql.prepare('SELECT * FROM devices').all();
const iso = (time, zone, now) => new Date(nextAt(time, zone, Date.parse(now))).toISOString();

// time zones and clock changes
assert.equal(iso('19:00', 'Asia/Kolkata', '2027-01-01T10:00:00Z'), '2027-01-01T13:30:00.000Z');
assert.equal(iso('19:00', 'Asia/Kolkata', '2027-01-01T13:30:00Z'), '2027-01-02T13:30:00.000Z');
assert.equal(iso('08:00', 'America/New_York', '2027-03-13T14:00:00Z'), '2027-03-14T12:00:00.000Z'); // clocks went forward
assert.equal(iso('08:00', 'America/New_York', '2027-11-06T13:00:00Z'), '2027-11-07T13:00:00.000Z'); // and back
assert.equal(iso('00:10', 'Pacific/Auckland', '2027-01-01T11:30:00Z'), '2027-01-02T11:10:00.000Z');

// what is accepted
const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const on = { endpoint, time: '19:00', zone: 'Asia/Kolkata', skip: '' };
assert.equal((await post('/on', on)).status, 200);
assert.equal((await post('/on', { ...on, time: '20:00' })).status, 200);
assert.equal(rows().length, 1);
assert.equal(rows()[0].time, '20:00');
assert.equal((await post('/on', on, 'https://evil.test')).status, 404);
for (const bad of [{ endpoint: 'https://evil.test/x' }, { endpoint: 'https://fcm.googleapis.com.evil.test/' }, { time: '25:00' }, { zone: 'Nowhere/X' }, { skip: 'x' }]) {
  assert.equal((await post('/on', { ...on, ...bad })).status, 400, JSON.stringify(bad));
}

// sending
const sent = [];
let status = 201;
globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response(null, { status }); };
const due = Date.parse('2027-01-01T14:30:20Z');
const set = (patch) => { for (const [k, v] of Object.entries(patch)) sql.prepare(`UPDATE devices SET ${k} = ?`).run(v); };
set({ next_at: due - 20000 });
await sendDue(env, due - 60000);
assert.equal(sent.length, 0, 'not before its time');
await sendDue(env, due);
await sendDue(env, due + 60000);
assert.equal(sent.length, 1, 'once a day');
assert.equal(new Date(rows()[0].next_at).toISOString(), '2027-01-02T14:30:00.000Z');
const [, token] = sent[0].init.headers.Authorization.match(/^vapid t=(\S+), k=/);
const [head, claims, sig] = token.split('.');
assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');
assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${head}.${claims}`)));

set({ next_at: due - 20000, skip: '2027-01-01' });
await sendDue(env, due);
assert.equal(sent.length, 1, 'not when today is written down');
set({ next_at: due - 3 * 3600000, skip: '' });
await sendDue(env, due);
assert.equal(sent.length, 1, 'not hours late');
set({ next_at: due - 20000 });
status = 410;
await sendDue(env, due);
assert.equal(rows().length, 0, 'forgotten once the device says no');

await post('/on', on);
assert.equal((await post('/off', { endpoint })).status, 200);
assert.equal(rows().length, 0);
console.log('ok - reminder sender');
