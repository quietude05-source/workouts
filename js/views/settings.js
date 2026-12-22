/* Settings: target, units, week start, theme, sound & haptics, default background, export/import/backup. */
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
        <label class="field"><span>Initials <small>(signature on shared cards)</small></span><input id="s-initials" maxlength="3" value="${esc(s.initials)}" placeholder="e.g. VK"></label>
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
      <section class="panel form">
        <h3 class="section-h">Your data</h3>
        <p class="hint">Your workouts are stored only on this device. No account, no sync. Export whenever you like.</p>
        ${DB.usage.configured() ? `<label class="toggle"><span>Share anonymous usage stats<small>Visits, install status and browser type. Never your workouts or name.</small></span><input type="checkbox" id="s-stats" ${s.shareStats !== false ? 'checked' : ''}></label>` : ''}
        <div class="btn-grid"><button class="btn" id="x-csv">Export CSV</button><button class="btn" id="x-json">Export JSON</button><button class="btn" id="x-imp">Import</button><button class="btn primary" id="x-bak">Backup now</button></div>
        <button class="btn ghost danger-text" id="x-erase">Erase all data…</button>
      </section>
      <p class="about hint">${esc(DB.config.APP_NAME)} · version ${esc(DB.config.VERSION)}<span id="install-slot"></span></p>`;
    bind();
  }

  function chooseImportMode() {
    return new Promise((resolve) => {
      let done = false;
      const sh = DB.ui.sheet({ title: 'Import backup',
        body: '<p class="sheet-msg">Merge adds the backup to what is already on this device. Replace swaps everything for the backup.</p><div class="sheet-btns col"><button class="btn primary" data-m="merge">Merge</button><button class="btn danger" data-m="replace">Replace everything</button><button class="btn ghost" data-m="">Cancel</button></div>',
        onClose: () => { if (!done) resolve(null); } });
      sh.body.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; done = true; resolve(b.dataset.m || null); sh.close(); });
    });
  }

  function bind() {
    const set = (patch) => DB.store.updateSettings(patch);
    const on = (id, ev, fn) => { const el = $(id, root); if (el) el.addEventListener(ev, fn); };
    on('#s-name', 'change', (e) => set({ name: e.target.value.trim() }));
    on('#s-initials', 'change', (e) => set({ initials: e.target.value.trim().toUpperCase().slice(0, 3) }));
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
    on('#x-csv', 'click', () => { DB.ui.download(`${DB.config.APP_SLUG}-${DB.format.dateKey()}.csv`, DB.store.exportCSV(), 'text/csv'); DB.ui.toast('CSV exported.'); });
    const json = () => { DB.ui.download(`${DB.config.APP_SLUG}-backup-${DB.format.dateKey()}.json`, DB.store.exportJSON(), 'application/json'); DB.ui.toast('Backup saved.'); };
    on('#x-json', 'click', json);
    on('#x-bak', 'click', json);
    on('#x-imp', 'click', async () => {
      const file = await DB.ui.pickFile('.json,application/json');
      if (!file) return;
      try {
        const text = await DB.ui.readText(file);
        const mode = await chooseImportMode();
        if (!mode) return;
        DB.store.importJSON(text, mode);
        DB.store.refreshUnlocks();
        DB.ui.toast(mode === 'replace' ? 'Backup restored.' : 'Backup merged.');
      } catch (err) { DB.ui.toast(err.message || 'That file could not be imported.'); }
    });
    on('#x-erase', 'click', async () => {
      const ok = await DB.ui.confirm('This deletes every entry, alias and setting on this device. Export a backup first if you want to keep anything.', 'Erase everything', { danger: true, title: 'Erase all data?' });
      if (ok) { DB.store.eraseAll(); DB.ui.toast('All data erased.'); }
    });
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => { if (['settings', 'unlock', 'import', 'erase'].includes(what)) { const y = root.closest('.space').scrollTop; render(); root.closest('.space').scrollTop = y; } });
    render();
  }
  DB.views = DB.views || {};
  DB.views.settings = { mount, render };
})(globalThis.DB = globalThis.DB || {});
