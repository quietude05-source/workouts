/* What the person sees when a save does not fit on the phone, and a way to make room: card photos fill it fastest. */
(function (DB) {
  const { html, esc } = DB.ui;
  let sheet = null;

  /** Every photo taking up room: those added to a card, and those used as the whole card. */
  const photos = () => DB.store.entriesSorted('asc').flatMap((e) => [
    ...(e.photo ? [{ date: e.date, src: e.photo, kind: 'photo' }] : []),
    ...(e.ownPhoto ? [{ date: e.date, src: e.ownPhoto.src, kind: 'card' }] : [])
  ]);
  const size = (p) => `${Math.max(1, Math.round(p.src.length / 1024))} KB${p.kind === 'card' ? ' · card background' : ''}`;

  function explain(noRoom) {
    if (noRoom) return 'There is no room for this photo, so it was not added. Your workouts are safe.';
    if (DB.store.unsaved === 'blocked') return 'This browser isn’t letting the app save anything. Your latest changes will be lost when the app closes. Turn off private browsing, or allow site data for this page.';
    return `Your latest changes are not saved on this phone and could be lost if you close the app.${DB.account.signedIn ? ' They are still sent to your online copy when you have internet.' : ''}`;
  }

  function draw(noRoom) {
    const list = photos();
    const blocked = DB.store.unsaved === 'blocked';
    const how = blocked ? '' : list.length
      ? 'Remove a photo or two to make room. The workouts stay, but a removed photo can’t be brought back.'
      : 'Free up some space on your phone, then try again.';
    const body = html(`<div><p class="sheet-msg">${esc(explain(noRoom))}</p>${how ? `<p class="hint">${how}</p>` : ''}
      ${blocked ? '' : `<div class="photo-list">${list.map((e) => `<div class="photo-row"><img src="${esc(e.src)}" alt=""><span>${esc(DB.format.shortDate(e.date))} ${e.date.slice(0, 4)}<small>${size(e)}</small></span><button class="btn ghost small danger-text" data-remove="${e.date}" data-kind="${e.kind}" aria-label="Remove the photo from ${esc(DB.format.shortDate(e.date))}">Remove</button></div>`).join('')}</div>`}
      <div class="sheet-btns"><button class="btn ghost" data-a="close">Close</button>${noRoom ? '' : '<button class="btn primary" data-a="retry">Try again</button>'}</div></div>`);
    body.addEventListener('click', (ev) => {
      const remove = ev.target.closest('[data-remove]');
      const a = ev.target.closest('[data-a]');
      if (remove) {
        const wasUnsaved = DB.store.unsaved;
        if (remove.dataset.kind === 'card') DB.store.removeOwnPhoto(remove.dataset.remove);
        else DB.store.updateEntry(remove.dataset.remove, { photo: null }); // also tries the save again
        if (!sheet) return; // that made enough room
        if (!wasUnsaved) DB.ui.toast('Photo removed.');
        sheet.body.replaceChildren(draw(noRoom));
      } else if (a && a.dataset.a === 'retry') {
        if (!DB.store.retrySave()) DB.ui.toast('Still no room.');
      } else if (a) sheet.close();
    });
    return body;
  }

  function open(noRoom = false) {
    if (sheet) return;
    sheet = DB.ui.sheet({ title: noRoom || DB.store.unsaved === 'full' ? 'Storage is full' : 'Not saved', body: draw(noRoom), onClose: () => { sheet = null; } });
  }

  function init() {
    DB.store.subscribe((what) => {
      if (what === 'storage-error') open();
      else if (what === 'storage-ok') {
        if (sheet) sheet.close();
        DB.ui.toast('Saved. Everything is on this phone again.');
      }
    });
  }

  DB.views = DB.views || {};
  DB.views.storage = { init, open, noRoom: () => open(true) };
})(globalThis.DB = globalThis.DB || {});
