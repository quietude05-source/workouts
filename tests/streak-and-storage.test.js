// Run with: node tests/streak-and-storage.test.js
const assert = require('node:assert/strict');
for (const f of ['config', 'exercises', 'format', 'parser', 'stats', 'backgrounds', 'store']) require(`../js/${f}.js`);
const { store, stats } = DB;
console.warn = () => {}; // failed saves are part of the test

let n = 0;
function t(name, fn) { store.eraseAll(); fn(); n++; console.log('ok -', name); }

// a phone with room for `room` characters
const kept = {};
let room = Infinity;
globalThis.localStorage = {
  getItem: (k) => (k in kept ? kept[k] : null),
  removeItem: (k) => { delete kept[k]; },
  setItem(k, v) {
    const others = Object.keys(kept).filter((x) => x !== k).reduce((s, x) => s + kept[x].length, 0);
    if (others + v.length > room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    kept[k] = v;
  }
};
const log = (...days) => days.forEach((d) => store.saveEntry(d, 'bench 3x10 60kg'));
const streak = (today) => stats.dayStreak(store.data.entries, today);

t('streak counts days saved earlier, across a new year', () => {
  log('2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01');
  assert.deepEqual(streak('2027-01-01'), { current: 4, best: 4, doneToday: true });
});
t('streak is kept until today is over', () => {
  log('2026-12-30', '2026-12-31');
  assert.deepEqual(streak('2027-01-01'), { current: 2, best: 2, doneToday: false });
  assert.equal(streak('2027-01-02').current, 0);
});
t('logging the missed day joins the runs', () => {
  log('2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01');
  assert.deepEqual(streak('2027-01-01'), { current: 2, best: 2, doneToday: true });
  log('2026-12-30');
  assert.deepEqual(streak('2027-01-01'), { current: 5, best: 5, doneToday: true });
});
t('a rest day is not a workout day', () => {
  log('2026-12-30', '2027-01-01');
  store.saveEntry('2026-12-31', 'Rest day');
  assert.equal(streak('2027-01-01').current, 1);
});
t('no workouts, no streak', () => assert.deepEqual(streak('2027-01-01'), { current: 0, best: 0, doneToday: false }));

t('a save that does not fit is reported, kept in memory and saved once there is room', () => {
  const said = [];
  const stop = store.subscribe((what) => said.push(what));
  log('2026-12-30');
  store.updateEntry('2026-12-30', { photo: 'x'.repeat(5000) });
  room = kept['chaze.v1'].length + 100;
  log('2026-12-31');
  assert.equal(store.unsaved, 'full');
  assert.equal(said.at(-1), 'storage-error');
  assert.ok(!kept['chaze.v1'].includes('2026-12-31'));
  store.updateEntry('2026-12-30', { photo: null });
  assert.equal(store.unsaved, '');
  assert.equal(said.at(-1), 'storage-ok');
  assert.ok(kept['chaze.v1'].includes('2026-12-31'));
  room = Infinity; stop();
});
t('a photo that does not fit leaves the card as it was', () => {
  log('2026-12-30');
  room = kept['chaze.v1'].length + 100;
  assert.equal(store.addPhoto('2026-12-30', 'x'.repeat(5000)), false);
  assert.equal(store.getEntry('2026-12-30').photo, null);
  assert.equal(store.unsaved, '');
  assert.equal(store.roomForPhoto(), false);
  room = Infinity;
  assert.equal(store.addPhoto('2026-12-30', 'x'.repeat(5000)), true);
  assert.equal(store.roomForPhoto(), true);
});
console.log(`\n${n} tests passed`);
