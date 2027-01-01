/* Full-screen day card: layout picker, background tray, mood, photo, edit, duplicate, share, delete. */
(function (DB) {
  const { $, $$, html, esc } = DB.ui;
  const F = DB.format;
  let overlay = null;
  let currentKey = null;
  let unsub = null;

  function close() {
    if (!overlay) return;
    const o = overlay;
    o.classList.remove('open');
    setTimeout(() => o.remove(), DB.ui.reduceMotion() ? 0 : 300);
    overlay = null; currentKey = null;
    if (unsub) { unsub(); unsub = null; }
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape' && !$('.sheet-wrap') && !$('.gallery')) close(); }

  function open(key) {
    const entry = DB.store.getEntry(key);
    if (!entry) return;
    if (overlay) close();
    currentKey = key;
    overlay = html(`<div class="daycard-view" role="dialog" aria-modal="true" aria-label="Day card">
      <div class="dc-bar"><button class="icon-btn" id="dc-close" aria-label="Close">${DB.icon('close')}</button><div class="dc-title"></div><button class="icon-btn" id="dc-share" aria-label="Share as image">${DB.icon('share')}</button></div>
      <div class="dc-stage"><div class="dc-card-slot"></div></div>
      <div class="dc-panel">
        <div class="seg-row" id="dc-layouts" role="group" aria-label="Card layout"></div>
        <button class="more-cards" id="dc-more"></button>
        <div class="tray" id="dc-tray" aria-label="Backgrounds"></div>
        <div class="dc-actions">
          <button class="act" data-a="edit">${DB.icon('edit', 20)}<span>Edit text</span></button>
          <button class="act" data-a="photo">${DB.icon('photo', 20)}<span>Add photo</span></button>
          <button class="act" data-a="dup">${DB.icon('copy', 20)}<span>Template</span></button>
          <button class="act" data-a="share">${DB.icon('share', 20)}<span>Share</span></button>
          <button class="act danger" data-a="del">${DB.icon('trash', 20)}<span>Delete</span></button>
        </div>
      </div></div>`);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('open'));
    $('#dc-close', overlay).addEventListener('click', close);
    $('#dc-share', overlay).addEventListener('click', () => shareSheet(currentKey));
    $('.dc-actions', overlay).addEventListener('click', onAction);
    $('#dc-more', overlay).addEventListener('click', () => { DB.ui.haptic('select'); DB.views.gallery.open(currentKey); });
    document.addEventListener('keydown', onKey);
    unsub = DB.store.subscribe((what) => { if (what === 'entry' || what === 'favorites' || what === 'unlock' || what === 'settings') render(); });
    render();
  }

  function render() {
    if (!overlay) return;
    const entry = DB.store.getEntry(currentKey);
    if (!entry) { close(); return; }
    const d = F.parseKey(entry.date);
    $('.dc-title', overlay).textContent = `${F.WEEKDAYS[d.getDay()]}, ${d.getDate()} ${F.MONTHS[d.getMonth()]}`;
    const slot = $('.dc-card-slot', overlay);
    slot.innerHTML = '';
    const card = DB.card.cardEl(entry);
    slot.appendChild(card);
    attachTilt(card);

    // mood row under the card
    let mood = $('.mood-row', overlay);
    if (!mood) { mood = html('<div class="mood-row small"></div>'); slot.after(mood); }
    mood.innerHTML = DB.parser.MOODS.map((m) => `<button class="pill${entry.mood === m ? ' on' : ''}" data-mood="${m}">${m}</button>`).join('');
    mood.onclick = (e) => {
      const b = e.target.closest('[data-mood]');
      if (!b) return;
      DB.ui.haptic('select');
      DB.store.updateEntry(entry.date, { mood: entry.mood === b.dataset.mood ? null : b.dataset.mood });
    };

    // layout picker
    const lay = $('#dc-layouts', overlay);
    lay.innerHTML = DB.card.LAYOUTS.map((l) => `<button class="seg-btn${(entry.layout || 'classic') === l.id ? ' on' : ''}" data-layout="${l.id}">${l.name}</button>`).join('');
    lay.onclick = (e) => {
      const b = e.target.closest('[data-layout]');
      if (!b) return;
      DB.ui.haptic('select');
      DB.store.updateEntry(entry.date, { layout: b.dataset.layout });
    };

    $('#dc-more', overlay).innerHTML = `✨ More cool cards<small>${DB.store.settings.feedbackDone ? 'Photo cards, ready to use' : 'Unlock with 1-minute feedback'}</small>`;
    renderTray(entry);
  }

  function renderTray(entry) {
    const tray = $('#dc-tray', overlay);
    const favs = DB.store.data.favorites;
    const groups = DB.backgrounds.collections.map((c) => ({ ...c, items: DB.backgrounds.all.filter((b) => b.collection === c.id) }));
    const favItems = favs.map((id) => DB.backgrounds.byId(id)).filter(Boolean);
    const sw = (b) => {
      const unlocked = DB.store.isUnlocked(b.id);
      return `<button class="swatch${entry.backgroundId === b.id ? ' on' : ''}${unlocked ? '' : ' locked'}${favs.includes(b.id) ? ' fav' : ''}" data-bg="${b.id}" title="${esc(b.name)}${unlocked ? '' : ' (locked)'}" aria-label="${esc(b.name)}${unlocked ? '' : ', locked'}" style="background-image:${DB.backgrounds.dataUri(b)}">${unlocked ? '' : DB.icon('lock', 16)}${favs.includes(b.id) ? DB.icon('heart', 12) : ''}</button>`;
    };
    let out = '';
    if (favItems.length) out += `<div class="tray-group"><h4>Favorites</h4><div class="tray-row">${favItems.map(sw).join('')}</div></div>`;
    out += groups.map((g) => `<div class="tray-group"><h4>${esc(g.name)}</h4><div class="tray-row">${g.items.map(sw).join('')}</div></div>`).join('');
    const scroll = tray.scrollLeft;
    tray.innerHTML = `<p class="hint tray-hint">Tap to preview on your card. Press and hold to favorite.</p>${out}`;
    tray.scrollLeft = scroll;
    const bind = (b) => {
      let t = null; let held = false;
      b.addEventListener('pointerdown', () => { held = false; t = setTimeout(() => { held = true; DB.ui.haptic('medium'); DB.store.toggleFavorite(b.dataset.bg); }, 550); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => clearTimeout(t)));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        if (held) return;
        const bg = DB.backgrounds.byId(b.dataset.bg);
        if (!DB.store.isUnlocked(bg.id)) {
          const m = DB.stats.milestones(DB.store.data.entries, DB.store.settings, DB.store.resolveId).find((x) => x.bgId === bg.id);
          DB.ui.toast(`${bg.name} unlocks with: ${m ? m.label : 'a milestone'}`);
          return;
        }
        DB.ui.haptic('select'); DB.ui.sound('paper');
        const slot = $('.dc-card-slot .card', overlay);
        if (slot && !DB.ui.reduceMotion()) slot.classList.add('xfade');
        DB.store.updateEntry(entry.date, { backgroundId: bg.id, ownPhoto: null });
      });
    };
    $$('.swatch', tray).forEach(bind);
  }

  /** Cards tilt slightly while the finger drags over them. */
  function attachTilt(card) {
    if (DB.ui.reduceMotion()) return;
    const move = (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(900px) rotateY(${(x * 10).toFixed(2)}deg) rotateX(${(-y * 10).toFixed(2)}deg)`;
    };
    const reset = () => { card.style.transform = ''; };
    card.addEventListener('pointermove', move);
    card.addEventListener('pointerleave', reset);
    card.addEventListener('pointerup', reset);
  }

  async function onAction(e) {
    const a = e.target.closest('[data-a]');
    if (!a) return;
    const entry = DB.store.getEntry(currentKey);
    if (!entry) return;
    switch (a.dataset.a) {
      case 'edit': editSheet(entry); break;
      case 'photo': {
        if (entry.photo) {
          const s = DB.ui.sheet({ title: 'Photo', body: '<div class="sheet-btns col"><button class="btn primary" data-p="new">Choose another photo</button><button class="btn ghost" data-p="remove">Remove photo</button></div>' });
          s.body.addEventListener('click', async (ev) => {
            const b = ev.target.closest('[data-p]'); if (!b) return;
            s.close();
            if (b.dataset.p === 'remove') DB.store.updateEntry(entry.date, { photo: null });
            else await choosePhoto(entry);
          });
        } else await choosePhoto(entry);
        break;
      }
      case 'dup':
        close();
        DB.app.go('today');
        DB.views.today.prefill(entry.rawText, 'append');
        DB.ui.toast('Copied to Today as a template. Edit and save.');
        break;
      case 'share': shareSheet(entry.date); break;
      case 'del': {
        const ok = await DB.ui.confirm('Delete this day, its card and its Log text? This can’t be undone.', 'Delete', { danger: true, title: 'Delete this card?' });
        if (ok) { DB.store.deleteEntry(entry.date); close(); DB.ui.toast('Card deleted.'); }
        break;
      }
      default:
    }
  }

  async function choosePhoto(entry) {
    const file = await DB.ui.pickFile('image/*');
    if (!file) return;
    try {
      const data = await DB.ui.readPhoto(file);
      if (!DB.store.addPhoto(entry.date, data)) { DB.views.storage.noRoom(); return; }
      DB.ui.toast(DB.store.roomForPhoto() ? 'Photo added to the card.' : 'Photo added. Storage is almost full, so remove an old photo soon.');
    } catch (err) { DB.ui.toast('Could not read that photo.'); }
  }

  function editSheet(entry) {
    const s = DB.ui.sheet({ title: 'Edit this day', tall: true,
      body: `<textarea id="edit-box" class="box" rows="7" aria-label="Workout text">${esc(entry.rawText)}</textarea>
        <p class="hint">This changes the card only. The Log keeps what you first typed.</p>
        <label class="field"><span>Note on the card</span><input id="edit-note" maxlength="140" value="${esc(entry.note || '')}" placeholder="One line, in your own hand"></label>
        <div class="sheet-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Save changes</button></div>` });
    const box = $('#edit-box', s.body);
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'yes') {
        if (!box.value.trim()) { DB.ui.toast('The entry can’t be empty. Use Delete instead.'); return; }
        const note = $('#edit-note', s.body).value.trim();
        DB.store.saveEntry(entry.date, box.value, 'replace');
        DB.store.updateEntry(entry.date, { note });
        DB.store.refreshUnlocks();
      }
      s.close();
    });
  }

  function shareSheet(key) {
    const entry = DB.store.getEntry(key);
    if (!entry) return;
    const s = DB.ui.sheet({ title: 'Share this card',
      body: `<p class="hint">Choose a size. The card is exported as a crisp image${DB.backgrounds.forEntry(entry).animated ? ' (animated backgrounds export as a still)' : ''}.</p>
        <div class="sheet-btns col"><button class="btn primary" data-f="9:16">Story · 9:16</button><button class="btn" data-f="1:1">Post · 1:1</button><button class="btn" data-f="4:5">Card · 4:5</button></div>` });
    s.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      b.disabled = true; b.textContent = 'Preparing…';
      DB.ui.haptic('tap');
      try {
        const canvas = await DB.card.exportCanvas(entry, b.dataset.f);
        const blob = await DB.card.canvasToBlob(canvas);
        const file = new File([blob], `${DB.config.APP_SLUG}-${entry.date}.png`, { type: 'image/png' });
        s.close();
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: DB.config.APP_NAME }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
        }
        DB.ui.download(file.name, blob);
        DB.ui.toast('Saved the card as an image.');
      } catch (err) {
        console.error(err); DB.ui.toast('Could not export the card.'); s.close();
      }
    });
  }

  DB.views = DB.views || {};
  DB.views.daycard = { open, close };
})(globalThis.DB = globalThis.DB || {});
