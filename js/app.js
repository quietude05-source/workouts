/* App shell: horizontal pager between the five spaces, the floating "pebble" menu,
 * time-of-day theming, install prompt and service worker registration. */
(function (DB) {
  const { $, $$, html } = DB.ui;
  const SPACES = [
    { id: 'today', label: 'Today', icon: 'today' }, { id: 'journal', label: 'Journal', icon: 'journal' },
    { id: 'exercises', label: 'Exercises', icon: 'exercises' }, { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'settings', label: 'Settings', icon: 'settings' }
  ];
  let pager = null; let pebble = null; let menu = null; let current = 'today';
  let deferredInstall = null;

  // ---------- theme: warm paper that shifts with the light ----------
  function timeOfDay(d = new Date()) {
    const h = d.getHours();
    return h < 10 ? 'dawn' : h < 17 ? 'noon' : h < 21 ? 'dusk' : 'night';
  }
  function applyTheme() {
    const s = DB.store.settings;
    const tod = timeOfDay();
    let theme = s.theme;
    if (theme === 'auto') theme = tod === 'night' ? 'night' : tod === 'dusk' ? 'dusk' : 'light';
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.tod = s.theme === 'auto' ? tod : (theme === 'dusk' ? 'dusk' : theme === 'night' ? 'night' : 'noon');
    root.classList.toggle('reduce-motion', DB.ui.reduceMotion());
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--paper').trim() || '#F7F2EA';
  }

  // ---------- pager & pebble ----------
  function indexOf(id) { return SPACES.findIndex((s) => s.id === id); }
  function go(id, smooth = true) {
    const i = indexOf(id);
    if (i < 0) return;
    current = id;
    pager.scrollTo({ left: i * pager.clientWidth, behavior: smooth && !DB.ui.reduceMotion() ? 'smooth' : 'auto' });
    updatePebble();
    closeMenu();
    if (id === 'journal' && DB.views.journal) DB.views.journal.render();
  }
  function updatePebble() {
    const sp = SPACES[indexOf(current)];
    pebble.innerHTML = DB.icon(sp.icon, 24);
    pebble.setAttribute('aria-label', `${sp.label}. Open menu`);
    $$('.dots i', pebble.parentElement).forEach((d, i) => d.classList.toggle('on', i === indexOf(current)));
    $$('.menu-item', menu).forEach((b) => b.classList.toggle('on', b.dataset.space === current));
    document.title = `${sp.label} · ${DB.config.APP_NAME}`;
    // spaces beyond the current one do not need to receive focus
    $$('.space', pager).forEach((el) => { el.inert = el.dataset.space !== current; });
  }
  function toggleMenu() {
    const open = menu.classList.toggle('open');
    pebble.setAttribute('aria-expanded', String(open));
    DB.ui.haptic('tick');
  }
  function closeMenu() { menu.classList.remove('open'); pebble.setAttribute('aria-expanded', 'false'); }

  function buildShell() {
    const app = $('#app');
    app.innerHTML = `<main id="pager" tabindex="-1">${SPACES.map((s) => `<section class="space" data-space="${s.id}" aria-label="${s.label}"><div class="space-in" id="v-${s.id}"></div></section>`).join('')}</main>
      <nav class="pebble-wrap" aria-label="Spaces"><div class="radial" id="radial">${SPACES.map((s, i) => {
    const ang = (-150 + i * (120 / (SPACES.length - 1))) * (Math.PI / 180);
    return `<button class="menu-item" data-space="${s.id}" style="--x:${(Math.cos(ang) * 104).toFixed(1)}px;--y:${(Math.sin(ang) * 104).toFixed(1)}px;--i:${i}" aria-label="${s.label}">${DB.icon(s.icon, 22)}<span>${s.label}</span></button>`;
  }).join('')}</div><div class="dots" aria-hidden="true">${SPACES.map(() => '<i></i>').join('')}</div><button class="pebble" id="pebble" aria-haspopup="true" aria-expanded="false"></button></nav>
      <div class="tint" aria-hidden="true"></div>`;
    pager = $('#pager'); pebble = $('#pebble'); menu = $('#radial');
    pebble.addEventListener('click', toggleMenu);
    menu.addEventListener('click', (e) => { const b = e.target.closest('[data-space]'); if (b) { DB.ui.haptic('select'); go(b.dataset.space); } });
    document.addEventListener('click', (e) => { if (menu.classList.contains('open') && !e.target.closest('.pebble-wrap')) closeMenu(); });
    let t = null;
    pager.addEventListener('scroll', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const i = Math.round(pager.scrollLeft / pager.clientWidth);
        if (SPACES[i] && SPACES[i].id !== current) { current = SPACES[i].id; updatePebble(); DB.ui.haptic('select'); }
      }, 90);
    }, { passive: true });
    window.addEventListener('resize', () => go(current, false));
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select') || $('.sheet-wrap') || $('.daycard-view') || $('.ex-page')) return;
      const i = indexOf(current);
      if (e.key === 'ArrowRight' && i < SPACES.length - 1) go(SPACES[i + 1].id);
      if (e.key === 'ArrowLeft' && i > 0) go(SPACES[i - 1].id);
    });
  }

  // ---------- install ----------
  function installUi() {
    const slot = $('#install-slot');
    if (!slot) return;
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone) { slot.textContent = ' · installed'; return; }
    if (deferredInstall) {
      slot.innerHTML = ' · <button class="link" id="install-btn">Install app</button>';
      $('#install-btn').addEventListener('click', async () => {
        deferredInstall.prompt();
        await deferredInstall.userChoice;
        deferredInstall = null; installUi();
      });
    } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      slot.textContent = ' · to install: Share → Add to Home Screen';
    }
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; installUi(); });
  window.addEventListener('appinstalled', () => { deferredInstall = null; installUi(); });

  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker failed', e));
    });
  }

  function openDay(key) { DB.views.daycard.open(key); }

  function init() {
    DB.store.load();
    buildShell();
    DB.views.today.mount($('#v-today'));
    DB.views.journal.mount($('#v-journal'));
    DB.views.exercises.mount($('#v-exercises'));
    DB.views.overview.mount($('#v-overview'));
    DB.views.settings.mount($('#v-settings'));
    DB.store.subscribe((what) => { if (what === 'settings') applyTheme(); if (what === 'settings' || what === 'import' || what === 'erase') installUi(); });
    DB.store.refreshUnlocks();
    applyTheme();
    setInterval(applyTheme, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); });
    const start = (location.hash || '').replace('#', '');
    current = indexOf(start) >= 0 ? start : 'today';
    updatePebble();
    requestAnimationFrame(() => go(current, false));
    installUi();
    registerSW();
    document.body.classList.add('ready');
  }

  DB.app = { init, go, openDay, applyTheme, SPACES };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis.DB = globalThis.DB || {});
