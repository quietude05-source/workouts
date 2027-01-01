/*
 * Name + password accounts, so a journal comes back after a reinstall or on a new phone.
 *
 * Everything is locked on this device before it leaves:
 *  - the password is never sent or stored; two keys are derived from it (PBKDF2)
 *  - one key only proves who you are to the server, the other encrypts the journal (AES-GCM)
 *  - the server (the owner's Apps Script, see stats/) keeps scrambled text it cannot read
 * So a forgotten password cannot be reset.
 */
(function (DB) {
  const SESSION_KEY = 'chaze.account';
  const USAGE_ID_KEY = 'chaze.usage.id';
  const ROUNDS = 600000;
  const MIN_PASSWORD = 6;
  const PUSH_WAIT_MS = 2500;

  let session = null;   // { name, user, auth, key, rev, pending, saved }
  let running = null;   // the sync in progress
  let timer = null;
  let merging = false;
  let problem = '';
  const listeners = new Set();

  // trying the app out on your own computer must not write to the real sheet
  const localCopy = () => /^(localhost|127\.0\.0\.1|)$/.test(location.hostname) && DB.config.SYNC_URL.includes('script.google.com');
  const configured = () => !!DB.config.SYNC_URL && !localCopy() && !!(window.crypto && crypto.subtle);

  function read() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
  }
  function write() {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* storage full or blocked: stay signed in until the app closes */ }
    for (const fn of listeners) fn();
  }

  // ---------- locking and unlocking ----------
  const text = new TextEncoder();
  const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  function toBase64(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
  }
  const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const tidyName = (name) => String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ');

  async function derive(name, password) {
    const who = tidyName(name).toLowerCase(); // capitals in the name do not matter
    const material = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(`chaze.v1|${who}`), iterations: ROUNDS }, material, 512));
    return {
      user: hex(await crypto.subtle.digest('SHA-256', text.encode(`chaze-name|${who}`))),
      auth: hex(bits.subarray(0, 32)),
      key: toBase64(bits.subarray(32))
    };
  }
  const aesKey = (key) => crypto.subtle.importKey('raw', fromBase64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const squeeze = async (bytes, Stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('gzip'))).arrayBuffer());

  /** The journal as locked text: [packed?][iv][encrypted]. */
  async function seal(key) {
    let usageId = null;
    try { usageId = localStorage.getItem(USAGE_ID_KEY); } catch (e) { /* private mode */ }
    let bytes = text.encode(JSON.stringify({ userId: usageId, data: DB.store.data }));
    const packed = typeof CompressionStream === 'function';
    if (packed) bytes = await squeeze(bytes, CompressionStream);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key), bytes));
    const out = new Uint8Array(13 + locked.length);
    out[0] = packed ? 1 : 0;
    out.set(iv, 1);
    out.set(locked, 13);
    return toBase64(out);
  }
  async function open(sealed, key) {
    const all = fromBase64(sealed);
    let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(1, 13) }, await aesKey(key), all.subarray(13)));
    if (all[0] === 1) {
      if (typeof DecompressionStream !== 'function') throw new Error('old-browser');
      bytes = await squeeze(bytes, DecompressionStream);
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  // ---------- talking to the server ----------
  async function ask(who, op, extra) {
    let res;
    try {
      // a plain-text post needs no permission check from the server first
      res = await fetch(DB.config.SYNC_URL, { method: 'POST', cache: 'no-store', body: JSON.stringify({ action: 'account', op, user: who.user, key: who.auth, ...extra }) });
    } catch (e) { throw new Error('offline'); }
    try { return JSON.parse(await res.text()); } catch (e) { throw new Error('not-ready'); }
  }

  const PROBLEMS = {
    'offline': 'Couldn’t reach the server. Check your connection and try again.',
    'not-ready': 'Saving online isn’t switched on yet. Try again later.',
    'wrong-password': 'Wrong password for this name. If you are new here, add a surname or number to your name.',
    'locked': 'Too many tries. Wait 10 minutes and try again.',
    'taken': 'That name is already used. Add a surname or number to it.',
    'too-big': 'Your journal is too big to save online. Removing some card photos will help.',
    'full': 'No new accounts can be made right now.',
    'old-browser': 'This browser is too old to open your journal. Try the latest Chrome or Safari.'
  };
  const explain = (code) => PROBLEMS[code] || 'Something went wrong. Please try again.';

  /** Adds what is kept online to what is on this device. */
  function takeIn(saved, preferSaved) {
    merging = true;
    try {
      DB.store.merge(saved.data, preferSaved);
      DB.store.refreshUnlocks();
    } finally { merging = false; }
  }

  // ---------- signing in ----------
  /** Returns 'ok', or 'no-account' when the name has no journal yet. Throws a readable error otherwise. */
  async function signIn(name, password) {
    const who = await derive(name, password);
    let reply;
    try {
      reply = await ask(who, 'load');
      if (reply.error === 'no-account') return 'no-account';
      if (reply.error) throw new Error(reply.error);
      const saved = await open(reply.data, who.key);
      takeIn(saved, true);
      if (saved.userId) { try { localStorage.setItem(USAGE_ID_KEY, saved.userId); } catch (e) { /* private mode */ } }
    } catch (e) { throw new Error(explain(e.message)); }
    session = { name: tidyName(name), ...who, rev: reply.rev, pending: true, saved: null };
    write();
    sync(); // anything already on this device goes up too
    return 'ok';
  }

  async function create(name, password) {
    const who = await derive(name, password);
    try {
      if (!DB.store.settings.name) DB.store.updateSettings({ name: tidyName(name) });
      const reply = await ask(who, 'create', { data: await seal(who.key) });
      if (reply.error) throw new Error(reply.error);
      session = { name: tidyName(name), ...who, rev: reply.rev, pending: false, saved: new Date().toISOString() };
      write();
    } catch (e) { throw new Error(explain(e.message)); }
  }

  // ---------- keeping the copy up to date ----------
  async function pull() {
    const mine = session;
    const reply = await ask(mine, 'load', { rev: mine.rev });
    if (session !== mine) return;
    if (reply.error === 'no-account' || reply.error === 'wrong-password') {
      // erased from another device: ask for the name and password again rather than bringing it back
      session = null; write();
      throw new Error(reply.error);
    }
    if (reply.error) throw new Error(reply.error);
    if (!reply.same) {
      takeIn(await open(reply.data, mine.key), false);
      mine.rev = reply.rev;
      write();
    }
  }
  async function push() {
    const mine = session;
    // another device may have saved in between: take its changes in, then try again
    for (let tries = 0; tries < 3 && session === mine && mine.pending; tries++) {
      mine.pending = false; // anything changed while sending sets it again
      let reply;
      try {
        reply = await ask(mine, 'save', { base: mine.rev, data: await seal(mine.key) });
        if (reply.error === 'stale') {
          takeIn(await open(reply.data, mine.key), false);
          mine.rev = reply.rev;
          mine.pending = true;
          continue;
        }
        if (reply.error) throw new Error(reply.error);
      } catch (e) { mine.pending = true; throw e; }
      mine.rev = reply.rev;
      mine.saved = new Date().toISOString();
    }
    if (session === mine) write();
  }

  /** Brings both sides level. Resolves true when nothing is left to send. */
  function sync() {
    if (!session || !configured()) return Promise.resolve(false);
    if (running) return running.then(() => (session && session.pending ? sync() : !!session));
    clearTimeout(timer);
    running = (async () => {
      try {
        await pull();
        await push();
        problem = '';
        return !!session && !session.pending;
      } catch (e) {
        problem = explain(e.message);
        write();
        return false;
      } finally { running = null; }
    })();
    return running;
  }

  // ---------- leaving ----------
  /** Saves first, then removes the journal from this device. */
  async function signOut() {
    if (!(await sync())) throw new Error(problem || explain('offline'));
    session = null;
    write();
    DB.store.eraseAll();
  }
  /** Erases the online copy and this device. */
  async function erase() {
    if (session) {
      clearTimeout(timer);
      if (running) await running;
      try {
        const reply = await ask(session, 'delete');
        if (reply.error && reply.error !== 'no-account') throw new Error(reply.error);
      } catch (e) { throw new Error(explain(e.message)); }
      session = null;
      write();
    }
    DB.store.eraseAll();
  }

  function changed(what) {
    if (!session || merging || /^(storage-|retry)/.test(what) || what === 'erase') return;
    session.pending = true;
    write();
    clearTimeout(timer);
    timer = setTimeout(sync, PUSH_WAIT_MS);
  }

  function init() {
    if (!configured()) return;
    session = read();
    DB.store.subscribe(changed);
    window.addEventListener('online', sync);
    // on leaving the app and on coming back
    document.addEventListener('visibilitychange', sync);
    sync();
  }

  DB.account = {
    init, configured, signIn, create, signOut, erase, sync, MIN_PASSWORD,
    subscribe(fn) { listeners.add(fn); },
    get name() { return session ? session.name : ''; },
    get signedIn() { return !!session; },
    get status() { return session ? { pending: session.pending, saved: session.saved, problem } : null; }
  };
})(globalThis.DB = globalThis.DB || {});
