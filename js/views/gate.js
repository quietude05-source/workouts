/* The name and password screen, shown when the app is opened by someone who is not signed in. */
(function (DB) {
  const { $, html, esc } = DB.ui;
  let screen = null;

  function close() {
    if (!screen) return;
    screen.remove();
    screen = null;
    document.body.classList.remove('gated');
    $('#app').inert = false;
    DB.app.menuHint();
  }

  /** mode: 'enter' asks for name and password, 'create' asks for the password once more. */
  function draw(mode, name = '', password = '') {
    const creating = mode === 'create';
    screen.innerHTML = `<form class="gate-card" novalidate>
      <img src="icons/icon-192.png" alt="" width="64" height="64">
      <h2 class="display">${creating ? 'Create your journal' : 'Who’s writing?'}</h2>
      <p class="hint">${creating
    ? `There is no journal for <b>${esc(name)}</b> yet. Type your password once more to create one.`
    : 'New here? Pick any name and password. Been here before? Use the same ones and your workouts come back.'}</p>
      ${creating ? '' : `<label class="field"><span>Your name</span><input id="g-name" value="${esc(name)}" autocomplete="username" autocapitalize="words" maxlength="40"></label>`}
      <label class="field"><span>${creating ? 'Password again' : 'Password'}</span><input id="g-pass" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}" maxlength="80"></label>
      <p class="gate-note">${creating ? 'Remember it. A forgotten password cannot be reset, and the saved workouts cannot be opened without it.' : `At least ${DB.account.MIN_PASSWORD} characters. Your workouts are locked with it before they are saved.`}</p>
      <p class="gate-error" role="alert"></p>
      <button class="btn primary" type="submit">${creating ? 'Create' : 'Continue'}</button>
      ${creating ? '<button class="btn ghost" type="button" id="g-back">Back</button>' : '<button class="gate-skip" type="button" id="g-skip" hidden>Use without saving for now</button>'}
    </form>`;
    const form = $('form', screen);
    const error = $('.gate-error', form);
    const button = $('button[type="submit"]', form);
    const pass = $('#g-pass', form);
    const back = $('#g-back', form);
    if (back) back.addEventListener('click', () => draw('enter', name));
    const skip = $('#g-skip', form);
    if (skip) skip.addEventListener('click', close);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const who = creating ? name : $('#g-name', form).value.trim();
      const word = pass.value;
      if (!who) { error.textContent = 'Type your name.'; return; }
      if (word.length < DB.account.MIN_PASSWORD) { error.textContent = `The password needs at least ${DB.account.MIN_PASSWORD} characters.`; return; }
      if (creating && word !== password) { error.textContent = 'That doesn’t match the first password.'; return; }
      error.textContent = '';
      button.disabled = true;
      button.textContent = 'One moment…';
      try {
        if (creating) await DB.account.create(who, word);
        else if (await DB.account.signIn(who, word) === 'no-account') { draw('create', who, word); return; }
        close();
        DB.ui.toast(creating ? 'All set. Your workouts are saved from now on.' : 'Welcome back. Your workouts are here.');
      } catch (err) {
        error.textContent = err.message;
        button.disabled = false;
        button.textContent = creating ? 'Create' : 'Continue';
        // never lock anyone out of the app because the server cannot be reached
        if (skip && /reach the server|switched on yet|new accounts/.test(err.message)) skip.hidden = false;
      }
    });
  }

  function show() {
    if (screen || !DB.account.configured() || DB.account.signedIn) return;
    screen = html('<div class="gate" role="dialog" aria-modal="true" aria-label="Sign in"></div>');
    document.body.appendChild(screen);
    document.body.classList.add('gated');
    $('#app').inert = true;
    draw('enter', DB.store.settings.name);
    if (navigator.onLine === false) $('#g-skip', screen).hidden = false;
  }

  function init() {
    DB.account.init();
    DB.account.subscribe(() => { if (DB.account.signedIn) close(); });
    show();
  }

  DB.views = DB.views || {};
  DB.views.gate = { init, show };
})(globalThis.DB = globalThis.DB || {});
