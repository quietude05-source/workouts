/* Today: greeting, week ring, the writing box with live read-back, and today's card. */
(function (DB) {
  const { $, $$, html, esc } = DB.ui;
  const F = DB.format;
  const PLACEHOLDERS = ['ran 5k in 28 min…', 'push day: bench 3x8 70kg…', 'yoga 30 min, felt great…', 'leg day: squats 5x5 80kg, lunges 3x10…', 'swam 20 laps…'];
  const QUICK = [
    { id: 'rest', label: 'Rest day', text: 'Rest day' },
    { id: 'same', label: 'Same as last session', text: null },
    { id: 'walk', label: 'Walk', text: 'walk 30 min' },
    { id: 'run', label: 'Run', text: 'run 5 km in 30 min' },
    { id: 'gym', label: 'Gym', text: 'gym day: ' },
    { id: 'yoga', label: 'Yoga', text: 'yoga 30 min' }
  ];
  const MOODS = DB.parser.MOODS;
  const HOLD_MS = 500;

  let root = null;
  let state = { writing: null, draft: '' }; // writing: null (auto) | 'append' | 'replace'
  let phTimer = null;
  let phIndex = 0;

  function dayPart(d = new Date()) {
    const h = d.getHours();
    return h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  }
  function categoryColor(e) {
    if (!e) return null;
    if (e.isRest) return 'var(--ink-soft)';
    const c = DB.stats.primaryCategory(e);
    return { strength: 'var(--accent)', cardio: 'var(--calm)', outdoor: 'var(--calm)', mobility: 'var(--mist)', sport: 'var(--sun)' }[c] || 'var(--accent)';
  }

  function greeting(entries, settings, today) {
    const now = new Date();
    const name = settings.name;
    const total = Object.keys(entries).length;
    const todayEntry = entries[today];
    const gap = DB.stats.daysSinceLast(entries, today);
    const week = DB.stats.sessionsThisWeek(entries, settings, today);
    const wd = F.WEEKDAYS[now.getDay()];
    const part = dayPart(now);
    if (!total) return { h: 'Welcome.', sub: 'Write what you did today in your own words. The app does the organising.' };
    if (!todayEntry && gap != null && gap >= 4) return { h: 'Welcome back.', sub: `It's been ${gap} days; anything counts.` };
    if (todayEntry) {
      if (todayEntry.isRest) return { h: 'Rest day, well earned.', sub: `${wd} ${part}. See you tomorrow.` };
      return { h: `${DB.ui.ordinal(week)} session this week.`, sub: `${wd} ${part}. Nicely done${name ? ', ' + name : ''}.` };
    }
    const greet = name ? `${part === 'night' ? 'Evening' : part[0].toUpperCase() + part.slice(1)}, ${name}.` : `${wd} ${part}.`;
    return { h: greet, sub: name ? `${wd} ${part}. What did you do?` : 'What did you do?' };
  }

  function weekRingSvg(entries, settings, today) {
    const start = F.weekStartKey(today, settings.weekStart);
    const cx = 60; const cy = 60; const r = 48; const gap = 6;
    const seg = (360 - gap * 7) / 7;
    let paths = '';
    for (let i = 0; i < 7; i++) {
      const key = F.addDays(start, i);
      const a0 = -90 + i * (seg + gap) + gap / 2; const a1 = a0 + seg;
      const p = (a) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
      const [x0, y0] = p(a0); const [x1, y1] = p(a1);
      const e = entries[key];
      const fill = categoryColor(e);
      const isToday = key === today;
      paths += `<path d="M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}" class="seg${fill ? ' on' : ''}${isToday ? ' today' : ''}" ${fill ? `style="stroke:${fill}${e.isRest ? ';opacity:.45' : ''}"` : ''}><title>${esc(F.WEEKDAYS[F.parseKey(key).getDay()])}</title></path>`;
    }
    const count = DB.stats.sessionsThisWeek(entries, settings, today);
    const met = count >= settings.weeklyTarget;
    return `<svg viewBox="0 0 120 120" class="week-ring${met ? ' met' : ''}" role="img" aria-label="${count} of ${settings.weeklyTarget} sessions this week">${paths}<text x="60" y="64" text-anchor="middle" class="ring-num">${count}</text><text x="60" y="82" text-anchor="middle" class="ring-sub">of ${settings.weeklyTarget} this week</text></svg>`;
  }

  function lastSessionQuick(entries) {
    const list = Object.values(entries).filter(DB.stats.isSession).sort((a, b) => (a.date < b.date ? 1 : -1));
    const last = list[0];
    if (!last) return null;
    return { text: last.rawText, label: last.label ? `Same as last ${last.label.toLowerCase().replace(/ day$/, '')} day` : 'Same as last session' };
  }

  // ---------- render ----------
  function render() {
    if (!root) return;
    const settings = DB.store.settings;
    const entries = DB.store.data.entries;
    const today = F.dateKey();
    const entry = entries[today];
    const g = greeting(entries, settings, today);
    const showCard = entry && !state.writing;
    const sameQ = lastSessionQuick(entries);
    clearInterval(phTimer);

    root.innerHTML = `
      <header class="today-head">
        <div class="greet"><h1 class="display">${esc(g.h)}</h1><p class="sub">${esc(g.sub)}</p></div>
        <button class="ring-btn" aria-label="Open this week in the Journal">${weekRingSvg(entries, settings, today)}</button>
      </header>
      ${!Object.keys(entries).length ? `<div class="welcome-card"><div class="welcome-art">${DB.icon('today', 34)}</div><p>No forms. No lists. Type something like <em>“bench 3x10 60kg”</em> or <em>“ran 5k in 28 min”</em>, then hold Save.</p></div>` : ''}
      <section class="today-body"></section>`;

    const body = $('.today-body', root);
    if (showCard) renderCardView(body, entry);
    else renderWriter(body, entry, sameQ);
    $('.ring-btn', root).addEventListener('click', () => DB.app.go('journal'));
  }

  function renderCardView(body, entry) {
    const card = DB.card.cardEl(entry);
    const wrap = html('<div class="today-card"></div>');
    wrap.appendChild(card);
    card.addEventListener('click', () => DB.app.openDay(entry.date));
    body.appendChild(wrap);
    const mood = html(`<div class="mood-row" role="group" aria-label="How did it feel?"><span class="mood-q">How did it feel?</span>${MOODS.map((m) => `<button class="pill${entry.mood === m ? ' on' : ''}" data-mood="${m}">${m}</button>`).join('')}</div>`);
    mood.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mood]');
      if (!b) return;
      DB.ui.haptic('select');
      DB.store.updateEntry(entry.date, { mood: entry.mood === b.dataset.mood ? null : b.dataset.mood });
    });
    body.appendChild(mood);
    const actions = html('<div class="row-actions"><button class="btn ghost" data-a="edit">Edit</button><button class="btn ghost" data-a="more">Add more</button><button class="btn ghost" data-a="open">Open card</button></div>');
    actions.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'open') DB.app.openDay(entry.date);
      else {
        state.writing = a.dataset.a === 'edit' ? 'replace' : 'append';
        state.draft = a.dataset.a === 'edit' ? entry.rawText : '';
        render();
        focusBox();
      }
    });
    body.appendChild(actions);
  }

  function focusBox() {
    const ta = $('#box', root);
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }

  function renderWriter(body, entry, sameQ) {
    const mode = state.writing || 'append';
    const quick = QUICK.map((q) => {
      if (q.id === 'same') return sameQ ? `<button class="chip quick" data-quick="same">${esc(sameQ.label)}</button>` : '';
      return `<button class="chip quick" data-quick="${q.id}">${esc(q.label)}</button>`;
    }).join('');
    body.innerHTML = `
      <div class="writer">
        ${state.writing === 'replace' ? '<p class="mode-note">Editing today’s entry</p>' : state.writing === 'append' ? '<p class="mode-note">Adding to today’s card</p>' : ''}
        <textarea id="box" class="box" rows="5" spellcheck="true" autocapitalize="sentences" aria-label="What did you do?" placeholder="${esc(PLACEHOLDERS[phIndex % PLACEHOLDERS.length])}">${esc(state.draft)}</textarea>
        <div class="readback" id="readback" aria-live="polite"></div>
        <div class="quick-row">${quick}</div>
        <div class="save-row">
          ${state.writing ? '<button class="btn ghost" id="cancel">Cancel</button>' : '<span></span>'}
          <button class="save-btn" id="save" aria-label="${DB.store.settings.holdToSave ? 'Hold to save' : 'Save'}">
            <svg viewBox="0 0 72 72" class="save-ring"><circle cx="36" cy="36" r="30" class="track"/><circle cx="36" cy="36" r="30" class="fill"/></svg>
            <span class="save-label">${DB.store.settings.holdToSave ? 'Hold<br>to save' : 'Save'}</span>
          </button>
        </div>
      </div>`;

    const ta = $('#box', body);
    ta.addEventListener('input', () => { state.draft = ta.value; updateReadback(); });
    $('.quick-row', body).addEventListener('click', (e) => {
      const b = e.target.closest('[data-quick]');
      if (!b) return;
      const q = QUICK.find((x) => x.id === b.dataset.quick);
      const text = q.id === 'same' ? sameQ.text : q.text;
      DB.ui.haptic('select');
      ta.value = ta.value.trim() && q.id !== 'same' ? `${ta.value.trim()}\n${text}` : text;
      state.draft = ta.value;
      updateReadback();
      ta.focus();
    });
    const cancel = $('#cancel', body);
    if (cancel) cancel.addEventListener('click', () => { state = { writing: null, draft: '' }; render(); });
    bindSave($('#save', body), ta, mode);
    updateReadback();
    phTimer = setInterval(() => {
      if (!ta.isConnected) { clearInterval(phTimer); return; }
      if (!ta.value) { phIndex++; ta.placeholder = PLACEHOLDERS[phIndex % PLACEHOLDERS.length]; }
    }, 4200);
    if (!DB.ui.reduceMotion()) ta.classList.add('breathe');
  }

  function updateReadback() {
    const box = $('#box', root); const rb = $('#readback', root);
    if (!box || !rb) return;
    const text = box.value;
    box.classList.toggle('has-text', !!text.trim());
    if (!text.trim()) { rb.innerHTML = ''; return; }
    const parsed = DB.store.parseText(text);
    const s = DB.store.settings;
    const chips = [];
    parsed.items.forEach((it, idx) => {
      const sum = F.itemSummary(it, s);
      const ex = DB.store.exerciseById(it.exerciseId);
      chips.push(`<button class="chip read" data-fix="${idx}" title="Tap to correct"><b>${esc(ex ? ex.name : it.name)}</b>${sum ? ` · <span class="num">${esc(sum)}</span>` : ''}</button>`);
    });
    if (parsed.isRest) chips.push('<span class="chip read rest"><b>Rest day</b></span>');
    if (parsed.label) chips.push(`<span class="chip read soft">${esc(parsed.label)}</span>`);
    if (parsed.mood) chips.push(`<span class="chip read soft">Feeling: ${esc(parsed.mood)}</span>`);
    parsed.notes.forEach((n, idx) => chips.push(`<button class="chip read note" data-note="${idx}" title="Not recognised, tap to teach it">“${esc(n.length > 38 ? n.slice(0, 38) + '…' : n)}”</button>`));
    rb.innerHTML = chips.join('');
    $$('[data-fix]', rb).forEach((b) => b.addEventListener('click', () => openFix(parsed.items[+b.dataset.fix].raw)));
    $$('[data-note]', rb).forEach((b) => b.addEventListener('click', () => openFix(parsed.notes[+b.dataset.note])));
  }

  function aliasPhrase(raw) {
    const p = raw.toLowerCase().replace(/[\d.:@x×/]+/g, ' ').replace(/\b(kg|kgs|lb|lbs|km|mi|min|mins|hr|hrs|sets?|reps?|in|for|at|around|of|with|till|failure)\b/g, ' ').replace(/\s+/g, ' ').trim();
    return p;
  }

  /** "Teach it" sheet: pick the right exercise (or create one); the app remembers the correction. */
  function openFix(raw) {
    const phrase = aliasPhrase(raw);
    if (!phrase) { DB.ui.toast('Nothing to teach from that line.'); return; }
    const exs = DB.store.visibleExercises().sort((a, b) => a.name.localeCompare(b.name));
    const s = DB.ui.sheet({
      title: `What is “${phrase}”?`,
      tall: true,
      body: `<input class="search" id="fix-q" placeholder="Search exercises…" autocomplete="off"><div class="pick-list" id="fix-list"></div>
        <div class="new-ex"><p class="hint">Not in the list? Add it:</p><div class="new-row"><input id="new-name" placeholder="Name" value="${esc(phrase.replace(/\b\w/g, (c) => c.toUpperCase()))}"><select id="new-cat">${DB.exercises.CATEGORIES.map((c) => `<option value="${c}">${DB.exercises.CATEGORY_LABEL[c]}</option>`).join('')}</select><button class="btn primary" id="new-add">Add</button></div></div>`
    });
    const list = $('#fix-list', s.body);
    const draw = (q = '') => {
      const f = exs.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
      list.innerHTML = f.map((e) => `<button class="pick" data-id="${e.id}">${esc(e.name)}<small>${DB.exercises.CATEGORY_LABEL[e.category]}</small></button>`).join('') || '<p class="hint">No match.</p>';
    };
    draw();
    $('#fix-q', s.body).addEventListener('input', (e) => draw(e.target.value));
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      DB.store.learnAlias(phrase, b.dataset.id);
      DB.ui.toast('Got it. I’ll remember that.');
      s.close(); updateReadback();
    });
    $('#new-add', s.body).addEventListener('click', () => {
      const name = $('#new-name', s.body).value.trim();
      if (!name) return;
      const ex = DB.store.addExercise(name, $('#new-cat', s.body).value);
      DB.store.learnAlias(phrase, ex.id);
      DB.ui.toast(`Added ${ex.name}.`);
      s.close(); updateReadback();
    });
  }

  // ---------- hold to save ----------
  function bindSave(btn, ta, mode) {
    const settings = DB.store.settings;
    let timer = null;
    const fill = $('.fill', btn);
    const cancel = () => {
      clearTimeout(timer); timer = null;
      btn.classList.remove('holding');
      if (fill) fill.style.removeProperty('transition');
    };
    const start = (e) => {
      if (e.button != null && e.button > 0) return;
      if (!ta.value.trim()) { DB.ui.toast('Write a line first.'); ta.focus(); return; }
      if (!settings.holdToSave) { commit(ta, mode); return; }
      e.preventDefault();
      DB.ui.haptic('tick');
      btn.classList.add('holding');
      timer = setTimeout(() => { cancel(); commit(ta, mode); }, DB.ui.reduceMotion() ? 250 : HOLD_MS);
    };
    btn.addEventListener('pointerdown', start);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, cancel));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (ta.value.trim()) commit(ta, mode); }
    });
  }

  function commit(ta, mode) {
    const text = ta.value.trim();
    if (!text) return;
    const today = F.dateKey();
    const settings = DB.store.settings;
    const beforeCount = DB.stats.sessionsThisWeek(DB.store.data.entries, settings, today);
    const hadPB = !!DB.stats.personalBests(DB.store.data.entries, DB.store.resolveId)[today];
    DB.ui.haptic('double'); DB.ui.sound('tock');
    const entry = DB.store.saveEntry(today, text, mode);
    state = { writing: null, draft: '' };
    const unlocked = DB.store.refreshUnlocks();
    const afterCount = DB.stats.sessionsThisWeek(DB.store.data.entries, settings, today);
    const pbNow = !!DB.stats.personalBests(DB.store.data.entries, DB.store.resolveId)[today];
    render();
    const card = $('.today-card .card', root);
    if (card && !DB.ui.reduceMotion()) card.classList.add('forming');
    setTimeout(() => DB.ui.sound('paper'), 120);
    if (pbNow && !hadPB) {
      setTimeout(() => { DB.ui.haptic('celebrate'); DB.ui.sound('chime'); DB.ui.toast('A new personal best ★'); if (card) card.classList.add('shimmer'); }, 600);
    }
    if (beforeCount < settings.weeklyTarget && afterCount >= settings.weeklyTarget) {
      setTimeout(() => { DB.ui.haptic('medium'); DB.ui.sound('bell'); const ring = $('.week-ring', root); if (ring) ring.classList.add('glow'); DB.ui.toast('Week target met. Nicely done.'); }, 1100);
    }
    if (unlocked.length) setTimeout(() => DB.ui.toast(`Unlocked: ${unlocked.map((b) => b.name).join(', ')}`), 1800);
    return entry;
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => {
      if (what === 'settings' || what === 'entry' || what === 'import' || what === 'erase' || what === 'alias') {
        if (what === 'alias') return;
        // keep a half-written draft when only settings changed
        const ta = $('#box', root);
        if (ta) state.draft = ta.value;
        render();
      }
    });
    render();
  }

  function prefill(text, mode = 'append') {
    state = { writing: mode, draft: text };
    render();
    focusBox();
  }

  DB.views = DB.views || {};
  DB.views.today = { mount, render, prefill };
})(globalThis.DB = globalThis.DB || {});
