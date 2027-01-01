/* App shell: horizontal pager between the five spaces, the floating "pebble" menu,
 * time-of-day theming, install prompt and service worker registration. */
(function (DB) {
  const { $, $$, html } = DB.ui;
  const SPACES = [
    { id: 'today', label: 'Today', icon: 'today' }, { id: 'journal', label: 'Journal', icon: 'journal' },
    { id: 'log', label: 'Log', icon: 'log' },
    { id: 'overview', label: 'Overview', icon: 'overview' },
    { id: 'settings', label: 'Settings', icon: 'settings' }
  ];
  let pager = null; let pebble = null; let menu = null; let current = 'today';
  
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
    hideMenuHint();
    const open = menu.classList.toggle('open');
    pebble.setAttribute('aria-expanded', String(open));
    DB.ui.haptic('tick');
  }
  function hideMenuHint() {
    const hint = $('.menu-hint');
    if (hint) hint.remove();
  }
  /**
   * First visit only: a "Click me" bubble over the pebble, because nothing else says it is a button.
   * It stays until the pebble is tapped. Someone who already has workouts knows their way around.
   */
  function menuHint() {
    hideMenuHint();
    if (document.body.classList.contains('gated')) return; // the sign-in screen calls this when it closes
    if (DB.store.settings.menuHintSeen || Object.keys(DB.store.data.entries).length) return;
    const hint = html('<button class="menu-hint" type="button" aria-label="Click me to open the menu">Click me</button>');
    // the bubble is gone by the time the page sees this tap, which would count as a tap outside the menu
    hint.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); pebble.focus({ preventScroll: true }); });
    pebble.before(hint);
    DB.store.updateSettings({ menuHintSeen: true });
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
    // Only re-align the pages here. Opening the phone keyboard also resizes the window, and
    // redrawing a page then would remove the box being typed in and close the keyboard.
    window.addEventListener('resize', () => pager.scrollTo({ left: indexOf(current) * pager.clientWidth, behavior: 'auto' }));
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select') || $('.sheet-wrap') || $('.daycard-view')) return;
      const i = indexOf(current);
      if (e.key === 'ArrowRight' && i < SPACES.length - 1) go(SPACES[i + 1].id);
      if (e.key === 'ArrowLeft' && i > 0) go(SPACES[i - 1].id);
    });
  }

  // ---------- new versions ----------
  const DRAFT_KEY = 'chaze.draft';
  let updateBar = null;
  let waiting = null;
  let registration = null;
  let snoozedUntil = 0;
  const SNOOZE_MS = 60 * 60 * 1000; // how long the bar stays away after Later is tapped
  const VERSION_KEY = 'chaze.version';

  function applyUpdate() {
    // reloading would lose what the phone had no room for
    if (DB.store.unsaved && !DB.store.retrySave()) { DB.views.storage.open(); return; }
    // keep anything half-typed across the reload
    const draft = DB.views.today.getDraft();
    if (draft) { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) { /* private mode */ } }
    // already switched on by another tab: a reload is enough
    if (waiting.state === 'activating' || waiting.state === 'activated') { location.reload(); return; }
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting.postMessage('update');
  }

  function hideUpdate() {
    if (updateBar) updateBar.remove();
    updateBar = null;
    document.body.classList.remove('has-update');
  }

  function later() { snoozedUntil = Date.now() + SNOOZE_MS; hideUpdate(); }

  function offerUpdate(worker) {
    // with no controller this is the first install, not an update
    if (!worker || !navigator.serviceWorker.controller) return;
    waiting = worker;
    if (updateBar || Date.now() < snoozedUntil) return;
    updateBar = html(`<div class="install-banner update-banner" role="region" aria-label="Update the app">
      <img class="ib-icon" src="icons/icon-192.png" alt="" width="46" height="46">
      <div class="ib-text"><b>Update available</b><span>New version is ready</span></div>
      <button class="ib-btn" type="button">Update</button>
      <button class="ib-x" type="button" aria-label="Later">${DB.icon('close', 16)}</button></div>`);
    document.body.appendChild(updateBar);
    document.body.classList.add('has-update');
    $('.ib-btn', updateBar).addEventListener('click', applyUpdate);
    $('.ib-x', updateBar).addEventListener('click', later);
    requestAnimationFrame(() => requestAnimationFrame(() => updateBar && updateBar.classList.add('show')));
  }

  /** The version this page is running. Until an update is switched on, its cache is the oldest one. */
  async function version() {
    try {
      const key = (await caches.keys()).find((k) => k.startsWith('chaze-'));
      return key ? key.slice('chaze-'.length) : '';
    } catch (e) { return ''; }
  }

  /**
   * A downloaded version also switches on by itself when the app is closed and opened again. No Update
   * button is seen then, so say that it happened.
   */
  async function tellIfUpdated() {
    const now = await version();
    if (!now) return;
    try {
      const before = localStorage.getItem(VERSION_KEY);
      localStorage.setItem(VERSION_KEY, now);
      if (before && before !== now) DB.ui.toast('Updated to the latest version.');
    } catch (e) { /* private mode */ }
  }

  /** Settings' "Check for updates": shows the Update button, or says there is nothing newer. */
  async function checkForUpdate() {
    if (!registration) { DB.ui.toast('Updates can’t be checked in this browser.'); return; }
    snoozedUntil = 0;
    try { await registration.update(); } catch (e) {
      if (!registration.waiting) { DB.ui.toast('Couldn’t check. Are you online?'); return; }
    }
    if (registration.waiting) offerUpdate(registration.waiting);
    else if (registration.installing) DB.ui.toast('Getting the new version…'); // the bar follows by itself
    else DB.ui.toast('You have the latest version.');
  }

  function restoreDraft() {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
      sessionStorage.removeItem(DRAFT_KEY);
      if (draft) DB.views.today.restoreDraft(draft);
    } catch (e) { /* nothing to restore */ }
  }

  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('sw.js');
        registration = reg;
        offerUpdate(reg.waiting);
        tellIfUpdated();
        const watch = (worker) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => { if (worker.state === 'installed') offerUpdate(worker); });
        };
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        // look again whenever the app comes back to the front, and now and then while it stays open
        const check = () => {
          if (document.hidden) return;
          offerUpdate(reg.waiting); // it may have been put off with Later
          reg.update().catch(() => {});
        };
        check(); // opening the app does not always make the browser look
        document.addEventListener('visibilitychange', check);
        setInterval(check, 15 * 60 * 1000);
      } catch (e) { console.warn('Service worker failed', e); }
    });
  }

  function openDay(key) { DB.views.daycard.open(key); }

  function init() {
    DB.store.load();
    buildShell();
    DB.views.today.mount($('#v-today'));
    DB.views.journal.mount($('#v-journal'));
    DB.views.log.mount($('#v-log'));
    DB.views.overview.mount($('#v-overview'));
    DB.views.settings.mount($('#v-settings'));
    DB.views.storage.init();
    DB.store.subscribe((what) => { if (what === 'settings' || what === 'import') applyTheme(); if (what === 'settings' || what === 'import' || what === 'erase') DB.install.refresh(); });
    DB.store.refreshUnlocks();
    applyTheme();
    setInterval(applyTheme, 5 * 60 * 1000);
    let day = DB.format.dateKey();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      applyTheme();
      // left open overnight: the streak, the week and "today" have moved on
      if (day !== DB.format.dateKey()) { day = DB.format.dateKey(); DB.views.today.render(); DB.views.overview.render(); }
    });
    const start = (location.hash || '').replace('#', '');
    current = indexOf(start) >= 0 ? start : 'today';
    updatePebble();
    requestAnimationFrame(() => go(current, false));
    DB.install.init();
    DB.views.gate.init();
    DB.usage.init();
    DB.feedback.init();
    DB.reminders.init();
    restoreDraft();
    menuHint();
    registerSW();
    document.body.classList.add('ready');
  }

  DB.app = { init, go, menuHint, openDay, applyTheme, version, checkForUpdate, SPACES };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis.DB = globalThis.DB || {});
