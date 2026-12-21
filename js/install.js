/*
 * "Install app" banner. Shown whenever the site is opened in a browser tab and the app is not installed.
 *  - Chrome / Edge / Android / desktop: captures `beforeinstallprompt`; the button triggers the real install prompt.
 *  - iPhone / iPad / Safari on Mac: there is no install prompt, so the button opens a short Share > Add to Home Screen guide.
 *  - Hidden when already installed (standalone display mode) and after a successful install.
 * "Not now" hides it for the rest of the visit; it is back the next time the site is opened.
 */
(function (DB) {
  const { $, html, esc } = DB.ui;
  const DISMISS_KEY = 'chaze.install.dismissed';
  let deferred = null;
  let banner = null;

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) ||
      window.navigator.standalone === true;
  }
  function isIOS() {
    const ua = navigator.userAgent || '';
    return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  }
  function isMacSafari() {
    const ua = navigator.userAgent || '';
    return /macintosh/i.test(ua) && /safari/i.test(ua) && !/chrome|chromium|crios|edg/i.test(ua) && navigator.maxTouchPoints <= 1;
  }
  function dismissed() {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch (e) { return false; }
  }

  /** What the button will do right now: 'prompt', 'guide' (manual steps) or null (nothing to offer). */
  function mode() {
    if (isStandalone()) return null;
    if (deferred) return 'prompt';
    if (isIOS() || isMacSafari()) return 'guide';
    return null;
  }

  function guide() {
    const mac = isMacSafari();
    const steps = mac
      ? [['share', 'Click <b>File</b> in the menu bar'], ['plus', 'Choose <b>Add to Dock…</b>'], ['check', 'Click <b>Add</b>']]
      : [['share', 'Tap the <b>Share</b> button in Safari’s toolbar'], ['plus', 'Scroll down and tap <b>Add to Home Screen</b>'], ['check', 'Tap <b>Add</b>, then open it from your home screen']];
    DB.ui.sheet({
      title: `Install ${DB.config.APP_NAME}`,
      body: `<p class="sheet-msg">${mac ? 'Safari installs web apps from the File menu:' : 'iPhone and iPad install web apps from the Share menu:'}</p>
        <ol class="install-steps">${steps.map(([ic, t], i) => `<li><span class="n">${i + 1}</span><span class="ic">${DB.icon(ic, 20)}</span><span>${t}</span></li>`).join('')}</ol>
        ${isIOS() ? '<p class="hint">Not seeing it? Open this page in Safari first.</p>' : ''}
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
      refresh();
    } else guide();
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
    $('.ib-x', banner).addEventListener('click', () => {
      try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (e) { /* private mode */ }
      refresh();
    });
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
    const showBanner = !!m && !dismissed();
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

  function init() {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; refresh(); });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      try { sessionStorage.removeItem(DISMISS_KEY); } catch (e) { /* ignore */ }
      refresh();
      DB.ui.toast(`${DB.config.APP_NAME} is installed. Find it on your home screen.`);
    });
    const mq = window.matchMedia && window.matchMedia('(display-mode: standalone)');
    if (mq && mq.addEventListener) mq.addEventListener('change', refresh);
    refresh();
  }

  DB.install = { init, refresh, mode, isStandalone, isIOS, guide };
})(globalThis.DB = globalThis.DB || {});
