/*
 * On-device storage (localStorage). Everything is kept in one JSON document so it can be
 * exported / imported as a whole. Every record carries id + created + updated so cloud sync
 * and friend features can be added later without changing the shape.
 *
 * Logical tables (see README): entries -> items -> sets / cardio details, exercises, backgrounds.
 * They are stored nested inside each entry (items carry their own sets and cardio fields).
 */
(function (DB) {
  const F = DB.format;
  const DEFAULT_SETTINGS = {
    name: '', initials: '', weeklyTarget: 3, weightUnit: 'kg', distanceUnit: 'km', weekStart: 1,
    theme: 'auto', sound: false, haptics: true, holdToSave: true, defaultBackground: '', reduceMotion: false
  };

  let data = fresh();
  const listeners = new Set();

  function fresh() {
    return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS },
      entries: {},          // dateKey -> entry
      customExercises: [],  // exercises added by the user
      aliases: {},          // personal alias phrase -> exercise id (learned from corrections)
      merges: {},           // exercise id -> exercise id it was merged into
      renames: {},          // exercise id -> display name
      favorites: [],        // favourite background ids
      unlocked: {}          // background id -> ISO date unlocked
    };
  }

  function uid(prefix) {
    return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  function load() {
    try {
      const raw = localStorage.getItem(DB.config.STORAGE_KEY);
      if (raw) data = normalise(JSON.parse(raw));
    } catch (e) {
      console.warn('Could not read saved data', e);
    }
  }
  function normalise(obj) {
    const base = fresh();
    const out = { ...base, ...obj, settings: { ...base.settings, ...(obj.settings || {}) } };
    for (const k of ['entries', 'aliases', 'merges', 'renames', 'unlocked']) out[k] = out[k] || {};
    out.customExercises = out.customExercises || [];
    out.favorites = out.favorites || [];
    return out;
  }
  let saveTimer = null;
  function persist() {
    try {
      localStorage.setItem(DB.config.STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Save failed (storage full?)', e);
      emit('storage-error');
    }
  }
  function commit(what) {
    clearTimeout(saveTimer);
    persist();
    emit(what || 'change');
  }
  function emit(what) {
    for (const fn of listeners) fn(what);
  }

  // ---------- exercises ----------
  function allExercises() {
    return DB.exercises.builtIn.concat(data.customExercises);
  }
  function resolveId(id) {
    let guard = 0;
    while (data.merges[id] && guard++ < 10) id = data.merges[id];
    return id;
  }
  function exerciseById(id) {
    id = resolveId(id);
    const ex = allExercises().find((e) => e.id === id);
    if (!ex) return null;
    return data.renames[id] ? { ...ex, name: data.renames[id] } : ex;
  }
  function visibleExercises() {
    return allExercises().filter((e) => !data.merges[e.id] && e.category !== 'rest')
      .map((e) => (data.renames[e.id] ? { ...e, name: data.renames[e.id] } : e));
  }
  function addExercise(name, category) {
    const id = DB.exercises.slug(name) || uid('x');
    let ex = allExercises().find((e) => e.id === id);
    if (ex) return ex;
    ex = { id, name, category, muscles: [], aliases: [], builtIn: false, created: new Date().toISOString() };
    data.customExercises.push(ex);
    commit('exercises');
    return ex;
  }
  function parseContext() {
    return { weightUnit: data.settings.weightUnit, exercises: allExercises(), aliases: data.aliases };
  }

  // ---------- entries ----------
  function parseText(text) {
    return DB.parser.parse(text, parseContext());
  }
  function buildEntryFields(rawText) {
    const parsed = parseText(rawText);
    const items = parsed.items.map((it) => ({ ...it, exerciseId: resolveId(it.exerciseId) }));
    const dur = items.reduce((s, it) => s + (it.durationSec || 0), 0);
    return {
      rawText,
      items,
      label: parsed.label,
      isRest: parsed.isRest && !items.length,
      parsedMood: parsed.mood,
      notes: parsed.notes,
      durationMin: dur ? Math.round(dur / 60) : null
    };
  }
  function getEntry(key) {
    return data.entries[key] || null;
  }
  /** Save text for a day. mode 'append' adds to the day's existing text, 'replace' overwrites it. */
  function saveEntry(key, text, mode = 'append') {
    const now = new Date().toISOString();
    const existing = data.entries[key];
    const raw = existing && mode === 'append' ? `${existing.rawText}\n${text}`.trim() : text.trim();
    const fields = buildEntryFields(raw);
    const entry = existing
      ? { ...existing, ...fields, updated: now }
      : {
        id: uid('e'), date: key, mood: null, note: '', photo: null,
        backgroundId: null, layout: 'classic', created: now, updated: now, ...fields
      };
    if (!entry.mood && fields.parsedMood) entry.mood = fields.parsedMood;
    entry.note = entry.note || noteFrom(fields);
    if (!entry.backgroundId) entry.backgroundId = DB.backgrounds.suggest(entry, data.settings.defaultBackground, isUnlocked);
    data.entries[key] = entry;
    commit('entry');
    return entry;
  }
  function noteFrom(fields) {
    return fields.notes && fields.notes.length ? fields.notes.join(' · ').slice(0, 140) : '';
  }
  function updateEntry(key, patch) {
    const e = data.entries[key];
    if (!e) return null;
    Object.assign(e, patch, { updated: new Date().toISOString() });
    commit('entry');
    return e;
  }
  function reparseAll() {
    for (const e of Object.values(data.entries)) Object.assign(e, buildEntryFields(e.rawText));
    commit('entry');
  }
  function deleteEntry(key) {
    delete data.entries[key];
    commit('entry');
  }
  function entriesSorted(dir = 'desc') {
    const list = Object.values(data.entries).sort((a, b) => (a.date < b.date ? -1 : 1));
    return dir === 'desc' ? list.reverse() : list;
  }

  // ---------- settings & learning ----------
  function updateSettings(patch) {
    Object.assign(data.settings, patch);
    commit('settings');
  }
  function learnAlias(phrase, exerciseId) {
    phrase = (phrase || '').toLowerCase().trim();
    if (!phrase) return;
    data.aliases[phrase] = exerciseId;
    commit('alias');
  }
  function mergeExercise(fromId, intoId) {
    if (fromId === intoId) return;
    data.merges[fromId] = intoId;
    const from = allExercises().find((e) => e.id === fromId);
    if (from) {
      data.aliases[from.name.toLowerCase()] = intoId;
      for (const a of from.aliases || []) data.aliases[a] = intoId;
    }
    for (const e of Object.values(data.entries)) {
      for (const it of e.items) it.exerciseId = resolveId(it.exerciseId);
    }
    commit('exercises');
  }
  function renameExercise(id, name) {
    data.renames[id] = name;
    commit('exercises');
  }
  function toggleFavorite(bgId) {
    const i = data.favorites.indexOf(bgId);
    if (i >= 0) data.favorites.splice(i, 1);
    else data.favorites.push(bgId);
    commit('favorites');
  }
  function isUnlocked(bgId) {
    const bg = DB.backgrounds.byId(bgId);
    return !!bg && (!bg.locked || !!data.unlocked[bgId]);
  }
  /** Checks milestones and unlocks any newly earned backgrounds. Returns the list of newly unlocked. */
  function refreshUnlocks() {
    const fresh = [];
    const status = DB.stats.milestones(data.entries, data.settings, resolveId);
    for (const m of status) {
      if (m.done && m.bgId && !data.unlocked[m.bgId]) {
        data.unlocked[m.bgId] = new Date().toISOString();
        fresh.push(DB.backgrounds.byId(m.bgId));
      }
    }
    if (fresh.length) commit('unlock');
    return fresh;
  }

  // ---------- import / export ----------
  function exportJSON() {
    return JSON.stringify({ app: DB.config.APP_NAME, exportedAt: new Date().toISOString(), ...data }, null, 2);
  }
  function importJSON(text, mode = 'merge') {
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || !obj.entries) throw new Error('This file is not a backup.');
    const incoming = normalise(obj);
    if (mode === 'replace') {
      data = incoming;
    } else {
      for (const [k, e] of Object.entries(incoming.entries)) {
        if (!data.entries[k] || data.entries[k].updated < e.updated) data.entries[k] = e;
      }
      const seen = new Set(data.customExercises.map((x) => x.id));
      for (const x of incoming.customExercises) if (!seen.has(x.id)) data.customExercises.push(x);
      Object.assign(data.aliases, incoming.aliases);
      Object.assign(data.merges, incoming.merges);
      Object.assign(data.renames, incoming.renames);
      Object.assign(data.unlocked, incoming.unlocked);
      data.favorites = Array.from(new Set(data.favorites.concat(incoming.favorites)));
    }
    commit('import');
  }
  function csvCell(v) {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  /** One row per set (strength) or per cardio item, ready for Google Sheets. */
  function exportCSV() {
    const rows = [['date', 'exercise', 'category', 'set', 'reps', 'weight', 'weight_unit', 'distance_km', 'duration_sec', 'pace_sec_per_km', 'mood', 'note']];
    for (const e of entriesSorted('asc')) {
      for (const it of e.items) {
        const ex = exerciseById(it.exerciseId);
        const name = ex ? ex.name : it.name;
        if (it.sets && it.sets.length) {
          it.sets.forEach((s, i) => rows.push([e.date, name, it.category, i + 1, s.reps, s.weight, s.unit, '', '', '', e.mood, e.note]));
        } else {
          rows.push([e.date, name, it.category, '', '', '', '', it.distanceKm != null ? F.round(it.distanceKm, 3) : '', it.durationSec, it.paceSecPerKm, e.mood, e.note]);
        }
      }
      if (e.isRest) rows.push([e.date, 'Rest day', 'rest', '', '', '', '', '', '', '', e.mood, e.note]);
    }
    return rows.map((r) => r.map(csvCell).join(',')).join('\n');
  }
  function eraseAll() {
    data = fresh();
    commit('erase');
  }

  DB.store = {
    load, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get settings() { return data.settings; },
    get data() { return data; },
    getEntry, saveEntry, updateEntry, deleteEntry, entriesSorted, reparseAll, parseText,
    updateSettings, learnAlias, mergeExercise, renameExercise, toggleFavorite, isUnlocked, refreshUnlocks,
    allExercises, visibleExercises, exerciseById, resolveId, addExercise,
    exportJSON, exportCSV, importJSON, eraseAll, uid
  };
})(globalThis.DB = globalThis.DB || {});
