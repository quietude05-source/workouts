/*
 * "Install app" banner. Shown whenever the site is opened in a browser tab and the app is not installed.
 *  - Where the browser offers `beforeinstallprompt` (Chrome, Edge and others), the button opens the real install prompt.
 *  - Everywhere else (Samsung Internet, Firefox, Safari, iPhone browsers, in-app browsers) the button opens
 *    short steps for that browser.
 *  - Hidden when already installed (standalone display mode, or remembered from an earlier install).
 * Closing it, or cancelling the install, hides it for a few minutes and then it comes back.
 */
(function (DB) {
  const { $, html, esc } = DB.ui;
  const SNOOZE_KEY = 'chaze.install.snoozeUntil';
  const INSTALLED_KEY = 'chaze.installed';
  const SNOOZE_MS = 150 * 1000; // how long the banner stays away after it is closed
  const PROMPT_WAIT_MS = 3000; // time a browser gets to offer its own prompt before we show steps instead
  let deferred = null;
  let banner = null;
  let waited = false;
  let snoozeTimer = null;
  let snoozedUntil = 0;

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    const ua = navigator.userAgent || '';
    return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }
  /** Which kind of browser this is, to choose the right install steps. */
  function platform() {
    const ua = navigator.userAgent || '';
    if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|LinkedInApp|MicroMessenger|GSA\/|; wv\)/i.test(ua)) return 'inapp';
    if (isIOS()) return /safari\//i.test(ua) ? 'ios' : 'inapp';
    if (/android/i.test(ua)) {
      if (/SamsungBrowser/i.test(ua)) return 'samsung';
      if (/firefox/i.test(ua)) return 'firefox-android';
      if (/EdgA\//.test(ua)) return 'edge-android';
      if (/OPR\//.test(ua)) return 'opera-android';
      return 'android';
    }
    if (/firefox/i.test(ua)) return /windows/i.test(ua) ? 'firefox-windows' : 'firefox-desktop';
    if (/macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|chromium|edg|opr/i.test(ua)) return 'mac-safari';
    return 'desktop';
  }

  function read(store, key) { try { return window[store].getItem(key); } catch (e) { return null; } }
  function write(store, key, value) {
    try { if (value == null) window[store].removeItem(key); else window[store].setItem(key, value); } catch (e) { /* private mode */ }
  }
  function snoozed() { return Date.now() < Math.max(snoozedUntil, +read('sessionStorage', SNOOZE_KEY) || 0); }
  function comeBackLater() {
    clearTimeout(snoozeTimer);
    const left = Math.max(snoozedUntil, +read('sessionStorage', SNOOZE_KEY) || 0) - Date.now();
    if (left > 0) snoozeTimer = setTimeout(refresh, left + 50);
  }
  function snooze() {
    snoozedUntil = Date.now() + SNOOZE_MS;
    write('sessionStorage', SNOOZE_KEY, String(snoozedUntil));
    comeBackLater();
    refresh();
  }

  /** What the button will do right now: 'prompt', 'guide' (manual steps) or null (nothing to offer). */
  function mode() {
    if (isStandalone()) return null;
    if (deferred) return 'prompt';
    const p = platform();
    return waited || p === 'ios' || p === 'mac-safari' || p === 'inapp' ? 'guide' : null;
  }

  const MENU = 'log'; // the three-lines icon
  const GUIDES = {
    ios: ['iPhone and iPad install web apps from the Share menu:', [['share', 'Tap the <b>Share</b> button in your browser'], ['plus', 'Scroll down and tap <b>Add to Home Screen</b>'], ['check', 'Tap <b>Add</b>, then open it from your home screen']]],
    'mac-safari': ['Safari installs web apps from the File menu:', [['share', 'Click <b>File</b> in the menu bar'], ['plus', 'Choose <b>Add to Dock…</b>'], ['check', 'Click <b>Add</b>']]],
    samsung: ['In Samsung Internet:', [['plus', 'Tap the <b>install icon</b> in the address bar, if you see one'], [MENU, 'Otherwise open the <b>menu</b> and tap <b>Add page to</b> or <b>Add to Home screen</b>'], ['check', 'Choose <b>Home screen</b> and confirm']]],
    'firefox-android': ['In Firefox:', [[MENU, 'Open the <b>⋮ menu</b>'], ['plus', 'Tap <b>Add app to Home screen</b> or <b>Install</b>'], ['check', 'Confirm with <b>Add</b>']]],
    'edge-android': ['In Edge:', [[MENU, 'Open the <b>menu</b>'], ['plus', 'Tap <b>Add to phone</b> or <b>Add to Home screen</b>'], ['check', 'Confirm with <b>Install</b> or <b>Add</b>']]],
    'opera-android': ['In Opera:', [[MENU, 'Open the <b>menu</b>'], ['plus', 'Tap <b>Add to</b>, then <b>Home screen</b>'], ['check', 'Confirm with <b>Add</b>']]],
    android: ['From your browser’s menu:', [[MENU, 'Open the <b>⋮ menu</b>'], ['plus', 'Tap <b>Install app</b> or <b>Add to Home screen</b>'], ['check', 'Confirm with <b>Install</b> or <b>Add</b>']]],
    desktop: ['From your browser:', [['plus', 'Click the <b>install icon</b> in the address bar, if you see one'], [MENU, 'Otherwise open the <b>menu</b> and look for <b>Install</b> (in Chrome under <b>Cast, save and share</b>, in Edge under <b>Apps</b>)'], ['check', 'Click <b>Install</b>']]],
    'firefox-windows': ['In Firefox for Windows:', [['plus', 'Click the <b>web apps</b> button in the address bar'], ['check', 'Allow it to pin to your taskbar'], [MENU, 'No button? Update Firefox, or open this page in Chrome or Edge']]],
    'firefox-desktop': ['Firefox on this computer can’t install web apps:', [['share', 'Copy this page’s address'], ['plus', 'Open it in <b>Chrome</b> or <b>Edge</b>'], ['check', 'Click <b>Install app</b> there']]],
    inapp: ['This app’s built-in browser can’t install web apps:', [[MENU, 'Open the <b>menu</b> here (often ⋮ or ⋯)'], ['share', 'Choose <b>Open in browser</b>'], ['check', 'Tap <b>Install app</b> there']]]
  };

  function guide() {
    const [intro, steps] = GUIDES[platform()];
    DB.ui.sheet({
      title: `Install ${DB.config.APP_NAME}`,
      body: `<p class="sheet-msg">${intro}</p>
        <ol class="install-steps">${steps.map(([ic, t], i) => `<li><span class="n">${i + 1}</span><span class="ic">${DB.icon(ic, 20)}</span><span>${t}</span></li>`).join('')}</ol>
        ${platform() === 'ios' ? '<p class="hint">Not seeing it? Open this page in Safari first.</p>' : ''}
        <div class="sheet-btns"><button class="btn primary" data-close>Got it</button></div>`,
      actions: (body, close) => { body.querySelector('[data-close]').addEventListener('click', close); }
    });
  }

  async function install() {
    DB.ui.haptic('tap');
    if (deferred) {
      const ev = deferred;
      try {
        ev.prompt();
        const choice = await ev.userChoice;
        if (choice && choice.outcome === 'accepted') DB.ui.toast(`Installing ${DB.config.APP_NAME}…`);
      } catch (e) { console.warn('Install prompt failed', e); }
      deferred = null; // a prompt event can only be used once
    } else guide();
    snooze(); // if it was cancelled, offer it again in a few minutes
  }

  function render() {
    if (banner) return;
    banner = html(`<div class="install-banner" role="region" aria-label="Install the app">
      <img class="ib-icon" src="icons/icon-192.png" alt="" width="46" height="46">
      <div class="ib-text"><b>${esc(DB.config.APP_NAME)}</b><span>Works offline</span></div>
      <button class="ib-btn" type="button"><svg class="ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/></svg>Install app</button>
      <button class="ib-x" type="button" aria-label="Not now">${DB.icon('close', 16)}</button></div>`);
    document.body.appendChild(banner);
    $('.ib-btn', banner).addEventListener('click', install);
    $('.ib-x', banner).addEventListener('click', snooze);
    requestAnimationFrame(() => requestAnimationFrame(() => banner && banner.classList.add('show')));
  }
  function remove() {
    if (!banner) return;
    const b = banner; banner = null;
    b.classList.remove('show');
    setTimeout(() => b.remove(), 400);
  }

  /** Shows or hides the banner and updates the small link in Settings. */
  function refresh() {
    const m = mode();
    // browsers without a prompt can't tell us the app is installed, so remember an earlier install
    const installed = !deferred && read('localStorage', INSTALLED_KEY) === '1';
    const showBanner = !!m && !installed && !snoozed();
    document.body.classList.toggle('has-install', showBanner);
    if (showBanner) render(); else remove();

    const slot = $('#install-slot');
    if (slot) {
      if (isStandalone()) slot.textContent = ' · installed';
      else if (m) {
        slot.innerHTML = ' · <button class="link" id="install-link" type="button">Install app</button>';
        $('#install-link', slot).addEventListener('click', install);
      } else slot.textContent = '';
    }
  }

  function rememberInstalled() { write('localStorage', INSTALLED_KEY, '1'); }

  function init() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); deferred = e;
      write('localStorage', INSTALLED_KEY, null); // the browser only offers this when the app is not installed
      refresh();
    });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      rememberInstalled();
      refresh();
      DB.ui.toast(`${DB.config.APP_NAME} is installed. Find it on your home screen.`);
    });
    const opened = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    if (opened()) rememberInstalled();
    const mq = window.matchMedia && window.matchMedia('(display-mode: standalone)');
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (opened()) rememberInstalled(); refresh(); });
    // timers pause while the tab is in the background, so check again on return
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { comeBackLater(); refresh(); } });
    setTimeout(() => { waited = true; refresh(); }, PROMPT_WAIT_MS);
    comeBackLater();
    refresh();
  }

  DB.install = { init, refresh, mode, platform, isStandalone, isIOS, guide };
})(globalThis.DB = globalThis.DB || {});
