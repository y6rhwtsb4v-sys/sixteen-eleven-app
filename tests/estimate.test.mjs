import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenance, resting, trend, realBurn } from '../src/estimate.js';

test('maintenance: hand-worked', () => {
  // man, 30, 180 cm, 80 kg: 753.07 - 324.9 + 1170 + 1128 = 2726.17 -> 2730
  assert.equal(maintenance({ sex: 'male', age: 30, cm: 180, kg: 80 }), 2730);
  // woman, 45, 165 cm, 68 kg: 584.90 - 315.45 + 943.8 + 796.28 = 2009.53 -> 2010
  assert.equal(maintenance({ sex: 'female', age: 45, cm: 165, kg: 68 }), 2010);
});
test('resting: hand-worked', () => {
  // man, 30, 180 cm, 80 kg: 800 + 1125 - 150 + 5 = 1780
  assert.equal(resting({ sex: 'male', age: 30, cm: 180, kg: 80 }), 1780);
  // woman, 45, 165 cm, 68 kg: 680 + 1031.25 - 225 - 161 = 1325.25 -> 1330
  assert.equal(resting({ sex: 'female', age: 45, cm: 165, kg: 68 }), 1330);
  // woman, 80, 150 cm, 45 kg: 450 + 937.5 - 400 - 161 = 826.5 -> floor 1200
  assert.equal(resting({ sex: 'female', age: 80, cm: 150, kg: 45 }), 1200);
});
test('nothing is estimated from missing or impossible figures', () => {
  const ok = { sex: 'male', age: 30, cm: 180, kg: 80 };
  for (const bad of [{ sex: null }, { age: 18 }, { age: 101 }, { cm: null }, { kg: NaN }, { kg: '80' }, { cm: 70 }]) {
    assert.equal(maintenance({ ...ok, ...bad }), null, JSON.stringify(bad));
    assert.equal(resting({ ...ok, ...bad }), null, JSON.stringify(bad));
  }
});

const key = n => new Date(Date.UTC(2026, 11, 1) + n * 864e5).toISOString().slice(0, 10);
const TODAY = key(29); // 30 December
const log = (from, to, kcal = 2000) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [key(from + i), { foods: [{ kcal: kcal / 2, qty: 2 }] }]));

test('trend: mean of the last 7 weighed days, no point for a gap', () => {
  const w = {};
  [80, 81, 79, 80, 82, 78, 80, 87].forEach((kg, i) => { w[key(i * 2)] = { kg }; });
  const t = trend(w);
  assert.equal(t.length, 8);
  assert.equal(t[0].trend, 80);
  assert.equal(t[1].trend, 80.5); // (80 + 81) / 2
  assert.equal(t[6].trend, 80); // (80+81+79+80+82+78+80) / 7 = 560 / 7
  assert.equal(t[7].trend, 81); // drops the first: (81+79+80+82+78+80+87) / 7 = 567 / 7
  assert.deepEqual(trend({}), []);
});

test('what you really burn: hand-worked, a straight line down', () => {
  // weigh-ins every 2 days for 20 days (11 of them), falling exactly 0.05 kg a day; 2,000 eaten a day.
  // slope x 7700 = -385, so 2000 + 385 = 2385. No scatter, so the range is the minimum +-100: 2285..2485 -> 2290..2490
  const w = {};
  for (let d = 0; d <= 20; d += 2) w[key(9 + d)] = { kg: 80 - 0.05 * d };
  const r = realBurn(log(9, 29), w, TODAY);
  assert.equal(r.ok, true);
  assert.deepEqual([r.low, r.high, r.averageEaten, r.loggedDays, r.spanDays, r.weighIns], [2290, 2490, 2000, 20, 20, 11]);
});

test('what you really burn: scatter widens the range', () => {
  // 15 daily weigh-ins, level at 70 kg with +-0.3 kg alternating (+ first and last).
  // x = -7..7, Sxx = 280. Residual cross term: sum x*e = 0.3*sum x*(-1)^(x+7) = 0, so slope = 0 for the odd part;
  // mean e = 0.3/15 = 0.02; SSR = 15*0.09 - 15*0.0004 = 1.344; SE = sqrt(1.344/13/280) = 0.019214;
  // half = 1.96 x 0.019214 x 7700 = 289.98. 2200 +- 289.98 -> 1910..2490
  const w = {};
  for (let d = 0; d < 15; d++) w[key(14 + d)] = { kg: 70 + (d % 2 ? -0.3 : 0.3) };
  const r = realBurn(log(14, 28, 2200), w, TODAY);
  assert.equal(r.ok, true);
  assert.deepEqual([r.low, r.high], [1910, 2490]);
});

test('what you really burn: says what is missing', () => {
  const none = realBurn({}, {}, TODAY);
  assert.deepEqual(none.missing.map(m => m.code), ['span', 'weighIns', 'food']);
  const w = {};
  for (let d = 0; d <= 20; d += 2) w[key(9 + d)] = { kg: 80 };
  // 20 days need 16 logged; only 15 are
  const few = realBurn(log(9, 24), w, TODAY);
  assert.deepEqual(few.missing.map(m => [m.code, m.have, m.need]), [['food', 15, 16]]);
  // 7 weigh-ins
  const seven = Object.fromEntries(Object.entries(w).slice(0, 7));
  assert.ok(realBurn(log(9, 29), seven, TODAY).missing.some(m => m.code === 'weighIns'));
  // today's food is not counted
  assert.equal(realBurn(log(9, 30), w, TODAY).loggedDays, 20);
});

test('what you really burn: too noisy, or impossible, gives no number', () => {
  const noisy = {};
  for (let d = 0; d < 15; d++) noisy[key(14 + d)] = { kg: 70 + (d % 2 ? -1.5 : 1.5) };
  assert.equal(realBurn(log(14, 28), noisy, TODAY).missing[0].code, 'unsteady');
  const flat = {};
  for (let d = 0; d < 15; d++) flat[key(14 + d)] = { kg: 70 };
  assert.equal(realBurn(log(14, 28, 300), flat, TODAY).missing[0].code, 'implausible');
});
