/* Run inside the page by the Android app (MainActivity). Fills in what a phone browser offers a web
 * app but Android's page view does not: sharing pictures, matching bar colours and the Back button. */
(function () {
  const phone = window.ChazeAndroid;
  if (!phone || window.chazeBack || !document.documentElement) return;

  // tells the app it is installed, so the Install banner stays away
  Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });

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

  function ready() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const paint = () => phone.bars(meta.content);
      new MutationObserver(paint).observe(meta, { attributes: true, attributeFilter: ['content'] });
      paint();
    }
    if (window.DB && DB.install) DB.install.refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
