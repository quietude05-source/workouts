/* Offline-first service worker: the whole app is precached, so it works with no connection. */
const VERSION = 'v5';
const CACHE = `chaze-${VERSION}`;
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/config.js', 'js/logo.js', 'js/exercises.js', 'js/format.js', 'js/parser.js', 'js/stats.js', 'js/backgrounds.js',
  'js/icons.js', 'js/store.js', 'js/card.js', 'js/ui.js', 'js/install.js',
  'js/views/today.js', 'js/views/daycard.js', 'js/views/journal.js', 'js/views/exercises.js',
  'js/views/overview.js', 'js/views/settings.js', 'js/app.js',
  'icons/icon.svg', 'icons/logo-mark.svg', 'icons/favicon.ico', 'icons/favicon-16.png', 'icons/favicon-32.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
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
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      // Stale-while-revalidate: answer from cache, refresh the cache in the background.
      const refresh = fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => null);
      if (hit) { event.waitUntil(refresh); return hit; }
      return refresh.then((res) => res || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()));
    })
  );
});
