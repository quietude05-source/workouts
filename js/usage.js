/*
 * Anonymous usage stats: a random id, visits, install status, browser and device type.
 * Never workouts or names. Sent to the owner's Google Sheet (see stats/README.md).
 * Does nothing until STATS_URL is set in config.js, or when switched off in Settings.
 */
(function (DB) {
  const ID_KEY = 'chaze.usage.id';
  const TOLD_KEY = 'chaze.usage.told';
  const SEEN_KEY = 'chaze.usage.seen';
  const INSTALL_SENT_KEY = 'chaze.usage.installSent';
  const NEW_VISIT_MS = 30 * 60 * 1000; // coming back after this long counts as another visit

  const BROWSERS = [['FBAN|FBAV|FB_IAB|Instagram|; wv\\)', 'In-app browser'], ['SamsungBrowser', 'Samsung Internet'], ['EdgA?/|EdgiOS', 'Edge'], ['OPR/|OPiOS', 'Opera'], ['Firefox|FxiOS', 'Firefox'], ['Chrome|CriOS', 'Chrome'], ['Safari', 'Safari']];
  const DEVICES = [['Android', 'Android'], ['iPhone|iPod', 'iPhone'], ['iPad', 'iPad'], ['Windows', 'Windows'], ['Macintosh', 'Mac'], ['CrOS', 'Chromebook'], ['Linux', 'Linux']];
  function name(list, ua) {
    const hit = list.find(([re]) => new RegExp(re, 'i').test(ua));
    return hit ? hit[1] : 'Other';
  }

  const configured = () => !!DB.config.STATS_URL;
  const allowed = () => configured() && DB.store.settings.shareStats !== false;

  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }

  function userId() {
    let id = read(ID_KEY);
    if (!id) {
      id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      write(ID_KEY, id);
    }
    return id;
  }
  async function appVersion() {
    try {
      const key = (await caches.keys()).find((k) => k.startsWith('chaze-'));
      return key ? key.slice('chaze-'.length) : DB.config.VERSION;
    } catch (e) { return DB.config.VERSION; }
  }

  const isStandalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isInstalled = () => isStandalone() || read('chaze.installed') === '1';
  // trying the app out on your own computer must not add rows to the real sheet
  const localCopy = () => /^(localhost|127\.0\.0\.1|)$/.test(location.hostname) && DB.config.STATS_URL.includes('script.google.com');
  const canSend = () => allowed() && navigator.onLine !== false && !localCopy();

  /** Browser, device and app version, in the words used in the sheet. */
  async function describe() {
    const ua = navigator.userAgent || '';
    return {
      browser: name(BROWSERS, ua), device: DB.install.isIOS() && !/iphone|ipod/i.test(ua) ? 'iPad' : name(DEVICES, ua),
      version: await appVersion()
    };
  }

  async function send(event) {
    if (!canSend()) return;
    const installed = event === 'install' || isInstalled();
    if (installed) write(INSTALL_SENT_KEY, '1');
    const body = JSON.stringify({
      id: userId(), event, installed, standalone: isStandalone(), ...(await describe())
    });
    // a plain-text post needs no permission check from the server; the reply is not read
    fetch(DB.config.STATS_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body }).catch(() => {});
  }

  function visit() {
    if (!canSend()) return;
    const now = Date.now();
    const recent = now - (+read(SEEN_KEY) || 0) < NEW_VISIT_MS;
    write(SEEN_KEY, String(now));
    if (!recent) send('visit');
    else if (isInstalled() && read(INSTALL_SENT_KEY) !== '1') send('install');
  }

  function init() {
    if (!configured()) return;
    visit();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (allowed()) write(SEEN_KEY, String(Date.now())); } else visit();
    });
    window.addEventListener('online', visit);
    window.addEventListener('appinstalled', () => send('install'));
    if (allowed() && !read(TOLD_KEY)) {
      write(TOLD_KEY, '1');
      setTimeout(() => DB.ui.toast('Anonymous usage stats are on. You can turn them off in Settings.'), 2500);
    }
  }

  DB.usage = { init, configured, describe };
})(globalThis.DB = globalThis.DB || {});
