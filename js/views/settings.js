/* Settings: target, units, week start, theme, sound & haptics, default background, account, erase. */
(function (DB) {
  const { $, $$, esc } = DB.ui;
  let root = null;

  /**
   * Some browsers darken web apps with their own dark mode and ignore the theme chosen here.
   * A page cannot reliably tell when that is happening, so the steps are shown in those browsers.
   */
  function themeHelp() {
    const ua = navigator.userAgent || '';
    let steps = null;
    if (DB.install.platform() === 'samsung') {
      steps = ['Open the Samsung Internet <b>≡ menu</b>, then <b>Settings</b>',
        'Tap <b>Labs</b> and turn on <b>Use website dark theme</b>',
        'No Labs option? Turn off the browser’s <b>Dark mode</b> instead',
        'Close this app fully and open it again'];
    } else if (/android/i.test(ua) && (/OPR\/|UCBrowser|MiuiBrowser|HuaweiBrowser|HeyTapBrowser|VivoBrowser|Vivaldi/.test(ua) || isForcedDark())) {
      steps = ['Open your browser’s <b>menu</b>, then <b>Settings</b>',
        'Turn off <b>Dark mode</b> or <b>Night mode</b> for web pages',
        'Close this app fully and open it again'];
    }
    if (!steps) return '';
    return `<div class="theme-help" role="note"><b>Theme looking dark or not changing?</b>
      <p>Your browser’s own dark mode can override the app. To fix it:</p>
      <ol>${steps.map((t) => `<li>${t}</li>`).join('')}</ol></div>`;
  }
  /** Chrome's documented check for its automatic dark theme. */
  function isForcedDark() {
    const probe = document.createElement('div');
    probe.style.cssText = 'display:none;background-color:canvas;color-scheme:light';
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour !== 'rgb(255, 255, 255)';
  }

  function opt(value, label, cur) { return `<option value="${value}"${String(cur) === String(value) ? ' selected' : ''}>${label}</option>`; }

  function render() {
    if (!root) return;
    const s = DB.store.settings;
    const bgs = DB.backgrounds.all.filter((b) => DB.store.isUnlocked(b.id));
    root.innerHTML = `<header class="space-head"><h1 class="display">Settings</h1></header>
      <section class="panel form">
        <label class="field"><span>Your name <small>(for the greeting)</small></span><input id="s-name" value="${esc(s.name)}" placeholder="Optional" autocomplete="given-name"></label>
        <label class="field"><span>Initials <small>(signature on shared cards)</small></span><input id="s-initials" maxlength="9" autocapitalize="off" value="${esc(s.initials)}" placeholder="e.g. VK or #liftlife"><small>Less than 10 characters.</small></label>
        <label class="field"><span>Weekly target</span><div class="stepper"><button class="icon-btn" data-step="-1" aria-label="Fewer sessions">−</button><b id="s-target">${s.weeklyTarget}</b><button class="icon-btn" data-step="1" aria-label="More sessions">+</button><small>sessions a week</small></div></label>
        <label class="field"><span>Weight unit</span><select id="s-wu">${opt('kg', 'Kilograms (kg)', s.weightUnit)}${opt('lb', 'Pounds (lb)', s.weightUnit)}</select></label>
        <label class="field"><span>Distance unit</span><select id="s-du">${opt('km', 'Kilometres (km)', s.distanceUnit)}${opt('mi', 'Miles (mi)', s.distanceUnit)}</select></label>
        <label class="field"><span>Week starts on</span><select id="s-ws">${opt(1, 'Monday', s.weekStart)}${opt(0, 'Sunday', s.weekStart)}${opt(6, 'Saturday', s.weekStart)}</select></label>
        <label class="field"><span>Theme</span><select id="s-theme">${opt('auto', 'Auto (follows the time of day)', s.theme)}${opt('light', 'Light', s.theme)}${opt('dusk', 'Dusk', s.theme)}${opt('night', 'Night', s.theme)}</select></label>
        ${themeHelp()}
        <label class="field"><span>Default background</span><select id="s-bg">${opt('', 'Smart suggestion by activity', s.defaultBackground)}${bgs.map((b) => opt(b.id, b.name, s.defaultBackground)).join('')}</select></label>
      </section>
      <section class="panel form">
        <label class="toggle"><span>Haptics<small>A soft tap on save and celebrations</small></span><input type="checkbox" id="s-hap" ${s.haptics ? 'checked' : ''}></label>
        <label class="toggle"><span>Sound<small>Quiet wooden “tock”, off by default</small></span><input type="checkbox" id="s-snd" ${s.sound ? 'checked' : ''}></label>
        <label class="toggle"><span>Hold to save<small>Turn off to save with a single tap</small></span><input type="checkbox" id="s-hold" ${s.holdToSave ? 'checked' : ''}></label>
        <label class="toggle"><span>Reduce motion<small>Animations become simple fades</small></span><input type="checkbox" id="s-rm" ${s.reduceMotion ? 'checked' : ''}></label>
      </section>
      <section class="panel form"><div id="reminder-box"></div></section>
      <section class="panel form">
        <h3 class="section-h">Your data</h3>
        <div id="account-box">${accountBox()}</div>
        ${DB.usage.configured() ? `<label class="toggle"><span>Share anonymous usage stats<small>Visits, install status and browser type. Never your workouts or name.</small></span><input type="checkbox" id="s-stats" ${s.shareStats !== false ? 'checked' : ''}></label>` : ''}
        <button class="btn ghost danger-text" id="x-erase">Erase all data…</button>
      </section>
      <p class="about hint">${esc(DB.config.APP_NAME)} · version ${esc(DB.config.VERSION)}<span id="version-slot"></span><span id="install-slot"></span><br><button class="link" id="x-update" type="button">Check for updates</button></p>`;
    bind();
    DB.app.version().then((v) => { const slot = $('#version-slot', root); if (slot && v) slot.textContent = ` (${v.slice(0, 5)})`; });
  }

  /** What the person is told about where their workouts are. */
  function accountBox() {
    const a = DB.account;
    if (!a.configured()) return '<p class="hint">Your workouts are stored only on this device.</p>';
    if (!a.signedIn) return '<p class="hint">Your workouts are only on this device. Add a name and password to get them back after reinstalling.</p><button class="btn primary" id="x-in">Set name and password</button>';
    const { pending, saved, problem } = a.status;
    const when = saved ? new Date(saved).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    const line = pending ? `Waiting to save. ${problem}` : `Saved${when ? ' ' + when : ''}.`;
    return `<p class="hint">Signed in as <b>${esc(a.name)}</b>. Use the same name and password to get your workouts back.</p>
      <p class="hint" id="x-state">${esc(line)}</p><button class="btn ghost" id="x-out">Sign out</button>`;
  }
  function bindAccount() {
    const signIn = $('#x-in', root);
    if (signIn) signIn.addEventListener('click', () => DB.views.gate.show());
    const out = $('#x-out', root);
    if (out) out.addEventListener('click', async () => {
      const ok = await DB.ui.confirm('Your workouts stay saved under your name and password, and are removed from this device.', 'Sign out', { title: 'Sign out?' });
      if (!ok) return;
      try { await DB.account.signOut(); DB.views.gate.show(); } catch (err) { DB.ui.toast(err.message); }
    });
  }
  // only this box is redrawn, so typing elsewhere on the page is not interrupted
  function renderAccount() {
    const box = root && $('#account-box', root);
    if (!box) return;
    box.innerHTML = accountBox();
    bindAccount();
  }

  function bind() {
    const set = (patch) => DB.store.updateSettings(patch);
    const on = (id, ev, fn) => { const el = $(id, root); if (el) el.addEventListener(ev, fn); };
    on('#s-name', 'change', (e) => set({ name: e.target.value.trim() }));
    on('#s-initials', 'change', (e) => set({ initials: e.target.value.trim() }));
    $$('[data-step]', root).forEach((b) => b.addEventListener('click', () => {
      const v = Math.min(14, Math.max(1, DB.store.settings.weeklyTarget + +b.dataset.step));
      DB.ui.haptic('select'); set({ weeklyTarget: v });
    }));
    on('#s-wu', 'change', (e) => set({ weightUnit: e.target.value }));
    on('#s-du', 'change', (e) => set({ distanceUnit: e.target.value }));
    on('#s-ws', 'change', (e) => set({ weekStart: +e.target.value }));
    on('#s-theme', 'change', (e) => set({ theme: e.target.value }));
    on('#s-bg', 'change', (e) => set({ defaultBackground: e.target.value }));
    on('#s-hap', 'change', (e) => { set({ haptics: e.target.checked }); DB.ui.haptic('tap'); });
    on('#s-snd', 'change', (e) => { set({ sound: e.target.checked }); DB.ui.sound('tock'); });
    on('#s-hold', 'change', (e) => set({ holdToSave: e.target.checked }));
    on('#s-stats', 'change', (e) => set({ shareStats: e.target.checked }));
    on('#s-rm', 'change', (e) => set({ reduceMotion: e.target.checked }));
    bindAccount();
    DB.reminders.mountSettings($('#reminder-box', root));
    on('#x-update', 'click', () => DB.app.checkForUpdate());
    on('#x-erase', 'click', async () => {
      const signedIn = DB.account.signedIn;
      const ok = await DB.ui.confirm(`This deletes every entry and setting on this device${signedIn ? ' and the copy saved under your name' : ''}. It can’t be undone.`, 'Erase everything', { danger: true, title: 'Erase all data?' });
      if (!ok) return;
      try { await DB.account.erase(); DB.ui.toast('All data erased.'); DB.views.gate.show(); } catch (err) { DB.ui.toast(`Nothing was erased. ${err.message}`); }
    });
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => { if (['settings', 'unlock', 'import', 'erase'].includes(what)) { const y = root.closest('.space').scrollTop; render(); root.closest('.space').scrollTop = y; } });
    DB.account.subscribe(renderAccount);
    render();
  }
  DB.views = DB.views || {};
  DB.views.settings = { mount, render };
})(globalThis.DB = globalThis.DB || {});
