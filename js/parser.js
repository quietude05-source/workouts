/*
 * Smart text entry: turns plain language into structured workout items.
 * Rules only, instant and offline. The original text is always kept by the caller,
 * so entries can be re-parsed when the rules improve.
 *
 *   parse("bench 3x10 60kg, ran 5.2 km in 31 min", ctx) ->
 *     { items: [...], notes: [...], mood, label, isRest }
 *
 * ctx: { weightUnit: 'kg'|'lb', exercises: [...library], aliases: { phrase: exerciseId } }
 */
(function (DB) {
  const NUM = '(\\d+(?:\\.\\d+)?)';
  const MOODS = ['Drained', 'Okay', 'Good', 'Strong', 'On fire'];
  const MOOD_WORDS = [
    ['On fire', /\b(on fire|crushed it|killed it|smashed it|beast mode|unstoppable|best ever|new pb|new pr)\b/],
    ['Strong', /\b(strong|powerful|solid|pumped)\b/],
    ['Good', /\b(good|great|amazing|awesome|nice|happy|fun|lovely|enjoyed|fresh)\b/],
    ['Okay', /\b(okay|ok|fine|meh|alright|average|so so)\b/],
    ['Drained', /\b(tired|exhausted|drained|dead|wrecked|sluggish|sore|rough|struggled|knackered|slow)\b/]
  ];
  const FILLER = new Set(('in for at of with around about approx roughly did done today tonight this morning ' +
    'evening afternoon mostly then sets set reps rep a an the went some my me i just also plus quick easy ' +
    'session workout x on to and felt feel feeling was were it total').split(' '));
  const SESSION_LABEL = /\b((?:leg|legs|chest|back|arm|arms|shoulder|shoulders|push|pull|upper|lower|upper body|lower body|full body|core|abs|glute|glutes|cardio|gym)\s+day|upper body|lower body|full body)\b/;
  const LABEL_MUSCLES = {
    leg: 'legs', legs: 'legs', chest: 'chest', back: 'back', arm: 'arms', arms: 'arms',
    shoulder: 'shoulders', shoulders: 'shoulders', core: 'core', abs: 'core', glute: 'glutes', glutes: 'glutes'
  };

  // ---------- exercise matching ----------
  let cachedIndex = null;
  let cachedFor = null;

  function buildIndex(exercises, aliases) {
    const phrases = [];
    for (const ex of exercises) {
      const all = new Set([ex.name.toLowerCase(), ...(ex.aliases || [])]);
      for (const p of all) phrases.push({ phrase: p, ex });
    }
    for (const [phrase, id] of Object.entries(aliases || {})) {
      const ex = exercises.find((e) => e.id === id);
      if (ex) phrases.push({ phrase: phrase.toLowerCase(), ex, personal: true });
    }
    // Personal aliases win, then longest phrase first so "incline db press" beats "db press".
    phrases.sort((a, b) => (b.personal ? 1 : 0) - (a.personal ? 1 : 0) || b.phrase.length - a.phrase.length);
    return phrases;
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function levenshtein(a, b) {
    if (Math.abs(a.length - b.length) > 1) return 2;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return dp[a.length][b.length];
  }

  /** Returns { ex, rest } where rest is the text with the matched phrase removed. */
  function matchExercise(text, index) {
    for (const { phrase, ex } of index) {
      const re = new RegExp(`(^|[^a-z])${escapeRe(phrase)}(e?s)?(?=$|[^a-z])`);
      const m = re.exec(text);
      if (m) {
        const start = m.index + m[1].length;
        const rest = text.slice(0, start) + ' ' + text.slice(m.index + m[0].length);
        return { ex, rest };
      }
    }
    // Typo tolerance: one edit away from a single-word phrase of 5+ letters.
    const tokens = text.split(/[^a-z-]+/).filter((t) => t.length >= 5);
    for (const token of tokens) {
      for (const { phrase, ex } of index) {
        if (phrase.length >= 5 && !phrase.includes(' ') && levenshtein(token, phrase) <= 1) {
          return { ex, rest: text.replace(token, ' ') };
        }
      }
    }
    return null;
  }

  // ---------- measurement extraction ----------
  /** Runs a global regex, calls fn for each match and blanks the matched text out of the string. */
  function take(state, re, fn) {
    state.text = state.text.replace(re, (...args) => {
      fn(...args);
      return ' ';
    });
  }

  function extractMeasures(text, weightUnit) {
    const st = { text: ` ${text} ` };
    const m = { durationSec: null, distance: null, distanceUnit: null, setGroups: [], weights: [],
      repLists: [], toFailure: false, givenPace: null };
    const addDur = (sec) => { m.durationSec = (m.durationSec || 0) + sec; };
    const normUnit = (u) => (/^(lb|lbs|pound|pounds)$/.test(u) ? 'lb' : 'kg');

    // pace like 5:30/km
    take(st, /(\d{1,2}):(\d{2})\s*(?:\/|per)\s*(km|mi)\b/g, (_, mm, ss, u) => {
      m.givenPace = { sec: +mm * 60 + +ss, unit: u };
    });
    // clock times: 1:05:30 or 31:00
    take(st, /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g, (_, a, b, c) => {
      addDur(c != null ? +a * 3600 + +b * 60 + +c : +a * 60 + +b);
    });
    // 1h30, 1 hr 15 min
    take(st, /\b(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(\d{1,2})\s*(?:m|min|mins|minutes)?\b/g, (_, h, mm) => addDur(+h * 3600 + +mm * 60));
    take(st, /\bhour and a half\b|\b1\.5\s*(?:h|hr|hrs|hours)\b/g, () => addDur(5400));
    take(st, /\bhalf an? hour\b/g, () => addDur(1800));
    take(st, /\ban hour\b/g, () => addDur(3600));
    take(st, new RegExp(`\\b${NUM}\\s*(?:h|hr|hrs|hour|hours)\\b`, 'g'), (_, h) => addDur(+h * 3600));
    take(st, new RegExp(`\\b${NUM}\\s*(?:min|mins|minute|minutes|mn)\\b`, 'g'), (_, mm) => addDur(+mm * 60));
    take(st, /\b(\d+)\s*(?:sec|secs|seconds)\b/g, (_, s) => addDur(+s));

    // weights with explicit units (before sets so "3x10x60kg" works)
    take(st, new RegExp(`${NUM}\\s*(kgs?|kilos?|lbs?|pounds?)\\b`, 'g'), (_, w, u) => {
      m.weights.push({ weight: +w, unit: normUnit(u) });
    });
    // sets x reps (x weight)
    take(st, new RegExp(`\\b(\\d+)\\s*[x×*]\\s*(\\d+)(?:\\s*[x×*@]\\s*${NUM})?`, 'g'), (_, s, r, w) => {
      m.setGroups.push({ sets: +s, reps: +r, weight: w != null ? +w : null });
    });
    // distances
    take(st, new RegExp(`${NUM}\\s*(km|kms|kilometers?|kilometres?|k|mi|miles?|m|meters?|metres?)\\b`, 'g'), (_, d, u) => {
      const unit = /^(mi|mile|miles)$/.test(u) ? 'mi' : /^(m|meter|meters|metre|metres)$/.test(u) ? 'm' : 'km';
      m.distance = +d;
      m.distanceUnit = unit;
    });
    // "3 sets of 10", "3 sets till failure", "4 sets"
    take(st, /\b(\d+)\s*sets?\b(?:\s*(?:of|x)?\s*(\d+)(?:\s*reps?)?)?/g, (_, s, r) => {
      m.setGroups.push({ sets: +s, reps: r != null ? +r : null, weight: null });
    });
    take(st, /\b(?:till|til|until|to)\s+failure\b|\bamrap\b/g, () => { m.toFailure = true; });
    // rep lists: 5,5,5 or 10/8/6
    take(st, /\b(\d+(?:\s*[,/]\s*\d+)+)\b/g, (_, list) => {
      m.repLists.push(list.split(/[,/]/).map((x) => +x.trim()));
    });
    // "12 reps"
    take(st, /\b(\d+)\s*reps?\b/g, (_, r) => m.setGroups.push({ sets: 1, reps: +r, weight: null }));
    // "at 80", "@ 80"
    take(st, new RegExp(`(?:@|\\bat\\b)\\s*${NUM}\\b`, 'g'), (_, w) => m.weights.push({ weight: +w, unit: weightUnit }));
    // leftover bare numbers are kept for context-dependent use (e.g. "bench 3x10 60")
    m.bareNumbers = [];
    take(st, new RegExp(`(?:^|\\s)${NUM}(?=\\s|$)`, 'g'), (_, n) => m.bareNumbers.push(+n));
    m.rest = st.text.replace(/[~@]/g, ' ').replace(/\s+/g, ' ').trim();
    return m;
  }

  function buildSets(m, weightUnit, isStrength) {
    const sets = [];
    const weights = m.weights.slice();
    if (isStrength && !weights.length && m.bareNumbers.length && (m.setGroups.length || m.repLists.length)) {
      weights.push({ weight: m.bareNumbers.shift(), unit: weightUnit });
    }
    let wi = 0;
    const nextWeight = (groupWeight) => {
      if (groupWeight != null) return { weight: groupWeight, unit: weights[0] ? weights[0].unit : weightUnit };
      const w = weights[Math.min(wi, weights.length - 1)];
      wi++;
      return w || { weight: null, unit: weightUnit };
    };
    for (const g of m.setGroups) {
      const w = nextWeight(g.weight);
      for (let i = 0; i < g.sets; i++) sets.push({ reps: g.reps, weight: w.weight, unit: w.unit });
    }
    for (const list of m.repLists) {
      const w = nextWeight(null);
      for (const r of list) sets.push({ reps: r, weight: w.weight, unit: w.unit });
    }
    // A lone weight with no set info ("deadlift 140kg") counts as one set.
    if (!sets.length && weights.length && isStrength) {
      for (const w of weights) sets.push({ reps: null, weight: w.weight, unit: w.unit });
    }
    return sets;
  }

  function toKm(distance, unit) {
    if (distance == null) return null;
    if (unit === 'mi') return distance * DB.format.KM_PER_MI;
    if (unit === 'm') return distance / 1000;
    return distance;
  }

  function detectMood(text) {
    for (const [mood, re] of MOOD_WORDS) if (re.test(text)) return mood;
    return null;
  }

  function cleanNote(text) {
    const words = text.toLowerCase().replace(/[^a-z' -]/g, ' ').split(/\s+/).filter(Boolean);
    const meaningful = words.filter((w) => !FILLER.has(w));
    return meaningful.length ? text.replace(/\s+/g, ' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '') : '';
  }

  function itemType(category) {
    return DB.exercises.isDistanceCategory(category) ? 'cardio' : category;
  }

  let idCounter = 0;
  function tempId() {
    idCounter = (idCounter + 1) % 1e6;
    return `i${Date.now().toString(36)}${idCounter.toString(36)}`;
  }

  function makeItem(ex, raw) {
    return {
      id: tempId(), exerciseId: ex.id, name: ex.name, category: ex.category, type: itemType(ex.category),
      muscles: ex.muscles || [], sets: [], distance: null, distanceUnit: null, distanceKm: null,
      durationSec: null, paceSecPerKm: null, toFailure: false, raw
    };
  }

  function applyMeasures(item, m, weightUnit) {
    const isStrength = item.category === 'strength';
    const newSets = buildSets(m, weightUnit, isStrength);
    if (newSets.length) item.sets = item.sets.concat(newSets);
    if (m.toFailure) item.toFailure = true;
    if (m.distance != null) {
      item.distance = m.distance;
      item.distanceUnit = m.distanceUnit;
      item.distanceKm = toKm(m.distance, m.distanceUnit);
    } else if (!isStrength && m.bareNumbers.length && DB.exercises.isDistanceCategory(item.category)) {
      // "ran 5 in 28 min" -> 5 km
      item.distance = m.bareNumbers.shift();
      item.distanceUnit = 'km';
      item.distanceKm = item.distance;
    }
    if (m.durationSec != null) item.durationSec = (item.durationSec || 0) + m.durationSec;
    if (item.distanceKm && item.durationSec) item.paceSecPerKm = Math.round(item.durationSec / item.distanceKm);
    else if (m.givenPace && item.distanceKm) {
      const p = m.givenPace.unit === 'mi' ? m.givenPace.sec / DB.format.KM_PER_MI : m.givenPace.sec;
      item.paceSecPerKm = Math.round(p);
      item.durationSec = Math.round(p * item.distanceKm);
    }
  }

  function hasMeasures(m) {
    return m.durationSec != null || m.distance != null || m.setGroups.length || m.repLists.length ||
      m.weights.length || m.toFailure;
  }

  // ---------- splitting ----------
  function splitSegments(line) {
    const protectedLine = line
      .replace(/(\d)\s*,\s*(?=\d)/g, '$1\u00a7')
      .replace(/(\d)\s+and\s+(?=a half\b)/g, '$1 and ');
    return protectedLine
      .split(/[,;+]|\s+and\s+(?!a half)|\s+then\s+|\s+&\s+/)
      .map((s) => s.replace(/\u00a7/g, ',').trim())
      .filter(Boolean);
  }

  function parse(text, ctx = {}) {
    const weightUnit = ctx.weightUnit || 'kg';
    const exercises = ctx.exercises || DB.exercises.builtIn;
    const key = JSON.stringify([exercises.length, ctx.aliases || {}]);
    if (cachedFor !== key || !cachedIndex) {
      cachedIndex = buildIndex(exercises, ctx.aliases);
      cachedFor = key;
    }
    const index = cachedIndex;
    const result = { items: [], notes: [], mood: null, label: null, isRest: false };
    const lines = String(text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);

    for (let line of lines) {
      // "chest day: bench 3x10" -> label + content
      const labelMatch = /^([^:\d]{2,32}):\s*(.*)$/.exec(line);
      if (labelMatch) {
        result.label = result.label || tidyLabel(labelMatch[1]);
        line = labelMatch[2];
        if (!line) continue;
      }
      let prev = null;
      for (const raw of splitSegments(line)) {
        const lower = raw.toLowerCase();
        const mood = detectMood(lower);
        if (mood && !result.mood) result.mood = mood;

        const labelHit = SESSION_LABEL.exec(lower);
        let working = lower;
        if (labelHit) {
          result.label = result.label || tidyLabel(labelHit[0]);
          working = working.replace(labelHit[0], ' ');
        }

        const m = extractMeasures(working, weightUnit);
        const match = matchExercise(m.rest, index);

        if (match && match.ex.category === 'rest') {
          result.isRest = true;
          prev = null;
          continue;
        }
        if (match) {
          const item = makeItem(match.ex, raw);
          applyMeasures(item, m, weightUnit);
          const note = cleanNote(stripMoodWords(match.rest));
          if (note) item.note = note;
          result.items.push(item);
          prev = item;
          continue;
        }
        if (hasMeasures(m)) {
          if (prev && canMerge(prev, m)) {
            applyMeasures(prev, m, weightUnit);
            prev.raw += `, ${raw}`;
            continue;
          }
          if (!prev && result.items.length && canMerge(result.items[result.items.length - 1], m)) {
            prev = result.items[result.items.length - 1];
            applyMeasures(prev, m, weightUnit);
            prev.raw += `, ${raw}`;
            continue;
          }
          if (m.distance != null) {
            // "5k in 28 min" with no activity named reads as a run
            const run = exercises.find((e) => e.id === 'run');
            const item = makeItem(run, raw);
            applyMeasures(item, m, weightUnit);
            result.items.push(item);
            prev = item;
            continue;
          }
        }
        const note = cleanNote(raw);
        if (note && !(labelHit && cleanNote(working) === '')) result.notes.push(note);
      }
    }
    if (!result.items.length && result.notes.length === 0 && /\brest\b/i.test(text || '')) result.isRest = true;
    return result;
  }

  function stripMoodWords(text) {
    return text; // mood words are kept in the note so nothing the user typed is lost
  }

  function canMerge(item, m) {
    const isStrength = item.category === 'strength';
    if (isStrength) return m.setGroups.length || m.repLists.length || m.weights.length || m.durationSec != null;
    if (m.setGroups.length || m.repLists.length) return false;
    if (m.distance != null && item.distanceKm != null) return false;
    if (m.durationSec != null && item.durationSec != null && m.distance == null) return false;
    return true;
  }

  function tidyLabel(s) {
    s = s.trim().replace(/\s+/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Muscle groups hinted by the session label ("leg day" -> legs). */
  function labelMuscles(label) {
    if (!label) return [];
    const word = label.toLowerCase().split(' ')[0];
    return LABEL_MUSCLES[word] ? [LABEL_MUSCLES[word]] : [];
  }

  DB.parser = { parse, matchExercise, buildIndex, extractMeasures, splitSegments, labelMuscles, MOODS, levenshtein };
})(globalThis.DB = globalThis.DB || {});
