/* Overview: patterns. Year heatmap, weekly rhythm, weekly target and streak, monthly recap. */
(function (DB) {
  const { $, html, esc } = DB.ui;
  const F = DB.format;
  let root = null;

  function heatmap(entries, settings) {
    const today = F.dateKey();
    const end = F.addDays(F.weekStartKey(today, settings.weekStart), 6);
    const start = F.addDays(end, -(53 * 7) + 1);
    let cols = '';
    let monthLabels = '';
    let lastMonth = -1;
    for (let w = 0; w < 53; w++) {
      let col = '';
      for (let d = 0; d < 7; d++) {
        const key = F.addDays(start, w * 7 + d);
        const future = key > today;
        const e = entries[key];
        const level = future ? -1 : DB.stats.intensity(e);
        const rest = e && e.isRest;
        col += `<i class="hm l${Math.max(level, 0)}${future ? ' future' : ''}${rest ? ' rest' : ''}${key === today ? ' today' : ''}" ${e && !future ? `data-date="${key}"` : ''} title="${key}"></i>`;
        if (d === 0) {
          const mo = F.parseKey(key).getMonth();
          if (mo !== lastMonth) { monthLabels += `<span style="grid-column:${w + 1}">${F.MONTHS[mo].slice(0, 3)}</span>`; lastMonth = mo; }
        }
      }
      cols += `<div class="hm-col">${col}</div>`;
    }
    return `<div class="hm-scroll"><div class="hm-months">${monthLabels}</div><div class="hm-grid">${cols}</div></div>`;
  }

  function rhythm(entries, settings) {
    const data = DB.stats.weeklyRhythm(entries, settings, 12);
    const max = Math.max(settings.weeklyTarget + 1, ...data.map((d) => d.count));
    const h = 110;
    const bars = data.map((d, i) => {
      const bh = (d.count / max) * h;
      return `<g><rect x="${i * 26 + 6}" y="${h - bh + 8}" width="16" height="${Math.max(bh, d.count ? 4 : 2)}" rx="8" class="bar${d.count >= settings.weeklyTarget ? ' met' : ''}${d.count === 0 ? ' zero' : ''}"><title>Week of ${d.weekStart}: ${d.count}</title></rect></g>`;
    }).join('');
    const ty = h - (settings.weeklyTarget / max) * h + 8;
    return `<svg viewBox="0 0 320 130" class="rhythm" role="img" aria-label="Sessions per week, last 12 weeks">${bars}<line x1="0" x2="320" y1="${ty}" y2="${ty}" class="target"/><text x="316" y="${ty - 4}" text-anchor="end" class="target-label">target ${settings.weeklyTarget}</text></svg>`;
  }

  function render() {
    if (!root) return;
    const entries = DB.store.data.entries;
    const settings = DB.store.settings;
    const today = F.dateKey();
    const sessions = DB.stats.sessionList(entries);
    const streak = DB.stats.streakWeeks(entries, settings, today);
    const longest = DB.stats.longestStreak(entries, settings);
    const days = DB.stats.dayStreak(entries, today);
    const km = sessions.reduce((s, e) => s + DB.stats.entryTotals(e).distanceKm, 0);
    const vol = sessions.reduce((s, e) => s + DB.stats.entryTotals(e).volumeKg, 0);
    const miles = DB.stats.milestones(entries, settings, DB.store.resolveId);
    const done = miles.filter((m) => m.done).length;

    if (!sessions.length) {
      root.innerHTML = `<header class="space-head"><h1 class="display">Overview</h1></header><div class="empty"><div class="empty-art">${DB.icon('overview', 44)}</div><h2 class="display">Patterns appear here.</h2><p>After a few logged days you'll see a heatmap, your weekly rhythm and your totals.</p></div>`;
      return;
    }
    root.innerHTML = `<header class="space-head"><h1 class="display">Overview</h1><div class="head-tools"><button class="btn ghost small" id="recap-btn">Monthly recap</button></div></header>
      <section class="panel streak-panel day-streak"><div class="streak-num display">${days.current}</div><div class="streak-text"><b>day${days.current === 1 ? '' : 's'} in a row</b><p class="hint">Days with a workout, one after another.${days.current && !days.doneToday ? ' Log today to keep it going.' : ''} Best: ${days.best}.</p></div></section>
      <section class="panel streak-panel"><div class="streak-num display">${streak}</div><div class="streak-text"><b>week${streak === 1 ? '' : 's'} in a row on target</b><p class="hint">A week counts when you reach your weekly target, so rest days never break it. Best: ${longest}.</p></div>
        <div class="target-row"><b>Your weekly target</b><div class="stepper"><button class="icon-btn" data-step="-1" aria-label="Fewer sessions"${settings.weeklyTarget <= 1 ? ' disabled' : ''}>−</button><b>${settings.weeklyTarget}</b><button class="icon-btn" data-step="1" aria-label="More sessions"${settings.weeklyTarget >= 14 ? ' disabled' : ''}>+</button></div></div></section>
      <section class="panel totals"><div class="stat"><b>${sessions.length}</b><span>sessions</span></div><div class="stat"><b>${esc(F.distance(km, settings.distanceUnit))}</b><span>distance</span></div><div class="stat"><b>${Math.round(F.weightIn(vol, 'kg', settings.weightUnit)).toLocaleString('en-US')}</b><span>${settings.weightUnit} lifted</span></div></section>
      <section class="panel"><h3 class="section-h">The year</h3>${heatmap(entries, settings)}<p class="hint">Each square is a day. Darker means more effort.</p></section>
      <section class="panel"><h3 class="section-h">Weekly rhythm</h3>${rhythm(entries, settings)}<p class="hint">Sessions per week, last 12 weeks.</p></section>
      <section class="panel"><h3 class="section-h">Earned backgrounds · ${done}/12 milestones</h3>${miles.map((m) => `<div class="mile${m.done ? ' done' : ''}"><span class="mile-dot">${m.done ? DB.icon('check', 14) : ''}</span><span class="mile-label">${esc(m.label)}${m.bgId ? ` <small>→ ${esc(DB.backgrounds.byId(m.bgId).name)}</small>` : ' <small>→ coming in a later update</small>'}</span><em>${m.done ? '' : esc(m.progress)}</em></div>`).join('')}</section>`;
    $('.hm-scroll', root).scrollLeft = 99999;
    $('.target-row', root).addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]');
      if (!b) return;
      const v = Math.min(14, Math.max(1, DB.store.settings.weeklyTarget + +b.dataset.step));
      DB.ui.haptic('select'); DB.store.updateSettings({ weeklyTarget: v });
    });
    $('.hm-grid', root).addEventListener('click', (e) => { const c = e.target.closest('[data-date]'); if (c) DB.app.openDay(c.dataset.date); });
    $('#recap-btn', root).addEventListener('click', openRecap);
  }

  // ---------- monthly recap (story style) ----------
  function openRecap() {
    const settings = DB.store.settings;
    const now = new Date();
    // the recap is for last month at the start of a month, otherwise the current month so far
    let y = now.getFullYear(); let m = now.getMonth();
    let sum = DB.stats.monthSummary(DB.store.data.entries, y, m, DB.store.resolveId);
    if (now.getDate() <= 7 || !sum.sessions) {
      const prev = new Date(y, m - 1, 1);
      const ps = DB.stats.monthSummary(DB.store.data.entries, prev.getFullYear(), prev.getMonth(), DB.store.resolveId);
      if (ps.sessions) { sum = ps; y = prev.getFullYear(); m = prev.getMonth(); }
    }
    if (!sum.sessions) { DB.ui.toast('Log a few sessions and your recap will appear here.'); return; }
    const longest = DB.stats.longestStreak(DB.store.data.entries, settings);
    const bg = DB.backgrounds.byId(sum.topBgId);
    const best = sum.bestDay;
    const slides = [
      { big: String(sum.sessions), small: `session${sum.sessions === 1 ? '' : 's'} in ${F.MONTHS[m]}`, note: sum.minutes ? `${Math.round(sum.minutes)} minutes of showing up` : 'every one of them counts' },
      { big: sum.km > 0 ? F.distance(sum.km, settings.distanceUnit) : String(sum.newBests), small: sum.km > 0 ? 'covered on foot, wheel or water' : `new best${sum.newBests === 1 ? '' : 's'}`, note: sum.km > 0 && sum.newBests ? `${sum.newBests} new best${sum.newBests === 1 ? '' : 's'} along the way` : '' },
      { big: best ? String(F.parseKey(best.date).getDate()) : '–', small: best ? `${F.WEEKDAYS[F.parseKey(best.date).getDay()]} was your best day` : 'your best day', note: best ? F.bullets(best.rawText).slice(0, 2).join(' · ').slice(0, 80) : '', cardDate: best && best.date },
      { big: `${longest}`, small: `week${longest === 1 ? '' : 's'} at target, longest run`, note: bg ? `Most-used background: ${bg.name}` : '' }
    ];
    let i = 0;
    const ov = html(`<div class="recap" role="dialog" aria-modal="true" aria-label="Monthly recap"><div class="recap-bars">${slides.map(() => '<i></i>').join('')}</div><button class="icon-btn recap-x" aria-label="Close">${DB.icon('close')}</button><div class="recap-slide"></div><p class="recap-tap">Tap to continue</p></div>`);
    document.body.appendChild(ov);
    const show = () => {
      const s = slides[i];
      const palette = ['dawn', 'water', 'botanical', 'night'][i % 4];
      const pick = DB.backgrounds.all.filter((b) => b.collection === palette && !b.locked)[i];
      ov.style.backgroundImage = DB.backgrounds.dataUri(pick);
      ov.style.setProperty('--ink', pick.ink);
      ov.classList.toggle('ink-light', pick.ink === DB.backgrounds.INK_LIGHT);
      $('.recap-slide', ov).innerHTML = `<div class="recap-big display">${esc(s.big)}</div><div class="recap-small">${esc(s.small)}</div><div class="recap-note">${esc(s.note)}</div>`;
      [...ov.querySelectorAll('.recap-bars i')].forEach((b, k) => b.classList.toggle('on', k <= i));
    };
    ov.addEventListener('click', (e) => {
      if (e.target.closest('.recap-x')) { ov.remove(); return; }
      if (i < slides.length - 1) { i++; DB.ui.haptic('select'); show(); } else ov.remove();
    });
    show();
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => { if (['entry', 'import', 'erase', 'settings', 'exercises'].includes(what)) render(); });
    render();
  }
  DB.views = DB.views || {};
  DB.views.overview = { mount, render };
})(globalThis.DB = globalThis.DB || {});
