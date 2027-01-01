/*
 * On-device storage (localStorage). Everything is kept in one JSON document, which account.js
 * saves online (locked). Every record carries id + created + updated, so two copies can be merged.
 *
 * Logical tables (see README): entries -> items -> sets / cardio details, exercises, backgrounds.
 * They are stored nested inside each entry (items carry their own sets and cardio fields).
 */
(function (DB) {
  const F = DB.format;
  const DEFAULT_SETTINGS = {
    name: '', initials: '', weeklyTarget: 3, weightUnit: 'kg', distanceUnit: 'km', weekStart: 1,
    theme: 'auto', sound: false, haptics: true, holdToSave: true, defaultBackground: '', reduceMotion: false, shareStats: true, feedbackDone: '', menuHintSeen: false
  };

  let data = fresh();
  const listeners = new Set();

  function fresh() {
    return {
      version: 1,
      textCards: true,      // cards show the typed text (older data is tidied once, see normalise)
      settings: { ...DEFAULT_SETTINGS },
      entries: {},          // dateKey -> entry
      deleted: {},          // dateKey -> when it was deleted, so a saved copy does not bring it back
      settingsAt: '',       // when settings last changed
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
    for (const k of ['entries', 'deleted', 'aliases', 'merges', 'renames', 'unlocked']) out[k] = out[k] || {};
    out.customExercises = out.customExercises || [];
    out.favorites = out.favorites || [];
    if (!obj.textCards) dropAutoNotes(out.entries);
    for (const e of Object.values(out.entries)) if (typeof e.logText !== 'string') e.logText = e.rawText || '';
    return out;
  }
  /** Earlier versions copied unrecognised words into the card note. The card now shows the full text. */
  function dropAutoNotes(entries) {
    for (const e of Object.values(entries)) {
      const raw = (e.rawText || '').toLowerCase();
      if (e.note && e.note.split(' · ').every((part) => raw.includes(part.trim().toLowerCase()))) e.note = '';
    }
  }
  let saveTimer = null;
  let unsaved = ''; // why the newest changes are not on this device: '' (they are), 'full' or 'blocked'
  function write() {
    try {
      localStorage.setItem(DB.config.STORAGE_KEY, JSON.stringify(data));
      return '';
    } catch (e) {
      console.warn('Save failed', e);
      return e && (/quota/i.test(e.name) || e.code === 22) ? 'full' : 'blocked';
    }
  }
  /** A failed save keeps the changes in memory, so a later one can still succeed (see views/storage.js). */
  function commit(what) {
    clearTimeout(saveTimer);
    const before = unsaved;
    unsaved = write();
    emit(what || 'change');
    if (unsaved) emit('storage-error');
    else if (before) emit('storage-ok');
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
      // only an entry that starts by saying so is a rest day, so unknown workouts are never hidden as one
      isRest: !items.length && /^\s*(rest|rest day|day off|off day)\b/i.test(rawText),
      durationMin: dur ? Math.round(dur / 60) : null
    };
  }
  function getEntry(key) {
    return data.entries[key] || null;
  }
  /**
   * Save text for a day. rawText is what the card shows; logText is what the Log page keeps.
   * 'append' is new text from the writing box and goes into both.
   * 'replace' is an edit of the card's text and leaves the Log as it was.
   */
  function saveEntry(key, text, mode = 'append') {
    const now = new Date().toISOString();
    const existing = data.entries[key];
    const raw = existing && mode === 'append' ? `${existing.rawText}\n${text}`.trim() : text.trim();
    const fields = buildEntryFields(raw);
    if (!existing) fields.logText = raw;
    else if (mode === 'append') fields.logText = `${existing.logText}\n${text}`.trim();
    const entry = existing
      ? { ...existing, ...fields, updated: now }
      : {
        id: uid('e'), date: key, mood: null, note: '', photo: null,
        backgroundId: null, layout: 'classic', created: now, updated: now, ...fields
      };
    if (!entry.backgroundId) entry.backgroundId = DB.backgrounds.suggest(entry, data.settings.defaultBackground, isUnlocked);
    data.entries[key] = entry;
    commit('entry');
    return entry;
  }
  function updateEntry(key, patch) {
    const e = data.entries[key];
    if (!e) return null;
    Object.assign(e, patch, { updated: new Date().toISOString() });
    commit('entry');
    return e;
  }
  /** Applies a change that carries a photo, or leaves the card as it was when there is no room. Returns whether it fitted. */
  function patchIfRoom(key, patch) {
    const before = data.entries[key];
    data.entries[key] = { ...before, ...patch, updated: new Date().toISOString() };
    if (write()) { data.entries[key] = before; return false; }
    commit('entry');
    return true;
  }
  /** Puts a photo on a card. Returns whether it fitted. */
  const addPhoto = (key, photo) => patchIfRoom(key, { photo });
  /** Makes the person's own photo ({ src, pale }) the card's background. Returns whether it fitted. */
  const setOwnPhoto = (key, ownPhoto) => patchIfRoom(key, { ownPhoto, backgroundId: DB.backgrounds.OWN_ID });
  /** Takes the own photo off a card, which goes back to a suggested background. */
  function removeOwnPhoto(key) {
    return updateEntry(key, { ownPhoto: null, backgroundId: DB.backgrounds.suggest(data.entries[key], data.settings.defaultBackground, isUnlocked) });
  }
  /** Whether about one more photo would still fit. Browsers don't say how much room they give. */
  function roomForPhoto() {
    const KEY = 'room-check'; // not "chaze.…", which the Android app copies to the phone
    try {
      localStorage.setItem(KEY, 'x'.repeat(200000));
      return true;
    } catch (e) { return false; } finally {
      try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ }
    }
  }
  function reparseAll() {
    for (const e of Object.values(data.entries)) Object.assign(e, buildEntryFields(e.rawText));
    commit('entry');
  }
  function deleteEntry(key) {
    delete data.entries[key];
    data.deleted[key] = new Date().toISOString();
    commit('entry');
  }
  function entriesSorted(dir = 'desc') {
    const list = Object.values(data.entries).sort((a, b) => (a.date < b.date ? -1 : 1));
    return dir === 'desc' ? list.reverse() : list;
  }

  // ---------- settings ----------
  function updateSettings(patch) {
    Object.assign(data.settings, patch);
    data.settingsAt = new Date().toISOString();
    commit('settings');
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

  // ---------- bringing in a saved copy ----------
  /** The newer version of each day wins, and deleted days stay deleted. */
  function merge(saved, preferSaved) {
    const before = JSON.stringify(data);
    const other = normalise(saved);
    for (const [k, at] of Object.entries(other.deleted)) if (!data.deleted[k] || data.deleted[k] < at) data.deleted[k] = at;
    for (const [k, e] of Object.entries(other.entries)) if (!data.entries[k] || data.entries[k].updated < e.updated) data.entries[k] = e;
    for (const [k, e] of Object.entries(data.entries)) if (data.deleted[k] && data.deleted[k] >= e.updated) delete data.entries[k];
    const feedbackDone = data.settings.feedbackDone || other.settings.feedbackDone; // once given, never asked again
    if (preferSaved || other.settingsAt > data.settingsAt) {
      data.settings = other.settings;
      data.settingsAt = other.settingsAt;
    }
    data.settings.feedbackDone = feedbackDone;
    const seen = new Set(data.customExercises.map((x) => x.id));
    for (const x of other.customExercises) if (!seen.has(x.id)) data.customExercises.push(x);
    Object.assign(data.aliases, other.aliases);
    Object.assign(data.merges, other.merges);
    Object.assign(data.renames, other.renames);
    Object.assign(data.unlocked, other.unlocked);
    data.favorites = Array.from(new Set(data.favorites.concat(other.favorites)));
    if (JSON.stringify(data) !== before) commit('import');
  }
  function eraseAll() {
    data = fresh();
    commit('erase');
  }

  DB.store = {
    load, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get settings() { return data.settings; },
    get data() { return data; },
    get unsaved() { return unsaved; }, retrySave() { commit('retry'); return !unsaved; },
    getEntry, saveEntry, updateEntry, addPhoto, setOwnPhoto, removeOwnPhoto, roomForPhoto, deleteEntry, entriesSorted, reparseAll,
    updateSettings, toggleFavorite, isUnlocked, refreshUnlocks,
    allExercises, exerciseById, resolveId,
    merge, eraseAll, uid
  };
})(globalThis.DB = globalThis.DB || {});
