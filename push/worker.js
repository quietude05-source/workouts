/*
 * Sends Chaze's daily reminder to browsers and iPhones (a Cloudflare Worker; see README.md).
 * It keeps, for each device: the address its browser gave for notifications, the time, the time zone and
 * the last day to skip. No name, no workouts. The message itself is empty; sw.js has the words.
 */
const BATCH = 40;             // the free plan allows 50 outgoing requests in one run
const LATE_MS = 2 * 3600000;  // after an outage, a reminder later than this waits for the next day
const TTL = 3 * 3600;         // how long a phone that is switched off can still get it, in seconds
const MAX_DEVICES = 20000;
// Only real notification services, so nobody can use this to make requests elsewhere.
const SERVICES = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

// ---------- time ----------
function local(ms, zone) {
  const p = {};
  for (const { type, value } of new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(ms)) p[type] = value;
  return { day: `${p.year}-${p.month}-${p.day}`, asUtc: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) };
}
/** The next moment after `now` when it is `time` in that zone, also across clock changes. */
export function nextAt(time, zone, now) {
  const [h, m] = time.split(':').map(Number);
  const [y, mo, d] = local(now, zone).day.split('-').map(Number);
  for (let i = 0; ; i++) {
    const wall = Date.UTC(y, mo - 1, d + i, h, m);
    let at = wall - (local(wall, zone).asUtc - wall);
    at = wall - (local(at, zone).asUtc - at);
    if (at > now) return at;
  }
}

// ---------- requests from the app ----------
const valid = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return endpoint.length < 1000 && u.protocol === 'https:' && !u.port && SERVICES.test(u.hostname);
  } catch (e) { return false; }
};
function validZone(zone) {
  try { return typeof zone === 'string' && zone.length < 60 && !!new Intl.DateTimeFormat('en', { timeZone: zone }); } catch (e) { return false; }
}

async function handle(request, env) {
  const { pathname } = new URL(request.url);
  if (request.method === 'GET' && pathname === '/key') return new Response(env.VAPID_PUBLIC);
  if (request.method !== 'POST' || request.headers.get('Origin') !== env.APP_ORIGIN) return new Response('no', { status: 404 });
  const text = await request.text();
  let b = null;
  try { b = text.length < 2000 ? JSON.parse(text) : null; } catch (e) { /* refused below */ }
  if (!b || typeof b.endpoint !== 'string' || !valid(b.endpoint)) return new Response('bad', { status: 400 });

  if (pathname === '/off') {
    await env.DB.prepare('DELETE FROM devices WHERE endpoint = ?').bind(b.endpoint).run();
    return new Response('ok');
  }
  if (pathname !== '/on' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) || !validZone(b.zone) || !/^(\d{4}-\d\d-\d\d)?$/.test(b.skip)) return new Response('bad', { status: 400 });
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE endpoint != ?').bind(b.endpoint).first();
  if (n >= MAX_DEVICES) return new Response('full', { status: 503 });
  await env.DB.prepare('INSERT INTO devices (endpoint, time, zone, skip, next_at) VALUES (?1, ?2, ?3, ?4, ?5) ' +
    'ON CONFLICT (endpoint) DO UPDATE SET time = ?2, zone = ?3, skip = ?4, next_at = ?5')
    .bind(b.endpoint, b.time, b.zone, b.skip, nextAt(b.time, b.zone, Date.now())).run();
  return new Response('ok');
}

// ---------- sending ----------
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** The signed note that tells a notification service who is sending (VAPID). */
async function pass(origin, env, now) {
  const part = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.APP_ORIGIN })}`;
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${b64url(signed)}, k=${env.VAPID_PUBLIC}`;
}

export async function sendDue(env, now = Date.now()) {
  const { results } = await env.DB.prepare('SELECT * FROM devices WHERE next_at <= ? ORDER BY next_at LIMIT ?').bind(now, BATCH).all();
  const passes = {};
  await Promise.all(results.map(async (d) => {
    // moved on first: if something fails below, a reminder is missed rather than sent every minute
    await env.DB.prepare('UPDATE devices SET next_at = ? WHERE endpoint = ?').bind(nextAt(d.time, d.zone, now), d.endpoint).run();
    if (d.skip === local(now, d.zone).day || now - d.next_at > LATE_MS) return;
    const { origin } = new URL(d.endpoint);
    passes[origin] = passes[origin] || pass(origin, env, now);
    const res = await fetch(d.endpoint, { method: 'POST', headers: { Authorization: await passes[origin], TTL: String(TTL), Urgency: 'normal' } });
    if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM devices WHERE endpoint = ?').bind(d.endpoint).run(); // turned off on the device
    else if (!res.ok) console.warn('not sent', origin, res.status);
  }));
}

export default {
  async fetch(request, env) {
    let res;
    try { res = await handle(request, env); } catch (e) { console.error(e); res = new Response('error', { status: 500 }); }
    res.headers.set('Access-Control-Allow-Origin', env.APP_ORIGIN);
    return res;
  },
  async scheduled(event, env) { await sendDue(env); }
};
