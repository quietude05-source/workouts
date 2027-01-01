/* "More cool cards": a short feedback form the first time, then photo cards by category. */
(function (DB) {
  const { $, $$, html, esc } = DB.ui;
  const FACES = [['😞', 'Bad'], ['🙁', 'Meh'], ['😐', 'Okay'], ['🙂', 'Good'], ['🤩', 'Love it']];
  const LIKES = ['Cards', 'Log', 'Journal', 'Overview', 'Works offline'];
  let screen = null;
  let entryKey = null;

  function close() {
    if (!screen) return;
    screen.remove();
    screen = null;
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function frame(title, body, back) {
    screen.innerHTML = `<div class="gallery-in">
      <div class="gallery-bar">${back ? '<button class="btn ghost small" id="gl-back">Back</button>' : ''}<h2 class="display">${esc(title)}</h2><button class="icon-btn" id="gl-close" aria-label="Close">${DB.icon('close')}</button></div>
      ${body}</div>`;
    $('#gl-close', screen).addEventListener('click', close);
    if (back) $('#gl-back', screen).addEventListener('click', back);
    screen.scrollTop = 0;
  }

  // ---------- feedback ----------
  function form() {
    const name = DB.account.name || DB.store.settings.name;
    frame('Quick feedback', `<form class="fb" novalidate>
      <p class="hint">Answer the three questions marked * to unlock the photo cards. It takes about a minute.</p>
      <label class="field"><span>What are the drawbacks of the app? *</span><textarea id="fb-drawbacks" maxlength="1000" placeholder="What annoys you, or feels missing?"></textarea></label>
      <label class="field"><span>Suggest a new feature. If you have none, which feature should be improved? *</span><textarea id="fb-ideas" maxlength="1000" placeholder="A new idea, or something to make better"></textarea></label>
      <div class="field"><span>How do you feel about the app? *</span><div class="choices faces" data-one="feeling">${FACES.map(([face, label], i) => `<button type="button" class="choice" data-v="${i + 1}" aria-pressed="false"><b>${face}</b>${label}</button>`).join('')}</div></div>
      <div class="field"><span>What do you like most? <small>(optional)</small></span><div class="choices" data-many="likes">${LIKES.map((l) => `<button type="button" class="choice" data-v="${l}" aria-pressed="false">${l}</button>`).join('')}</div></div>
      <div class="field"><span>Would you recommend it to a friend? <small>(optional, 0 no, 10 surely)</small></span><div class="choices numbers" data-one="recommend">${Array.from({ length: 11 }, (_, i) => `<button type="button" class="choice" data-v="${i}" aria-pressed="false">${i}</button>`).join('')}</div></div>
      <label class="field"><span>What card pictures would you like next? <small>(optional)</small></span><input id="fb-wanted" maxlength="200" placeholder="e.g. football, beaches, anime"></label>
      <label class="field"><span>Your name <small>(optional, sent with your answers)</small></span><input id="fb-name" maxlength="40" value="${esc(name)}"></label>
      <p class="gate-error" role="alert"></p>
      <button class="btn primary" type="submit">Send and unlock cards</button>
    </form>`);
    const fb = $('.fb', screen);
    fb.addEventListener('click', (e) => {
      const b = e.target.closest('.choice');
      if (!b) return;
      const group = b.parentElement;
      const was = b.getAttribute('aria-pressed') === 'true';
      if (group.dataset.one) $$('.choice', group).forEach((x) => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', String(!was));
      DB.ui.haptic('select');
    });
    const picked = (group) => $$(`[data-one="${group}"] [aria-pressed="true"], [data-many="${group}"] [aria-pressed="true"]`, fb).map((b) => b.dataset.v);
    fb.addEventListener('submit', (e) => {
      e.preventDefault();
      const drawbacks = $('#fb-drawbacks', fb).value.trim();
      const ideas = $('#fb-ideas', fb).value.trim();
      const [feeling] = picked('feeling');
      const missing = drawbacks.length < 3 ? ['Tell us a drawback you feel.', $('#fb-drawbacks', fb)]
        : ideas.length < 3 ? ['Suggest a feature, or one to improve.', $('#fb-ideas', fb)]
          : !feeling ? ['Pick how you feel about the app.', $('.faces', fb)] : null;
      if (missing) {
        $('.gate-error', fb).textContent = missing[0];
        missing[1].scrollIntoView({ block: 'center' });
        return;
      }
      const [recommend] = picked('recommend');
      DB.feedback.send({
        sent: new Date().toISOString(), name: $('#fb-name', fb).value.trim(), drawbacks, ideas, feeling: +feeling,
        likes: picked('likes').join(', '), recommend: recommend === undefined ? '' : +recommend, wanted: $('#fb-wanted', fb).value.trim()
      });
      DB.store.updateSettings({ feedbackDone: new Date().toISOString() });
      DB.ui.haptic('celebrate');
      DB.ui.toast('Thank you! Your photo cards are unlocked.');
      categories();
    });
  }

  // ---------- the pictures ----------
  const tile = (bg, label, extra, attr, on) => `<button ${attr}${on ? ' class="on"' : ''} aria-label="${esc(label)}"><img src="${bg.photo}" alt="" loading="lazy" style="object-position:50% ${Math.round(bg.focus * 100)}%"><span>${esc(label)}${extra ? `<small>${esc(extra)}</small>` : ''}</span></button>`;

  function categories() {
    const sets = DB.backgrounds.photoSets;
    const entry = DB.store.getEntry(entryKey);
    const own = entry && entry.ownPhoto ? DB.backgrounds.forEntry({ ...entry, backgroundId: DB.backgrounds.OWN_ID }) : null;
    frame('More cool cards', `<button class="own-photo" id="gl-own">${own && own.photo ? `<img src="${own.photo}" alt="">` : `<i>${DB.icon('photo', 24)}</i>`}<span>${own && own.photo ? 'Choose another photo' : 'Choose from your phone'}<small>Use your own photo as the card</small></span></button>
      <p class="hint">Or pick a category.</p><div class="gallery-grid">${sets.map((s) => tile(s.items[0], s.name, `${s.items.length} pictures`, `data-set="${s.id}"`)).join('')}</div>`);
    $('#gl-own', screen).addEventListener('click', ownPhoto);
    $('.gallery-grid', screen).addEventListener('click', (e) => {
      const b = e.target.closest('[data-set]');
      if (b) pictures(sets.find((s) => s.id === b.dataset.set));
    });
  }

  async function ownPhoto() {
    const key = entryKey;
    const file = await DB.ui.pickFile('image/*');
    if (!file) return;
    try {
      const src = await DB.ui.readPhoto(file, 1080);
      const pale = await DB.ui.isPale(src);
      if (!DB.store.getEntry(key)) return;
      if (!DB.store.setOwnPhoto(key, { src, pale })) { DB.views.storage.noRoom(); return; }
      DB.ui.haptic('select'); DB.ui.sound('paper');
      close();
      DB.ui.toast(DB.store.roomForPhoto() ? 'Your new card is ready. Tap Share to save it.' : 'Your new card is ready. Storage is almost full, so remove an old photo soon.');
    } catch (err) { DB.ui.toast('Could not read that photo.'); }
  }

  function pictures(set) {
    const entry = DB.store.getEntry(entryKey);
    frame(set.name, `<p class="hint">Tap a picture to put your workout on it.</p><div class="gallery-grid">${set.items.map((bg) => tile(bg, bg.name, '', `data-bg="${bg.id}"`, entry && entry.backgroundId === bg.id)).join('')}</div>`, categories);
    $('.gallery-grid', screen).addEventListener('click', (e) => {
      const b = e.target.closest('[data-bg]');
      if (!b) return;
      DB.ui.haptic('select'); DB.ui.sound('paper');
      close();
      DB.store.updateEntry(entryKey, { backgroundId: b.dataset.bg, ownPhoto: null });
      DB.ui.toast('Your new card is ready. Tap Share to save it.');
    });
  }

  function open(key) {
    close();
    entryKey = key;
    screen = html('<div class="gallery" role="dialog" aria-modal="true" aria-label="More cool cards"></div>');
    document.body.appendChild(screen);
    document.addEventListener('keydown', onKey);
    if (DB.store.settings.feedbackDone) categories();
    else form();
  }

  DB.views = DB.views || {};
  DB.views.gallery = { open, close };
})(globalThis.DB = globalThis.DB || {});
