/* Exercises: the library built from everything you've logged, with a page per exercise. */
(function (DB) {
  const { $, $$, html, esc } = DB.ui;
  const F = DB.format;
  let root = null; let query = '';
  let page = null; // open exercise overlay

  function render() {
    if (!root) return;
    const entries = DB.store.data.entries;
    const used = new Map();
    for (const e of Object.values(entries)) for (const it of e.items) {
      const id = DB.store.resolveId(it.exerciseId);
      used.set(id, (used.get(id) || 0) + 1);
    }
    const q = query.trim().toLowerCase();
    const items = [...used.entries()].map(([id, n]) => ({ ex: DB.store.exerciseById(id), n })).filter((x) => x.ex && (!q || x.ex.name.toLowerCase().includes(q)));
    root.innerHTML = `<header class="space-head"><h1 class="display">Exercises</h1></header>
      <div class="search-wrap">${DB.icon('search', 18)}<input id="ex-q" type="search" placeholder="Search exercises…" value="${esc(query)}" aria-label="Search exercises"></div>
      <div id="ex-list"></div>`;
    $('#ex-q', root).addEventListener('input', (e) => { query = e.target.value; render(); const i = $('#ex-q', root); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
    const listEl = $('#ex-list', root);
    if (!used.size) {
      listEl.innerHTML = `<div class="empty"><div class="empty-art">${DB.icon('exercises', 44)}</div><h2 class="display">Built as you go.</h2><p>Every exercise or activity you log gets its own page, with your best set and a trend line.</p></div>`;
      return;
    }
    const groups = DB.exercises.CATEGORIES.map((cat) => ({ cat, list: items.filter((x) => x.ex.category === cat).sort((a, b) => b.n - a.n) })).filter((g) => g.list.length);
    if (!groups.length) { listEl.innerHTML = '<div class="empty"><p>No exercise matches that.</p></div>'; return; }
    listEl.innerHTML = groups.map((g) => `<section class="ex-group"><h3>${DB.exercises.CATEGORY_LABEL[g.cat]}</h3>${g.list.map(({ ex, n }) => {
      const s = DB.stats.exerciseSummary(entries, ex.id, DB.store.resolveId);
      return `<button class="ex-row" data-id="${ex.id}"><span class="ex-name">${esc(ex.name)}</span><span class="ex-meta">${n} session${n === 1 ? '' : 's'}${s.bestKg ? ' · best ' + esc(F.weight(s.bestKg, DB.store.settings.weightUnit)) : s.longest ? ' · longest ' + esc(F.distance(s.longest, DB.store.settings.distanceUnit)) : ''}</span>${DB.icon('chevron', 18)}</button>`;
    }).join('')}</section>`).join('');
    listEl.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) openPage(b.dataset.id); };
  }

  function trendSvg(points, fmt, invert = false) {
    if (points.length < 2) return '<p class="hint">Log this one a couple more times to see a trend.</p>';
    const w = 320; const h = 120; const pad = 14;
    const vals = points.map((p) => p.v);
    let min = Math.min(...vals); let max = Math.max(...vals);
    if (min === max) { min -= 1; max += 1; }
    const x = (i) => pad + (i / (points.length - 1)) * (w - pad * 2);
    const y = (v) => { const t = (v - min) / (max - min); return pad + (invert ? t : 1 - t) * (h - pad * 2); };
    // smooth line (Catmull-Rom to Bezier)
    let d = `M ${x(0)} ${y(points[0].v)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)]; const p1 = points[i]; const p2 = points[i + 1]; const p3 = points[Math.min(points.length - 1, i + 2)];
      const c1x = x(i) + (x(i + 1) - x(Math.max(0, i - 1))) / 6; const c1y = y(p1.v) + (y(p2.v) - y(p0.v)) / 6;
      const c2x = x(i + 1) - (x(Math.min(points.length - 1, i + 2)) - x(i)) / 6; const c2y = y(p2.v) - (y(p3.v) - y(p1.v)) / 6;
      d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${x(i + 1).toFixed(1)} ${y(p2.v).toFixed(1)}`;
    }
    const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${p.pb ? 5 : 3}" class="${p.pb ? 'pb' : ''}"><title>${esc(p.date)} · ${esc(fmt(p.v))}</title></circle>`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" class="trend" role="img" aria-label="Trend over time"><path d="${d}" class="line"/>${dots}</svg><div class="trend-axis"><span>${esc(points[0].date)}</span><span>${esc(points[points.length - 1].date)}</span></div>`;
  }

  function openPage(id) {
    const ex = DB.store.exerciseById(id);
    if (!ex) return;
    closePage();
    const entries = DB.store.data.entries;
    const settings = DB.store.settings;
    const sum = DB.stats.exerciseSummary(entries, id, DB.store.resolveId);
    const pbs = DB.stats.personalBests(entries, DB.store.resolveId);
    const isDist = DB.exercises.isDistanceCategory(ex.category) && sum.distanceKm > 0;
    const isLift = sum.bestKg > 0;
    const pbDates = new Set(Object.entries(pbs).filter(([, l]) => l.some((p) => DB.store.resolveId(p.exerciseId) === id)).map(([d]) => d));
    let chart = '';
    if (isLift) chart = trendSvg(sum.trend.filter((t) => t.weightKg).map((t) => ({ date: t.date, v: F.weightIn(t.weightKg, 'kg', settings.weightUnit), pb: pbDates.has(t.date) })), (v) => `${F.trimNum(v)} ${settings.weightUnit}`);
    else if (isDist && sum.bestPace) chart = trendSvg(sum.trend.filter((t) => t.paceSec).map((t) => ({ date: t.date, v: t.paceSec, pb: pbDates.has(t.date) })), (v) => F.pace(v, settings.distanceUnit), true);
    else if (isDist) chart = trendSvg(sum.trend.filter((t) => t.distanceKm).map((t) => ({ date: t.date, v: t.distanceKm, pb: pbDates.has(t.date) })), (v) => F.distance(v, settings.distanceUnit));

    const stat = (label, value) => `<div class="stat"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;
    const stats = [stat('Sessions', sum.count)];
    if (isLift) {
      stats.push(stat('Best set', `${F.weight(sum.bestKg, settings.weightUnit)}${sum.bestSet && sum.bestSet.reps ? ' × ' + sum.bestSet.reps : ''}`));
      stats.push(stat('Total volume', `${Math.round(F.weightIn(sum.volumeKg, 'kg', settings.weightUnit)).toLocaleString('en-US')} ${settings.weightUnit}`));
    }
    if (isDist) {
      stats.push(stat('Total distance', F.distance(sum.distanceKm, settings.distanceUnit)));
      stats.push(stat('Longest', F.distance(sum.longest, settings.distanceUnit)));
      if (sum.bestPace) stats.push(stat('Best pace', F.pace(sum.bestPace, settings.distanceUnit)));
    }
    if (sum.last) stats.push(stat('Last session', shortDate(sum.last.date)));

    const rows = sum.sessions.slice().reverse().map((s) => {
      const line = s.items.map((it) => F.itemSummary(it, settings)).filter(Boolean).join(' + ') || 'logged';
      return `<button class="sess-row" data-date="${s.date}"><span>${pbDates.has(s.date) ? DB.icon('star', 15) : ''}${esc(shortDate(s.date))}</span><em>${esc(line)}</em></button>`;
    }).join('');

    page = html(`<div class="ex-page" role="dialog" aria-modal="true" aria-label="${esc(ex.name)}">
      <div class="dc-bar"><button class="icon-btn" id="ex-close" aria-label="Back">${DB.icon('close')}</button><div class="dc-title">${DB.exercises.CATEGORY_LABEL[ex.category]}</div><span style="width:44px"></span></div>
      <div class="ex-scroll"><h1 class="display">${esc(ex.name)}</h1>
        <div class="stats-grid">${stats.join('')}</div>
        <div class="chart-card">${chart || '<p class="hint">Nothing to chart yet.</p>'}</div>
        <div class="row-actions"><button class="btn ghost" id="ex-rename">Rename</button><button class="btn ghost" id="ex-merge">Merge into…</button></div>
        <h3 class="section-h">Sessions</h3><div class="sess-list">${rows}</div></div></div>`);
    document.body.appendChild(page);
    requestAnimationFrame(() => page.classList.add('open'));
    $('#ex-close', page).addEventListener('click', closePage);
    $('.sess-list', page).addEventListener('click', (e) => { const b = e.target.closest('[data-date]'); if (b) DB.app.openDay(b.dataset.date); });
    $('#ex-rename', page).addEventListener('click', () => renameSheet(ex));
    $('#ex-merge', page).addEventListener('click', () => mergeSheet(ex));
  }
  function closePage() { if (page) { page.remove(); page = null; } }
  function shortDate(key) { const d = F.parseKey(key); return `${F.WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${F.MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; }

  function renameSheet(ex) {
    const s = DB.ui.sheet({ title: 'Rename', body: `<label class="field"><span>Name</span><input id="rn" value="${esc(ex.name)}"></label><div class="sheet-btns"><button class="btn ghost" data-a="no">Cancel</button><button class="btn primary" data-a="yes">Save</button></div>` });
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'yes') {
        const name = $('#rn', s.body).value.trim();
        if (name) { DB.store.renameExercise(ex.id, name); DB.ui.toast('Renamed.'); s.close(); openPage(ex.id); render(); return; }
      }
      s.close();
    });
  }
  function mergeSheet(ex) {
    const others = DB.store.visibleExercises().filter((e) => e.id !== ex.id).sort((a, b) => a.name.localeCompare(b.name));
    const s = DB.ui.sheet({ title: `Merge “${ex.name}” into…`, tall: true, body: `<p class="hint">Sessions move over and the app remembers, so future logs of “${esc(ex.name.toLowerCase())}” land in the right place.</p><input class="search" id="mq" placeholder="Search…"><div class="pick-list" id="ml"></div>` });
    const draw = (q = '') => { $('#ml', s.body).innerHTML = others.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60).map((e) => `<button class="pick" data-id="${e.id}">${esc(e.name)}<small>${DB.exercises.CATEGORY_LABEL[e.category]}</small></button>`).join(''); };
    draw();
    $('#mq', s.body).addEventListener('input', (e) => draw(e.target.value));
    $('#ml', s.body).addEventListener('click', async (e) => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      const target = DB.store.exerciseById(b.dataset.id);
      const ok = await DB.ui.confirm(`Merge “${ex.name}” into “${target.name}”?`, 'Merge');
      if (!ok) return;
      DB.store.mergeExercise(ex.id, target.id);
      s.close(); closePage(); render(); DB.ui.toast('Merged. I’ll remember that.');
    });
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => { if (['entry', 'exercises', 'import', 'erase', 'settings'].includes(what)) { if (!page) render(); } });
    render();
  }
  DB.views = DB.views || {};
  DB.views.exercises = { mount, render };
})(globalThis.DB = globalThis.DB || {});
