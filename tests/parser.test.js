// Run with: node tests/parser.test.js
const assert = require('node:assert/strict');
require('../js/config.js');
require('../js/exercises.js');
require('../js/format.js');
require('../js/parser.js');
const { parse } = DB.parser;

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }

t('bench 3x10 60kg', () => {
  const r = parse('bench 3x10 60kg');
  assert.equal(r.items.length, 1);
  const i = r.items[0];
  assert.equal(i.name, 'Bench Press');
  assert.equal(i.sets.length, 3);
  assert.deepEqual([i.sets[0].reps, i.sets[0].weight, i.sets[0].unit], [10, 60, 'kg']);
});
t('squats 5,5,5 at 80', () => {
  const i = parse('squats 5,5,5 at 80').items[0];
  assert.equal(i.name, 'Squat');
  assert.deepEqual(i.sets.map((s) => s.reps), [5, 5, 5]);
  assert.equal(i.sets[0].weight, 80);
});
t('pullups 3 sets till failure', () => {
  const i = parse('pullups 3 sets till failure').items[0];
  assert.equal(i.name, 'Pull-up');
  assert.equal(i.sets.length, 3);
  assert.equal(i.sets[0].reps, null);
  assert.equal(i.toFailure, true);
});
t('ran 5.2 km in 31 min', () => {
  const i = parse('ran 5.2 km in 31 min').items[0];
  assert.equal(i.name, 'Run');
  assert.equal(i.distanceKm, 5.2);
  assert.equal(i.durationSec, 1860);
  assert.equal(i.paceSecPerKm, 358); // 5:58 /km
});
t('45 min cycling, around 15k', () => {
  const r = parse('45 min cycling, around 15k');
  assert.equal(r.items.length, 1);
  const i = r.items[0];
  assert.equal(i.name, 'Cycling');
  assert.equal(i.durationSec, 2700);
  assert.equal(i.distanceKm, 15);
});
t('yoga 30 mins, felt amazing', () => {
  const r = parse('yoga 30 mins, felt amazing');
  assert.equal(r.items[0].name, 'Yoga');
  assert.equal(r.items[0].durationSec, 1800);
  assert.equal(r.mood, 'Good');
  assert.ok(r.notes.join(' ').includes('felt amazing'));
});
t('leg day, mostly squats, went heavy', () => {
  const r = parse('leg day, mostly squats, went heavy');
  assert.equal(r.items[0].name, 'Squat');
  assert.equal(r.items[0].sets.length, 0);
  assert.match(r.label, /leg day/i);
});
t('multi item line and bare weight', () => {
  const r = parse('chest day: bench 3x10 60kg, incline db 3x12 20kg');
  assert.equal(r.label, 'Chest day');
  assert.deepEqual(r.items.map((x) => x.name), ['Bench Press', 'Incline Dumbbell Press']);
  assert.equal(r.items[1].sets[0].weight, 20);
});
t('bench 3x10 60 (bare weight)', () => {
  assert.equal(parse('bench 3x10 60').items[0].sets[0].weight, 60);
});
t('football 1 hr', () => {
  const i = parse('football 1 hr').items[0];
  assert.equal(i.category, 'sport');
  assert.equal(i.durationSec, 3600);
});
t('rest day', () => {
  assert.equal(parse('rest day').isRest, true);
});
t('lb units', () => {
  const i = parse('bench 3x5 135 lb').items[0];
  assert.equal(i.sets[0].unit, 'lb');
});
t('typo tolerance', () => {
  assert.equal(parse('deadlfit 1x5 140kg').items[0].name, 'Deadlift');
});
t('personal alias', () => {
  const r = parse('my fancy lift 3x5 50kg', { aliases: { 'my fancy lift': 'squat' }, exercises: DB.exercises.builtIn });
  assert.equal(r.items[0].name, 'Squat');
});
t('unknown text stays a note', () => {
  const r = parse('went to the new gym downtown');
  assert.equal(r.items.length, 0);
  assert.ok(r.notes.length);
});
t('format helpers', () => {
  assert.equal(DB.format.clock(1860), '31:00');
  assert.equal(DB.format.sets([{reps:10,weight:60,unit:'kg'},{reps:10,weight:60,unit:'kg'},{reps:10,weight:60,unit:'kg'}]), '3 × 10 @ 60 kg');
});
console.log(`\n${n} tests passed`);

require('../js/format.js');
const b = DB.format.bullets;
t('bullets: lines and commas, words unchanged', () => {
  assert.deepEqual(b('Chest day: Bench 3x10 60kg, nordic hops\nfarmer thingy (slow, heavy)'),
    ['Chest day: Bench 3x10 60kg', 'nordic hops', 'farmer thingy (slow, heavy)']);
});
t('bullets: number lists stay together', () => {
  assert.deepEqual(b('squats 5,5,5 at 80'), ['squats 5,5,5 at 80']);
  assert.deepEqual(b('squats 5, 5, 5 at 80, 1,000 steps'), ['squats 5, 5, 5 at 80', '1,000 steps']);
  assert.deepEqual(b('bench 3x10, 12 km run'), ['bench 3x10', '12 km run']);
});
console.log(`${n} tests in total`);
