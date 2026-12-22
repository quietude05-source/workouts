/* Run inside the page by the Android app (MainActivity). Fills in what a phone browser offers a web
 * app but Android's page view does not: sharing pictures, matching bar colours and the Back button.
 * It also writes everything the app saves straight to the phone, because phones with little memory
 * close apps without warning. Normally this runs before any of the app's own code. */
(function () {
  const phone = window.ChazeAndroid;
  if (!phone || window.chazeBack || window.top !== window) return;

  // tells the app it is installed, so the Install banner stays away
  Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });

  // ---------- saving ----------
  const DRAFT = 'chaze.draft'; // the app puts this back into the writing box when it starts
  const early = !window.DB;
  const ours = (key) => String(key).startsWith('chaze.');
  const { setItem, removeItem } = Storage.prototype;

  if (early) {
    if (phone.keeping()) {
      const kept = JSON.parse(phone.keptKeys()).filter(ours);
      Object.keys(localStorage).filter((k) => ours(k) && !kept.includes(k)).forEach((k) => localStorage.removeItem(k));
      kept.forEach((k) => {
        const value = phone.kept(k);
        if (value != null && localStorage.getItem(k) !== value) localStorage.setItem(k, value);
      });
    } else Object.keys(localStorage).filter(ours).forEach((k) => phone.keep(k, localStorage.getItem(k)));

    Storage.prototype.setItem = function (key, value) {
      setItem.call(this, key, value);
      if (this === localStorage && ours(key)) { phone.keep(String(key), String(value)); draftSoon(0); }
    };
    Storage.prototype.removeItem = function (key) {
      removeItem.call(this, key);
      if (this === localStorage && ours(key)) phone.keep(String(key), null);
    };
    const draft = phone.kept('draft');
    if (draft && !sessionStorage.getItem(DRAFT)) sessionStorage.setItem(DRAFT, draft);
  } else phone.stopKeeping(); // too late to catch every save, so leave it to the page's own storage

  // half-typed text, so it is still there if the phone closes the app
  let timer = null;
  function keepDraft() {
    clearTimeout(timer);
    if (!early || !document.body.classList.contains('ready')) return;
    const draft = DB.views.today.getDraft();
    phone.keep('draft', draft ? JSON.stringify(draft) : null);
  }
  function draftSoon(wait) { clearTimeout(timer); timer = setTimeout(keepDraft, wait); }
  document.addEventListener('input', () => draftSoon(300), true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) keepDraft(); });

  // ---------- sharing ----------
  const isPicture = (d) => !!d && !!d.files && d.files.length === 1 && /^image\/(png|jpeg)$/.test(d.files[0].type);
  Object.defineProperty(navigator, 'canShare', { value: isPicture, configurable: true });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: (d) => new Promise((resolve, reject) => {
      if (!isPicture(d)) { reject(new TypeError('Only one picture can be shared')); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        if (phone.share(d.files[0].name, String(reader.result).split(',')[1])) resolve();
        else reject(new Error('Sharing failed'));
      };
      reader.readAsDataURL(d.files[0]);
    })
  });

  // ---------- Back button ----------
  // returns false when there is nothing left to go back from
  window.chazeBack = () => {
    const sheets = document.querySelectorAll('.sheet-wrap.open .sheet-scrim');
    if (sheets.length) { sheets[sheets.length - 1].click(); return true; }
    if (document.querySelector('.gallery, .daycard-view')) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return true;
    }
    const menu = document.querySelector('#radial.open');
    if (menu) { document.getElementById('pebble').click(); return true; }
    const today = document.querySelector('.space[data-space="today"]');
    if (today && today.inert && window.DB && DB.app) { DB.app.go('today'); return true; }
    return false;
  };

  // ---------- keyboard ----------
  // Here the keyboard makes the page shorter, which would lift the menu button over the writing box.
  let full = 0;
  function keyboard() {
    if (!document.body) return;
    full = Math.max(full, window.innerHeight);
    const typing = !!document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    const open = typing && full - window.innerHeight > 140;
    document.querySelectorAll('.pebble-wrap').forEach((el) => { el.style.visibility = open ? 'hidden' : ''; });
  }
  window.addEventListener('resize', keyboard);

  // ---------- start ----------
  function ready() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const paint = () => phone.bars(meta.content);
      new MutationObserver(paint).observe(meta, { attributes: true, attributeFilter: ['content'] });
      paint();
    }
    keyboard();
    // the app has drawn its first screen: take the logo away
    setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => phone.ready())), 0);
    if (window.DB && DB.install) DB.install.refresh();
    // the app's service worker has a full copy of the site, so the next start works without internet
    if (navigator.serviceWorker) {
      const saved = () => { if (navigator.serviceWorker.controller) phone.siteSaved(); };
      navigator.serviceWorker.addEventListener('controllerchange', saved);
      saved();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
