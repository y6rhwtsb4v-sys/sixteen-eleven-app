import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/calc.js';

const food = (kcal, extra = {}) => ({ kcal, qty: 1, p: null, c: null, f: null, ...extra });
const val = v => ({ v, src: 'typed', edited: false, t: 0 });
const burn = o => ({ active: null, resting: null, total: null, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });
const wk = (v, extra = false) => ({ v, extra });
const day = (eaten, b = null, workouts = []) => ({ foods: eaten ? [food(eaten)] : [], burn: b, workouts });
const set = (goal = 2000, count = 1) => ({ goal, count });

const vectors = [
  ['day active', day(1650, burn({ active: 512 })), set(), { burned: 512, net: 1138, left: 862 }],
  ['workouts only', day(1650, null, [wk(263), wk(412)]), set(), { burned: 675, net: 975, left: 1025 }],
  ['no double count', day(1650, burn({ active: 512 }), [wk(263)]), set(), { burned: 512 }],
  ['extra workout', day(1650, burn({ active: 512 }), [wk(263, true)]), set(), { burned: 775 }],
  ['total minus resting', day(1650, burn({ total: 2335, resting: 1812 })), set(), { dayActive: 523, dayTotal: 2335 }],
  ['total only', day(1650, burn({ total: 2218 })), set(), { burned: null, left: 350, balance: -568 }],
  ['active plus resting', day(0, burn({ active: 687, resting: 1402 })), set(), { dayTotal: 2089 }],
  ['count half', day(1650, burn({ active: 512 })), set(2000, 0.5), { counted: 256, net: 1394, left: 606 }],
  ['count none', day(1650, burn({ active: 512 })), set(2000, 0), { counted: 0, net: 1650, left: 350 }],
  ['over goal', day(2600, burn({ active: 300 })), set(), { net: 2300, left: -300 }],
  ['no goal', day(1650, burn({ active: 512 })), set(null), { net: 1138, left: null }],
];
for (const [name, d, s, want] of vectors) {
  test('vector: ' + name, () => {
    const got = C.summarize(d, s);
    for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, k);
  });
}
test('vector: 2210 kJ is 528 calories', () => assert.equal(C.kjToKcal(2210), 528));

test('lines add up to the eaten total even with fractions', () => {
  const foods = [food(52.4), food(52.4), food(105.5, { qty: 1.5 })];
  assert.equal(C.eatenOf(foods), foods.reduce((s, f) => s + C.lineKcal(f), 0));
});
test('unknown macros stay unknown', () => {
  assert.deepEqual(C.macrosOf([food(100)]), { p: null, c: null, f: null, missing: 1 });
  const m = C.macrosOf([food(100), food(100, { p: 2, c: 3, f: 0, qty: 2 })]);
  assert.deepEqual(m, { p: 4, c: 6, f: 0, missing: 1 });
});
test('percentages add to 100', () => assert.equal(C.percentages([1, 1, 1]).reduce((a, b) => a + b), 100));
test('newer reading replaces field by field', () => {
  const merged = C.mergeBurn(burn({ active: 500, resting: 1400 }), burn({ active: 612 }));
  assert.equal(merged.active.v, 612);
  assert.equal(merged.resting.v, 1400);
  assert.equal(merged.total, null);
});
test('goal limits', () => {
  assert.equal(C.checkGoal('1199').ok, false);
  assert.equal(C.checkGoal('1199').message, C.GOAL_LOW_MESSAGE);
  assert.equal(C.checkGoal('1,200').value, 1200);
  assert.equal(C.checkGoal('10001').ok, false);
  assert.equal(C.checkGoal('2000.5').ok, false);
  assert.equal(C.checkGoal('').ok, false);
});
