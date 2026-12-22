/* Log: every day's workout as plain text, exactly as typed, newest first. Card edits don't change it. */
(function (DB) {
  const { $, esc } = DB.ui;
  const F = DB.format;
  let root = null; let query = '';

  function dayLabel(key) {
    const d = F.parseKey(key);
    return `${F.WEEKDAYS[d.getDay()]} ${d.getDate()} ${F.MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  function matches(e) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const hay = `${e.logText} ${dayLabel(e.date)}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  }

  function drawList() {
    const list = $('#log-list', root);
    const all = DB.store.entriesSorted('desc');
    if (!all.length) {
      list.innerHTML = `<div class="empty"><div class="empty-art">${DB.icon('log', 44)}</div><h2 class="display">Your words, day by day.</h2><p>Everything you type on Today is kept here.</p></div>`;
      return;
    }
    const shown = all.filter(matches);
    if (!shown.length) { list.innerHTML = '<div class="empty"><p>Nothing matches that. Try a different word.</p></div>'; return; }
    let month = '';
    list.innerHTML = shown.map((e) => {
      let head = '';
      if (e.date.slice(0, 7) !== month) {
        month = e.date.slice(0, 7);
        head = `<h2 class="log-month display">${F.MONTHS[+month.slice(5) - 1]} ${month.slice(0, 4)}</h2>`;
      }
      return `${head}<button class="log-day" data-date="${e.date}"><h3>${esc(dayLabel(e.date))}</h3><p class="log-text">${esc(e.logText)}</p></button>`;
    }).join('');
  }

  /** Scrolls to the chosen date, or the closest earlier day that has an entry. */
  function jumpTo(key) {
    if (!key) return;
    query = ''; $('#log-q', root).value = ''; drawList();
    const days = Array.from(root.querySelectorAll('.log-day'));
    const hit = days.find((el) => el.dataset.date <= key);
    if (!hit) { DB.ui.toast('Nothing logged on or before that day.'); return; }
    if (hit.dataset.date !== key) DB.ui.toast(`Nothing on that day. Showing ${dayLabel(hit.dataset.date)}.`);
    hit.scrollIntoView({ block: 'center', behavior: DB.ui.reduceMotion() ? 'auto' : 'smooth' });
    hit.classList.add('flash');
    setTimeout(() => hit.classList.remove('flash'), 1600);
  }

  function render() {
    if (!root) return;
    root.innerHTML = `<header class="space-head"><h1 class="display">Log</h1></header>
      <div class="search-wrap">${DB.icon('search', 18)}<input id="log-q" type="search" placeholder="Search your words…" value="${esc(query)}" aria-label="Search the log"></div>
      <label class="log-jump"><span class="hint">Go to date</span><input id="log-date" type="date" max="${F.dateKey()}"></label>
      <div id="log-list"></div>`;
    $('#log-q', root).addEventListener('input', (e) => { query = e.target.value; drawList(); });
    $('#log-date', root).addEventListener('change', (e) => jumpTo(e.target.value));
    $('#log-list', root).addEventListener('click', (e) => { const b = e.target.closest('[data-date]'); if (b) DB.app.openDay(b.dataset.date); });
    drawList();
  }

  function mount(el) {
    root = el;
    DB.store.subscribe((what) => { if (['entry', 'import', 'erase'].includes(what)) render(); });
    render();
  }
  DB.views = DB.views || {};
  DB.views.log = { mount, render };
})(globalThis.DB = globalThis.DB || {});
