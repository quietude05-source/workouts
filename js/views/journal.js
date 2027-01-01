/* Journal: the stack of day cards (newest first), quiet gap strips, month dividers,
 * filters + search drawer, and a Calendar mode (pinch or tap to switch). */
(function (DB) {
  const { $, $$, html, esc } = DB.ui;
  const F = DB.format;
  const { shortDate } = F;
  const FILTERS = [['all', 'All'], ['strength', 'Strength'], ['cardio', 'Cardio'], ['outdoor', 'Outdoor'], ['mobility', 'Mobility'], ['sport', 'Sport']];
  let root = null; let list = null;
  let ui = { mode: 'stack', filter: 'all', query: '', drawer: false, calMonth: null };

  // "3×8" and "3x8" are the same thing to someone searching
  const plain = (s) => String(s).toLowerCase().replace(/×/g, 'x');

  /** Everything about a day that can be searched: what was typed, the card, the date and the kind of workout. */
  function searchText(e) {
    const d = F.parseKey(e.date);
    return plain([e.rawText, e.logText, e.label, e.mood, e.note, e.isRest ? 'rest day' : '',
      F.WEEKDAYS[d.getDay()], d.getDate(), F.MONTHS[d.getMonth()], d.getFullYear(), `${d.getDate()}/${d.getMonth() + 1}`, e.date,
      ...DB.stats.filterGroups(e),
      ...e.items.map((i) => (DB.store.exerciseById(i.exerciseId) || i).name)].filter(Boolean).join(' '));
  }

  function matches(e) {
    if (ui.filter !== 'all' && !DB.stats.filterGroups(e).has(ui.filter)) return false;
    const q = plain(ui.query).trim();
    if (!q) return true;
    const hay = searchText(e);
    return q.split(/\s+/).every((w) => hay.includes(w));
  }

  function render() {
    if (!root) return;
    const typing = !!document.activeElement && document.activeElement.id === 'j-q';
    const entries = DB.store.entriesSorted('desc');
    const filtering = ui.filter !== 'all' || ui.query.trim();
    root.innerHTML = `
      <header class="space-head"><h1 class="display">Journal</h1>
        <div class="head-tools">
          <button class="icon-btn${ui.drawer || filtering ? ' on' : ''}" id="j-filter" aria-label="Filter and search" aria-expanded="${ui.drawer}">${DB.icon('filter')}</button>
          <button class="icon-btn" id="j-mode" aria-label="Switch between Stack and Calendar view">${DB.icon(ui.mode === 'stack' ? 'grid' : 'stack')}</button>
        </div></header>
      <div class="drawer${ui.drawer ? ' open' : ''}"><div class="drawer-in">
        <div class="search-wrap">${DB.icon('search', 18)}<input id="j-q" type="search" placeholder="Search “squat”, “morning”…" value="${esc(ui.query)}" aria-label="Search the journal"></div>
        <div class="chips-row">${FILTERS.map(([id, label]) => `<button class="chip${ui.filter === id ? ' on' : ''}" data-filter="${id}">${label}</button>`).join('')}</div>
      </div></div>
      <div id="j-list"></div>`;
    list = $('#j-list', root);
    // a background refresh (such as syncing) must not take the cursor away
    if (typing && ui.drawer) $('#j-q', root).focus({ preventScroll: true });
    $('#j-filter', root).addEventListener('click', () => { ui.drawer = !ui.drawer; render(); if (ui.drawer) $('#j-q', root).focus(); });
    $('#j-mode', root).addEventListener('click', () => { ui.mode = ui.mode === 'stack' ? 'calendar' : 'stack'; DB.ui.haptic('select'); render(); });
    $('#j-q', root).addEventListener('input', (e) => { ui.query = e.target.value; drawList(); });
    $('.chips-row', root).addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]'); if (!b) return;
      ui.filter = b.dataset.filter; DB.ui.haptic('select');
      $$('.chips-row .chip', root).forEach((c) => c.classList.toggle('on', c.dataset.filter === ui.filter));
      drawList();
    });
    drawList();
  }

  function drawList() {
    if (!list) return;
    // typed words are looked up across every month, so results are listed even in Calendar mode
    if (ui.mode === 'calendar' && !ui.query.trim()) { drawCalendar(); return; }
    list.onclick = null;
    const settings = DB.store.settings;
    const all = DB.store.entriesSorted('desc');
    if (!all.length) {
      list.innerHTML = `<div class="empty"><div class="empty-art">${DB.icon('journal', 44)}</div><h2 class="display">Your first card will live here.</h2><p>Log a workout on Today and it folds into a card.</p></div>`;
      return;
    }
    const filtering = ui.filter !== 'all' || ui.query.trim();
    const pbs = DB.stats.personalBests(DB.store.data.entries, DB.store.resolveId);
    const frag = document.createDocumentFragment();
    stackZ = 0;
    let lastMonth = '';
    let prevKey = null;
    const visible = all.filter((e) => (filtering ? matches(e) : true));
    if (!visible.length) { list.innerHTML = '<div class="empty"><p>Nothing matches that. Try a different word.</p></div>'; return; }

    for (const e of visible) {
      const month = e.date.slice(0, 7);
      if (month !== lastMonth) {
        const [y, mo] = month.split('-').map(Number);
        const sum = DB.stats.monthSummary(DB.store.data.entries, y, mo - 1, DB.store.resolveId);
        frag.appendChild(html(`<div class="month-divider" data-month="${month}"><h2 class="display">${F.MONTHS[mo - 1]}<small>${y}</small></h2><p>${esc(DB.stats.summaryLine(sum, settings))}</p></div>`));
        lastMonth = month; prevKey = null;
      }
      // quiet gaps between sessions (only when not filtering)
      if (!filtering && prevKey) {
        const gapDays = F.daysBetween(e.date, prevKey) - 1;
        if (gapDays > 0) {
          const from = F.addDays(e.date, 1); const to = F.addDays(prevKey, -1);
          const sameMonthTo = to.slice(0, 7) === month ? to : `${month}-${String(new Date(+month.slice(0, 4), +month.slice(5), 0).getDate()).padStart(2, '0')}`;
          const days = F.daysBetween(from, sameMonthTo) + 1;
          if (days > 0) frag.appendChild(gapStrip(from, sameMonthTo, days));
        }
      }
      if (e.isRest) frag.appendChild(restStrip(e));
      else frag.appendChild(cardRow(e, pbs));
      prevKey = e.date;
    }
    list.innerHTML = '';
    list.appendChild(frag);
    attachStackEffects();
  }

  function gapStrip(from, to, days) {
    const label = days === 1 ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`;
    const b = html(`<button class="strip gap" aria-label="${esc(label)}, ${days} quiet day${days === 1 ? '' : 's'}. Log a missed workout"><span>${esc(label)}</span><i>${days === 1 ? 'quiet' : `${days} quiet days`} · log</i></button>`);
    b.addEventListener('click', () => DB.views.today.logDay(to));
    return b;
  }
  function restStrip(e) {
    const b = html(`<button class="strip rest"><span>${esc(shortDate(e.date))}</span><i>rest day${e.mood ? ' · ' + esc(e.mood.toLowerCase()) : ''}</i></button>`);
    b.addEventListener('click', () => DB.app.openDay(e.date));
    return b;
  }
  let stackZ = 0;
  function cardRow(e, pbs) {
    const wrap = html('<div class="stack-item"></div>');
    wrap.style.zIndex = String(1000 - stackZ++);
    const card = DB.card.cardEl(e, { pbs, compact: true });
    card.addEventListener('click', () => DB.app.openDay(e.date));
    card.setAttribute('role', 'button'); card.tabIndex = 0;
    card.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') DB.app.openDay(e.date); });
    wrap.appendChild(card);
    return wrap;
  }

  // cards overlap like a deck, then spread as you scroll
  let scroller = null; let raf = 0; let lastY = 0; let lastT = 0;
  function attachStackEffects() {
    scroller = root.closest('.space');
    if (!scroller || scroller._stackBound) return;
    scroller._stackBound = true;
    scroller.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; updateStack(); });
    }, { passive: true });
    updateStack();
  }
  let lastMonthTick = '';
  function updateStack() {
    if (DB.ui.reduceMotion() || !scroller || ui.mode !== 'stack') return;
    const now = performance.now();
    const y = scroller.scrollTop;
    const v = Math.max(-1, Math.min(1, (y - lastY) / Math.max(16, now - lastT) / 2));
    lastY = y; lastT = now;
    const vh = scroller.clientHeight;
    for (const it of $$('.stack-item', root)) {
      const r = it.getBoundingClientRect();
      const c = r.top + r.height / 2;
      const t = Math.max(0, Math.min(1, c / vh)); // 0 top .. 1 bottom
      const card = it.firstElementChild;
      const spread = 1 - Math.abs(t - 0.5) * 0.12;
      card.style.transform = `translateY(${((0.5 - t) * 10).toFixed(1)}px) scale(${spread.toFixed(3)}) rotate(${(v * 0.8 * (t - 0.5)).toFixed(2)}deg)`;
    }
    const dividers = $$('.month-divider', root);
    for (const d of dividers) {
      const top = d.getBoundingClientRect().top;
      if (top > 60 && top < 130 && lastMonthTick !== d.dataset.month) { lastMonthTick = d.dataset.month; DB.ui.haptic('tick'); }
    }
  }

  // ---------- calendar mode ----------
  function drawCalendar() {
    const entries = DB.store.data.entries;
    const settings = DB.store.settings;
    const today = F.dateKey();
    const ym = ui.calMonth || today.slice(0, 7);
    const [y, m] = ym.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const lead = (first.getDay() - settings.weekStart + 7) % 7;
    const days = new Date(y, m, 0).getDate();
    const dow = Array.from({ length: 7 }, (_, i) => F.WEEKDAYS[(settings.weekStart + i) % 7].slice(0, 1));
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<span class="cal-cell blank"></span>';
    for (let d = 1; d <= days; d++) {
      const key = `${ym}-${String(d).padStart(2, '0')}`;
      const e = entries[key];
      const ok = e && (ui.filter === 'all' && !ui.query.trim() ? true : matches(e));
      if (e && ok) {
        const bg = DB.backgrounds.byId(e.backgroundId) || DB.backgrounds.all[0];
        cells += `<button class="cal-cell has${e.isRest ? ' rest' : ''}${key === today ? ' today' : ''}" data-date="${key}" style="background-image:${DB.backgrounds.dataUri(bg)};color:${bg.ink}" aria-label="${esc(shortDate(key))}"><span>${d}</span></button>`;
      } else if (!e && key <= today) cells += `<button class="cal-cell empty${key === today ? ' today' : ''}" data-log="${key}" aria-label="${esc(shortDate(key))}, nothing logged. Log a workout"><span>${d}</span></button>`;
      else cells += `<span class="cal-cell empty"><span>${d}</span></span>`;
    }
    const sum = DB.stats.monthSummary(entries, y, m - 1, DB.store.resolveId);
    list.innerHTML = `<div class="cal"><div class="cal-nav"><button class="icon-btn" data-nav="-1" aria-label="Previous month">${DB.icon('chevron').replace('<svg', '<svg style="transform:scaleX(-1)"')}</button><div><h2 class="display">${F.MONTHS[m - 1]} <small>${y}</small></h2><p>${esc(DB.stats.summaryLine(sum, settings))}</p></div><button class="icon-btn" data-nav="1" aria-label="Next month">${DB.icon('chevron')}</button></div>
      <div class="cal-grid dow">${dow.map((d) => `<span>${d}</span>`).join('')}</div><div class="cal-grid">${cells}</div></div>`;
    list.onclick = (ev) => {
      const nav = ev.target.closest('[data-nav]');
      if (nav) {
        const d = new Date(y, m - 1 + +nav.dataset.nav, 1);
        ui.calMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        drawCalendar(); return;
      }
      const c = ev.target.closest('[data-date]');
      if (c) DB.app.openDay(c.dataset.date);
      const empty = ev.target.closest('[data-log]');
      if (empty) DB.views.today.logDay(empty.dataset.log);
    };
  }

  // pinch to switch between Stack and Calendar
  function bindPinch(el) {
    let d0 = null;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 2) d0 = dist(e.touches); }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (d0 == null || e.touches.length !== 2) return;
      const r = dist(e.touches) / d0;
      if (r < 0.7 && ui.mode === 'stack') { ui.mode = 'calendar'; d0 = null; DB.ui.haptic('select'); render(); }
      else if (r > 1.35 && ui.mode === 'calendar') { ui.mode = 'stack'; d0 = null; DB.ui.haptic('select'); render(); }
    }, { passive: true });
    el.addEventListener('touchend', () => { d0 = null; }, { passive: true });
  }

  function showWeek() {
    ui = { ...ui, mode: 'stack', filter: 'all', query: '' };
    render();
    const space = root.closest('.space');
    if (space) space.scrollTop = 0;
  }

  function mount(el) {
    root = el;
    bindPinch(el);
    DB.store.subscribe((what) => { if (['entry', 'import', 'erase', 'settings', 'unlock'].includes(what)) render(); });
    render();
  }

  DB.views = DB.views || {};
  DB.views.journal = { mount, render, showWeek };
})(globalThis.DB = globalThis.DB || {});
