/*
 * Offline-first service worker: the whole app is precached, so it works with no connection.
 * A new version is downloaded in the background and waits until the person taps Update
 * (or until the app is next started from closed). VERSION is stamped by `npm run release`.
 */
const VERSION = 'a13b83daaf';
const CACHE = `chaze-${VERSION}`;
const PICTURES = 'cards-v1'; // photo cards are kept once seen, across versions
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/config.js', 'js/logo.js', 'js/exercises.js', 'js/format.js', 'js/parser.js', 'js/stats.js', 'js/backgrounds.js',
  'js/icons.js', 'js/store.js', 'js/card.js', 'js/ui.js', 'js/install.js', 'js/usage.js', 'js/account.js', 'js/feedback.js', 'js/reminders.js',
  'js/views/today.js', 'js/views/daycard.js', 'js/views/journal.js', 'js/views/log.js',
  'js/views/overview.js', 'js/views/settings.js', 'js/views/gate.js', 'js/views/gallery.js', 'js/views/storage.js', 'js/app.js',
  'icons/icon.svg', 'icons/logo-mark.svg', 'icons/favicon.ico', 'icons/favicon-16.png', 'icons/favicon-32.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/badge.png'
];

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own HTTP cache, so a new version never picks up old files
  event.waitUntil(caches.keys().then(async (keys) => {
    const c = await caches.open(CACHE);
    await c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' })));
    // Copies from before the Update button (caches named chaze-v1, v2 …) have no way to ask,
    // so this version takes over from them without waiting.
    if (keys.some((k) => /^chaze-v\d+$/.test(k))) await self.skipWaiting();
  }));
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('chaze-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (new URL(req.url).pathname.includes('/cards/')) {
    event.respondWith(caches.open(PICTURES).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  // Only this version's cache is read, so old and new files are never mixed.
  event.respondWith(
    caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req).catch(() =>
      (req.mode === 'navigate' ? caches.open(CACHE).then((c) => c.match('index.html')) : Response.error())))
  );
});

// ---------- the daily reminder (js/reminders.js, push/worker.js) ----------
// The message arrives empty; the words were left here by the app. Browsers insist that something is shown.
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let plan = {};
    try { plan = await (await (await caches.open('reminder-v1')).match('plan')).json(); } catch (e) { /* use the plain words */ }
    const words = plan.words || ['Did you move today? One line is enough.'];
    await self.registration.showNotification('Chaze', {
      body: plan.skip === today ? 'Today is written down. Have a look at your card.' : words[Math.floor(now / 86400000) % words.length],
      icon: 'icons/icon-192.png', badge: 'icons/badge.png', tag: 'reminder'
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => {
    const app = open.find((c) => !c.url.includes('stats.html'));
    return app ? app.focus() : self.clients.openWindow('./?source=reminder#today');
  }));
});
