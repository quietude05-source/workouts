/* Small UI helpers: toast, bottom sheet, confirm, haptics, sound, downloads. */
(function (DB) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function $(sel, root = document) { return root.querySelector(sel); }
  function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
  function html(str) {
    const t = document.createElement('template');
    t.innerHTML = str.trim();
    return t.content.firstElementChild;
  }

  function reduceMotion() {
    return DB.store.settings.reduceMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // ---------- haptics & sound ----------
  const PATTERNS = { tick: 8, tap: 18, double: [14, 40, 14], celebrate: [20, 60, 20, 60, 30], medium: 28, select: 6 };
  function haptic(kind = 'tap') {
    if (!DB.store.settings.haptics) return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return; // browsers block vibration before a tap
    try { if (navigator.vibrate) navigator.vibrate(PATTERNS[kind] || 10); } catch (e) { /* unsupported */ }
  }
  let audio = null;
  function tone(freq, start, dur, type = 'sine', gain = 0.08) {
    const t0 = audio.currentTime + start;
    const o = audio.createOscillator(); const g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audio.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  /** Soft synthesised sounds, off by default, mixed quietly. */
  function sound(kind) {
    if (!DB.store.settings.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      if (kind === 'tock') { tone(180, 0, 0.12, 'triangle', 0.14); tone(95, 0, 0.16, 'sine', 0.1); }
      else if (kind === 'paper') tone(420, 0, 0.09, 'sine', 0.025);
      else if (kind === 'chime') { tone(880, 0, 0.5, 'sine', 0.06); tone(1320, 0.12, 0.6, 'sine', 0.04); }
      else if (kind === 'bell') tone(330, 0, 0.9, 'sine', 0.07);
    } catch (e) { /* audio unavailable */ }
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg) {
    let t = $('#toast');
    if (!t) { t = html('<div id="toast" role="status" aria-live="polite"></div>'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ---------- bottom sheet ----------
  function sheet({ title = '', body = '', actions = null, onClose = null, tall = false }) {
    const wrap = html(`<div class="sheet-wrap"><div class="sheet-scrim"></div><div class="sheet${tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-grab"></div>${title ? `<h3 class="sheet-title">${esc(title)}</h3>` : ''}<div class="sheet-body"></div></div></div>`);
    const bodyEl = $('.sheet-body', wrap);
    if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('open'));
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), reduceMotion() ? 0 : 280);
      if (onClose) onClose();
    };
    $('.sheet-scrim', wrap).addEventListener('click', close);
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    if (actions) actions(bodyEl, close);
    return { close, el: wrap, body: bodyEl };
  }

  function confirmSheet(message, okLabel = 'Confirm', { danger = false, title = '' } = {}) {
    return new Promise((resolve) => {
      let answered = false;
      const s = sheet({
        title,
        body: `<p class="sheet-msg">${esc(message)}</p><div class="sheet-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${esc(okLabel)}</button></div>`,
        onClose: () => { if (!answered) resolve(false); }
      });
      s.body.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]');
        if (!a) return;
        answered = true;
        resolve(a.dataset.a === 'yes');
        s.close();
      });
    });
  }

  function download(filename, content, type = 'text/plain') {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = accept;
      input.onchange = () => resolve(input.files[0] || null);
      input.click();
    });
  }
  /** Whether a picture is bright overall, so that writing on it should be dark. */
  function isPale(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 16; c.height = 16;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 16, 16);
        const px = ctx.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        resolve(sum / 256 > 150);
      };
      img.onerror = reject;
      img.src = src;
    });
  }
  /** Reads an image file and returns a downscaled JPEG data URL (keeps storage small). */
  function readPhoto(file, maxSide = 720) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  function ordinal(n) {
    return ['Zeroth', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'][n] || `${n}th`;
  }

  DB.ui = { $, $$, html, esc, toast, sheet, confirm: confirmSheet, haptic, sound, download, pickFile, readPhoto, isPale, reduceMotion, ordinal };
})(globalThis.DB = globalThis.DB || {});
