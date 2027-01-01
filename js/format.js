/* Number, unit and date formatting shared by the parser preview, cards and stats. */
(function (DB) {
  const KG_PER_LB = 0.45359237;
  const KM_PER_MI = 1.609344;

  function round(n, digits = 1) {
    const f = Math.pow(10, digits);
    return Math.round(n * f) / f;
  }
  function trimNum(n, digits = 1) {
    return String(round(n, digits)).replace(/\.0+$/, '');
  }

  function toKg(weight, unit) {
    if (weight == null) return null;
    return unit === 'lb' ? weight * KG_PER_LB : weight;
  }
  function weightIn(weight, fromUnit, toUnit) {
    if (weight == null) return null;
    if (fromUnit === toUnit) return weight;
    return toUnit === 'lb' ? weight / KG_PER_LB : weight * KG_PER_LB;
  }

  /** 1860 -> "31:00", 3900 -> "1:05:00" */
  function clock(sec) {
    if (sec == null || !isFinite(sec)) return '';
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const ss = String(s).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }
  /** 2700 -> "45 min", 3900 -> "1 h 05" */
  function duration(sec) {
    if (sec == null) return '';
    const totalMin = Math.round(sec / 60);
    if (totalMin < 60) return `${totalMin} min`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  }

  function distance(km, unit = 'km') {
    if (km == null) return '';
    const v = unit === 'mi' ? km / KM_PER_MI : km;
    return `${trimNum(v, 2)} ${unit}`;
  }
  function pace(secPerKm, unit = 'km') {
    if (!secPerKm) return '';
    const v = unit === 'mi' ? secPerKm * KM_PER_MI : secPerKm;
    return `${clock(v)} /${unit}`;
  }
  function weight(kg, unit = 'kg') {
    if (kg == null) return '';
    return `${trimNum(weightIn(kg, 'kg', unit), 1)} ${unit}`;
  }

  /** Short description of a set list: "3 × 10 @ 60 kg", "5, 5, 5 @ 80 kg", "60×10 · 70×8". */
  function sets(setList, unit = 'kg') {
    if (!setList || !setList.length) return '';
    const w = (s) => (s.weight == null ? null : trimNum(weightIn(s.weight, s.unit || 'kg', unit), 1));
    const reps = setList.map((s) => (s.reps == null ? null : s.reps));
    const weights = setList.map(w);
    const sameReps = reps.every((r) => r === reps[0]);
    const sameWeight = weights.every((x) => x === weights[0]);
    const n = setList.length;
    if (sameWeight) {
      let repPart;
      if (reps[0] == null && sameReps) repPart = `${n} set${n > 1 ? 's' : ''}`;
      else if (sameReps) repPart = n > 1 ? `${n} × ${reps[0]}` : `${reps[0]} reps`;
      else repPart = reps.map((r) => (r == null ? '?' : r)).join(', ');
      return weights[0] != null ? `${repPart} @ ${weights[0]} ${unit}` : repPart;
    }
    return setList.map((s, i) => `${weights[i] ?? 'BW'}×${reps[i] ?? '?'}`).join(' · ');
  }

  /** One-line summary of a parsed item, honouring the user's units. */
  function itemSummary(item, settings = {}) {
    const wu = settings.weightUnit || 'kg';
    const du = settings.distanceUnit || 'km';
    const parts = [];
    if (item.sets && item.sets.length) parts.push(sets(item.sets, wu));
    if (item.distanceKm != null) parts.push(distance(item.distanceKm, du));
    if (item.durationSec != null) {
      parts.push(item.distanceKm != null ? clock(item.durationSec) : duration(item.durationSec));
    }
    if (item.paceSecPerKm) parts.push(pace(item.paceSecPerKm, du));
    if (item.toFailure && !(item.sets || []).some((s) => s.reps != null)) parts.push('to failure');
    return parts.join(' · ');
  }

  // ---- the typed text, as bullet points ----
  /** True when a comma belongs to a list of numbers ("5,5,5", "5, 5, 5 at 80", "1,000"). */
  function isNumberComma(line, i) {
    const before = line.slice(0, i);
    const after = line.slice(i + 1);
    if (/\d$/.test(before) && /^\d/.test(after)) return true;
    if (/(\bat|@)\s*\d+(\.\d+)?\s*$/i.test(before)) return false; // "at 80" ends a list
    return /(^|[\s,/:])\d+(\.\d+)?\s*$/.test(before) && /^\s*\d+(\.\d+)?(?=\s*(,|$|@|at\b|reps?\b))/i.test(after);
  }
  /** One bullet per typed line or comma. The words themselves are never changed. */
  function bullets(text) {
    const out = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      let depth = 0; let cur = '';
      const push = () => {
        const t = cur.trim().replace(/^[-•*·]\s+/, '').replace(/[,;]+$/, '').trim();
        if (t) out.push(t);
        cur = '';
      };
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0 && !isNumberComma(line, i)) push();
        else cur += ch;
      }
      push();
    }
    return out;
  }

  // ---- dates (all local, stored as YYYY-MM-DD) ----
  function dateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function parseKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function daysBetween(a, b) {
    return Math.round((parseKey(b) - parseKey(a)) / 86400000);
  }
  /** Start of the week containing `key`; weekStart 1 = Monday, 0 = Sunday. */
  function weekStartKey(key, weekStart = 1) {
    const d = parseKey(key);
    const diff = (d.getDay() - weekStart + 7) % 7;
    d.setDate(d.getDate() - diff);
    return dateKey(d);
  }
  /** "Wed 30 Dec" */
  function shortDate(key) {
    const d = parseKey(key);
    return `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  }
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  DB.format = {
    KG_PER_LB, KM_PER_MI, round, trimNum, toKg, weightIn, clock, duration, distance, pace, weight,
    sets, itemSummary, bullets, dateKey, parseKey, addDays, daysBetween, weekStartKey, shortDate, WEEKDAYS, MONTHS
  };
})(globalThis.DB = globalThis.DB || {});
