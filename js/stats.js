/* Derived values, computed on demand and never stored: weekly counts, streaks, personal bests, totals. */
(function (DB) {
  const F = DB.format;

  function isSession(e) {
    return !!e && !e.isRest && (e.items.length > 0 || (e.rawText || '').trim().length > 0);
  }
  function sessionList(entries) {
    return Object.values(entries).filter(isSession).sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  function entryTotals(e) {
    let volumeKg = 0; let distanceKm = 0; let durationSec = 0; let heaviestKg = 0; let heaviestName = '';
    for (const it of e.items) {
      for (const s of it.sets || []) {
        const kg = F.toKg(s.weight, s.unit) || 0;
        volumeKg += kg * (s.reps || 0);
        if (kg > heaviestKg) { heaviestKg = kg; heaviestName = it.name; }
      }
      distanceKm += it.distanceKm || 0;
      durationSec += it.durationSec || 0;
    }
    return { volumeKg, distanceKm, durationSec, heaviestKg, heaviestName };
  }

  /** The single most impressive number of the day, chosen automatically. */
  function heroStat(e, settings) {
    const t = entryTotals(e);
    const wu = settings.weightUnit; const du = settings.distanceUnit;
    if (t.distanceKm > 0) {
      const v = du === 'mi' ? t.distanceKm / F.KM_PER_MI : t.distanceKm;
      return { value: F.trimNum(v, 1), unit: du, label: 'distance' };
    }
    if (t.heaviestKg > 0) {
      return { value: F.trimNum(F.weightIn(t.heaviestKg, 'kg', wu), 1), unit: wu, label: t.heaviestName ? `heaviest · ${t.heaviestName}` : 'heaviest lift' };
    }
    if (t.durationSec > 0) {
      const m = Math.round(t.durationSec / 60);
      return { value: String(m), unit: 'min', label: 'time' };
    }
    if (e.items.length) return { value: String(e.items.length), unit: e.items.length === 1 ? 'exercise' : 'exercises', label: 'logged' };
    if (e.isRest) return { value: 'Rest', unit: '', label: 'day' };
    return { value: '✓', unit: '', label: 'showed up' };
  }

  function primaryCategory(e) {
    if (e.isRest) return 'rest';
    const counts = {};
    for (const it of e.items) counts[it.category] = (counts[it.category] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : 'strength';
  }
  /** Filter group for the Journal drawer. */
  function filterGroups(e) {
    const g = new Set();
    for (const it of e.items) {
      if (it.category === 'strength') g.add('strength');
      else if (it.category === 'cardio') g.add('cardio');
      else if (it.category === 'outdoor') { g.add('outdoor'); g.add('cardio'); }
      else if (it.category === 'mobility') g.add('mobility');
      else if (it.category === 'sport') g.add('sport');
    }
    return g;
  }

  // ---------- weeks ----------
  function weekCounts(entries, settings) {
    const counts = {};
    for (const e of sessionList(entries)) {
      const wk = F.weekStartKey(e.date, settings.weekStart);
      counts[wk] = (counts[wk] || 0) + 1;
    }
    return counts;
  }
  /** Consecutive weeks that met the target, ending this week (or last week if this one is still open). */
  function streakWeeks(entries, settings, today = F.dateKey()) {
    const counts = weekCounts(entries, settings);
    const target = settings.weeklyTarget || 1;
    let wk = F.weekStartKey(today, settings.weekStart);
    let streak = 0;
    if ((counts[wk] || 0) >= target) streak++;
    wk = F.addDays(wk, -7);
    while ((counts[wk] || 0) >= target) { streak++; wk = F.addDays(wk, -7); }
    return streak;
  }
  function longestStreak(entries, settings) {
    const counts = weekCounts(entries, settings);
    const keys = Object.keys(counts).sort();
    if (!keys.length) return 0;
    const target = settings.weeklyTarget || 1;
    let best = 0; let run = 0; let wk = keys[0];
    const last = F.weekStartKey(F.dateKey(), settings.weekStart);
    while (wk <= last) {
      if ((counts[wk] || 0) >= target) { run++; best = Math.max(best, run); } else run = 0;
      wk = F.addDays(wk, 7);
    }
    return best;
  }
  function weeklyRhythm(entries, settings, n = 12, today = F.dateKey()) {
    const counts = weekCounts(entries, settings);
    const start = F.weekStartKey(today, settings.weekStart);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const wk = F.addDays(start, -7 * i);
      out.push({ weekStart: wk, count: counts[wk] || 0 });
    }
    return out;
  }
  function sessionsThisWeek(entries, settings, today = F.dateKey()) {
    return weekCounts(entries, settings)[F.weekStartKey(today, settings.weekStart)] || 0;
  }
  function daysSinceLast(entries, today = F.dateKey()) {
    const list = Object.values(entries).sort((a, b) => (a.date < b.date ? 1 : -1));
    return list.length ? F.daysBetween(list[0].date, today) : null;
  }

  // ---------- personal bests ----------
  /**
   * Walks entries oldest to newest. A personal best is a lift heavier than any earlier lift of that
   * exercise, or a longer distance / faster pace (over 1 km) than before. The first ever log is never a PB.
   */
  function personalBests(entries, resolveId = (x) => x) {
    const best = {};
    const out = {};
    for (const e of Object.values(entries).sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const day = [];
      const dayBest = {};
      for (const it of e.items) {
        const id = resolveId(it.exerciseId);
        for (const s of it.sets || []) {
          const kg = F.toKg(s.weight, s.unit);
          if (kg > 0) dayBest[`${id}|weight`] = Math.max(dayBest[`${id}|weight`] || 0, kg);
        }
        if (it.distanceKm > 0) dayBest[`${id}|distance`] = Math.max(dayBest[`${id}|distance`] || 0, it.distanceKm);
        if (it.paceSecPerKm && it.distanceKm >= 1) {
          const speed = 1 / it.paceSecPerKm;
          dayBest[`${id}|pace`] = Math.max(dayBest[`${id}|pace`] || 0, speed);
        }
      }
      for (const [k, v] of Object.entries(dayBest)) {
        const prev = best[k];
        if (prev != null && v > prev + 1e-9) day.push({ key: k, exerciseId: k.split('|')[0], kind: k.split('|')[1], value: v });
        if (prev == null || v > prev) best[k] = v;
      }
      if (day.length) out[e.date] = day;
    }
    return out;
  }
  function entryHasPB(pbs, e) {
    return !!pbs[e.date];
  }

  // ---------- exercise pages ----------
  function exerciseSessions(entries, exerciseId, resolveId = (x) => x) {
    const out = [];
    for (const e of Object.values(entries).sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const its = e.items.filter((it) => resolveId(it.exerciseId) === exerciseId);
      if (its.length) out.push({ date: e.date, entry: e, items: its });
    }
    return out;
  }
  function exerciseSummary(entries, exerciseId, resolveId) {
    const sessions = exerciseSessions(entries, exerciseId, resolveId);
    let bestKg = 0; let bestSet = null; let volumeKg = 0; let distanceKm = 0; let bestPace = null; let longest = 0;
    const trend = [];
    for (const s of sessions) {
      let dayTop = 0; let dayDist = 0; let dayPace = null;
      for (const it of s.items) {
        for (const set of it.sets || []) {
          const kg = F.toKg(set.weight, set.unit) || 0;
          volumeKg += kg * (set.reps || 0);
          if (kg > dayTop) dayTop = kg;
          if (kg > bestKg) { bestKg = kg; bestSet = set; }
        }
        dayDist += it.distanceKm || 0;
        if (it.paceSecPerKm && it.distanceKm >= 1 && (dayPace == null || it.paceSecPerKm < dayPace)) dayPace = it.paceSecPerKm;
      }
      distanceKm += dayDist;
      longest = Math.max(longest, dayDist);
      if (dayPace && (bestPace == null || dayPace < bestPace)) bestPace = dayPace;
      trend.push({ date: s.date, weightKg: dayTop || null, distanceKm: dayDist || null, paceSec: dayPace });
    }
    return { sessions, count: sessions.length, bestKg, bestSet, volumeKg, distanceKm, bestPace, longest, trend,
      last: sessions.length ? sessions[sessions.length - 1] : null };
  }

  // ---------- overview ----------
  /** 0..4 shading for the year heatmap. */
  function intensity(e) {
    if (!e) return 0;
    if (e.isRest) return 0;
    const t = entryTotals(e);
    let score = 1;
    if (e.items.length >= 3) score++;
    if (t.durationSec >= 2700 || t.volumeKg >= 3000 || t.distanceKm >= 8) score++;
    if (t.durationSec >= 5400 || t.volumeKg >= 8000 || t.distanceKm >= 15) score++;
    return Math.min(4, score);
  }
  function muscleBalance(entries, monthPrefix) {
    const counts = {};
    for (const e of Object.values(entries)) {
      if (!e.date.startsWith(monthPrefix)) continue;
      for (const it of e.items) {
        const groups = it.muscles && it.muscles.length ? it.muscles : [];
        const label = DB.exercises.CATEGORY_LABEL[it.category];
        if (!groups.length && label) counts[label] = (counts[label] || 0) + 1;
        for (const g of groups) counts[g] = (counts[g] || 0) + 1;
      }
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }
  function monthSummary(entries, year, month, resolveId = (x) => x) {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const list = sessionList(entries).filter((e) => e.date.startsWith(prefix));
    const pbs = personalBests(entries, resolveId);
    let km = 0; let newBests = 0; let bestDay = null; let bestScore = -1;
    const bgCount = {};
    for (const e of list) {
      const t = entryTotals(e);
      km += t.distanceKm;
      if (pbs[e.date]) newBests += pbs[e.date].length;
      const score = intensity(e) * 1000 + t.volumeKg / 10 + t.distanceKm * 10;
      if (score > bestScore) { bestScore = score; bestDay = e; }
      if (e.backgroundId) bgCount[e.backgroundId] = (bgCount[e.backgroundId] || 0) + 1;
    }
    const topBg = Object.entries(bgCount).sort((a, b) => b[1] - a[1])[0];
    return { prefix, sessions: list.length, km, newBests, bestDay, topBgId: topBg ? topBg[0] : null,
      minutes: list.reduce((s, e) => s + entryTotals(e).durationSec / 60, 0), list };
  }
  function summaryLine(sum, settings) {
    const parts = [`${sum.sessions} session${sum.sessions === 1 ? '' : 's'}`];
    if (sum.km > 0) parts.push(F.distance(sum.km, settings.distanceUnit).replace(/(\.\d)0$/, '$1'));
    if (sum.newBests) parts.push(`${sum.newBests} new best${sum.newBests === 1 ? '' : 's'}`);
    return parts.join(' · ');
  }

  // ---------- milestones (earned backgrounds) ----------
  function monthsActive(list) {
    return new Set(list.map((e) => e.date.slice(0, 7))).size;
  }
  function activeSpanDays(list) {
    if (!list.length) return 0;
    return F.daysBetween(list[0].date, list[list.length - 1].date) + 1;
  }
  function fullMonthAtTarget(entries, settings) {
    // every week that starts inside a calendar month, and that month is over, met the target
    const counts = weekCounts(entries, settings);
    const target = settings.weeklyTarget || 1;
    const todayKey = F.dateKey();
    const months = new Set(sessionList(entries).map((e) => e.date.slice(0, 7)));
    for (const m of months) {
      const [y, mo] = m.split('-').map(Number);
      const first = `${m}-01`;
      const lastDay = new Date(y, mo, 0).getDate();
      const last = `${m}-${String(lastDay).padStart(2, '0')}`;
      if (last >= todayKey) continue;
      let wk = F.weekStartKey(first, settings.weekStart);
      if (wk < first) wk = F.addDays(wk, 7);
      let weeks = 0; let ok = true;
      while (F.addDays(wk, 6) <= last) {
        weeks++;
        if ((counts[wk] || 0) < target) ok = false;
        wk = F.addDays(wk, 7);
      }
      if (weeks >= 4 && ok) return true;
    }
    return false;
  }
  function milestones(entries, settings, resolveId = (x) => x) {
    const list = sessionList(entries);
    const counts = weekCounts(entries, settings);
    const km = list.reduce((s, e) => s + entryTotals(e).distanceKm, 0);
    const pbCount = Object.keys(personalBests(entries, resolveId)).length;
    const longest = longestStreak(entries, settings);
    const span = activeSpanDays(list);
    const sevenDayWeek = Object.keys(counts).some((wk) => {
      const days = new Set(list.filter((e) => e.date >= wk && e.date <= F.addDays(wk, 6)).map((e) => e.date));
      return days.size >= 7;
    });
    const M = (id, label, done, bgId, progress) => ({ id, label, done, bgId, progress });
    return [
      M('week7', 'First 7-day week completed', sevenDayWeek, 'first-light', sevenDayWeek ? '1 / 1' : ''),
      M('weeks4', '4 weeks in a row at target', longest >= 4, 'deep-current', `${Math.min(longest, 4)} / 4`),
      M('s25', '25 sessions', list.length >= 25, 'gold-leaf', `${Math.min(list.length, 25)} / 25`),
      M('s50', '50 sessions', list.length >= 50, 'marble-vein', `${Math.min(list.length, 50)} / 50`),
      M('pb1', 'First personal best', pbCount >= 1, 'meteor-shower', `${Math.min(pbCount, 1)} / 1`),
      M('km100', '100 km total', km >= 100, 'lotus-bloom', `${Math.min(Math.round(km), 100)} / 100 km`),
      M('m3', '3 months active', span >= 90, 'golden-spiral', `${Math.min(span, 90)} / 90 days`),
      M('fullmonth', 'A full month at target', fullMonthAtTarget(entries, settings), 'prism', ''),
      M('s100', '100 sessions', list.length >= 100, null, `${Math.min(list.length, 100)} / 100`),
      M('m6', '6 months active', span >= 180, null, `${Math.min(span, 180)} / 180 days`),
      M('s250', '250 sessions', list.length >= 250, null, `${Math.min(list.length, 250)} / 250`),
      M('y1', '1 year active', span >= 365, null, `${Math.min(span, 365)} / 365 days`)
    ];
  }

  DB.stats = {
    isSession, sessionList, entryTotals, heroStat, primaryCategory, filterGroups, weekCounts, streakWeeks, longestStreak,
    weeklyRhythm, sessionsThisWeek, daysSinceLast, personalBests, entryHasPB, exerciseSessions, exerciseSummary,
    intensity, muscleBalance, monthSummary, summaryLine, milestones, monthsActive
  };
})(globalThis.DB = globalThis.DB || {});
