// Both parsers on words saved from the real engine (tests/words), plus hand-made cases for the guard rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseFitness, verifyReadings, decide, applySumRule, unitOf, parseNumber, classifyLabel, askAboutBigWorkout, scopeOf, BIG_WORKOUT_QUESTION } from '../src/parse-fitness.js';
import { findDate } from '../src/dates.js';
import { parseLabel, weightReadings } from '../src/parse-label.js';

const load = name => JSON.parse(fs.readFileSync(new URL(`words/${name}.json`, import.meta.url)));
const truthF = JSON.parse(fs.readFileSync(new URL('../fixtures/fitness/truth.json', import.meta.url)));
const truthL = JSON.parse(fs.readFileSync(new URL('../fixtures/labels/truth.json', import.meta.url)));
const now = new Date(2026, 11, 30, 12);

for (const file of fs.readdirSync(new URL('words/', import.meta.url))) {
  const [kind, image] = file.replace('.json', '').split('__');
  const name = image.replace(/\.\w+$/, '');
  if (kind === 'fitness') test('fitness words: ' + name, () => {
    const truth = truthF[name], got = parseFitness(load(`fitness__${image}`).passes, { now });
    assert.equal(got.range, truth.range);
    if (truth.range) return;
    for (const k of ['active', 'resting', 'total', 'plain']) {
      if (typeof truth[k] !== 'number') continue;
      const r = got.readings.find(x => x.kind === k);
      assert.ok(r, k + ' found');
      // before the close-up reads, the passes must at least have seen the right number
      const printed = k === 'active' && truth.activeKJ ? truth.activeKJ : truth[k];
      assert.ok(r.passValues.includes(printed), k + ' ' + r.passValues);
    }
    for (const r of got.readings) assert.ok(!(truth.mustNot || []).includes(r.value), 'offered ' + r.value);
    if (truth.scope !== 'any') assert.equal(got.scope, truth.scope);
    if (truth.date !== 'any') assert.equal(got.date, truth.date);
  });
  else test('label words: ' + name, () => {
    const passes = load(`labels__${image}`).passes;
    const draft = parseLabel(passes);
    for (const col of draft.columns) for (const f of ['kcal', 'fat', 'carbs', 'protein']) assert.notEqual(col[f].status, 'clear', 'nothing is clear without close-up reads');
    const zooms = {};
    for (const want of truthL[name].columns) for (const f of ['kcal', 'fat', 'carbs', 'protein']) zooms[`${want.per}:${f}`] = [32, 44, 60].map(() => ({ text: String(want[f]), conf: 90 }));
    const got = parseLabel(passes, { zooms });
    for (const want of truthL[name].columns) {
      const col = got.columns.find(c => c.per === want.per);
      for (const f of ['kcal', 'fat', 'carbs', 'protein']) assert.equal(col[f].value, want[f], want.per + ' ' + f);
    }
    assert.equal(got.columns.length, truthL[name].columns.length);
  });
}

const z = (...t) => t.map(text => ({ text, conf: 90 }));
test('heavy-font misread is not clear', () => {
  const d = decide([92874, 92874], z('9,874', '9,874', '92,874'));
  assert.equal(d.status, 'check');
  assert.equal(d.alternatives.length, 1);
});
test('clear needs four agreeing, or all of at least three, from both kinds of read', () => {
  assert.equal(decide([412, 412], z('412', '412', '41')).status, 'clear');
  assert.equal(decide([412, 412], z('412', '41', '42')).status, 'check');
  assert.equal(decide([412, null], z('412', '412', '')).status, 'clear');
  assert.equal(decide([null, null], z('412', '412', '412')).status, 'check');
  assert.equal(decide([412, 412], z('', '', '')).status, 'check');
  assert.equal(decide([412, 2], z('412', '412', '412')).status, 'clear');
  assert.equal(decide([412, 412], z('412', '412', '412'), [], { suspect: true }).status, 'check');
  assert.equal(decide([412, 412], z('412', '412', '412'), [], { inkBeside: true }).status, 'check');
  assert.equal(decide([], z('', '', '')).value, null);
});
test('numbers that may mean something else are suspect', () => {
  assert.deepEqual(parseNumber('1,402'), { value: 1402, suspect: false });
  for (const t of ['2.134', '4.41', '1,40']) assert.equal(parseNumber(t).suspect, true, t);
});
test('unit misreads', () => {
  for (const u of ['cal', 'CAL', 'cAL', 'caL', 'caAL', 'Cal', 'kcal', '«cal', 'ical', '<cal', 'cals', 'calories']) assert.equal(unitOf(u), 'kcal', u);
  assert.equal(unitOf('kJ'), 'kj');
  assert.equal(unitOf('k|'), 'kj?');
  for (const u of ['mi', 'miles', 'bpm', 'MIN', 'hrs', 'steps', 'floors', 'mph']) assert.equal(unitOf(u), 'other', u);
});
test('labels', () => {
  assert.equal(classifyLabel('Consumed').kind, 'never');
  assert.equal(classifyLabel('Calorie Goal').kind, 'never');
  assert.equal(classifyLabel('Resting heart rate').kind, 'other');
  assert.equal(classifyLabel('Actlve Calories').kind, 'active');
  assert.equal(classifyLabel('Total burn').kind, 'total');
});
test('active plus resting checks the total', () => {
  const make = (a, r, t, status = 'check') => applySumRule([['active', a], ['resting', r], ['total', t]].map(([kind, value]) => ({ kind, value, unit: 'kcal', status })));
  assert.ok(make(523, 1812, 2335).every(x => x.status === 'clear'));
  assert.ok(make(523, 1812, 2400, 'clear').every(x => x.status === 'check'));
  assert.ok(make(524, 1812, 2335).every(x => x.status === 'check'));
});
test('two different figures of one kind are both double-check', () => {
  const item = (kind, v) => ({ kind, unit: 'kcal', value: v, passValues: [v, v], passConfs: [90, 90], suspect: false, box: { x0: 0, y0: 0, x1: 1, y1: 1 } });
  const out = verifyReadings({ readings: [item('total', 2000), item('total', 2100)], others: [] }, [{ reads: z('2000', '2000', '2000') }, { reads: z('2100', '2100', '2100') }]);
  assert.ok(out.readings.every(r => r.status === 'check' && r.alternatives.length === 1));
});
test('nothing found stays empty', () => {
  assert.deepEqual(parseFitness([{ words: [] }, { words: [] }], { now }).readings, []);
  assert.deepEqual(parseLabel([{ words: [] }]).columns, []);
});
test('a weight ending in 9 may be a misread g', () => {
  assert.deepEqual(weightReadings('379g').map(x => x.value), [379, 37]);
  assert.deepEqual(weightReadings('Og').map(x => x.value), [0]);
  assert.deepEqual(weightReadings('30.9g').map(x => x.value), [30.9]);
  assert.deepEqual(weightReadings('0.59').map(x => x.value), [0.59, 0.5]);
  assert.deepEqual(weightReadings('160mg'), []);
});

// Words laid out in lines: each line is [x, y, text]; letters are 10 wide and 20 tall.
const screen = lines => ({ words: lines.flatMap(([x, y, line]) => {
  let at = x;
  return line.split(' ').map(text => { const w = { text, conf: 95, x0: at, y0: y, x1: at + text.length * 10, y1: y + 20 }; at = w.x1 + 8; return w; });
}) });
const read = (...lines) => parseFitness([screen(lines), screen(lines)], { now });

test('in a sentence only a number next to a calorie word counts', () => {
  const got = read([20, 100, 'You burned 287 calories on your 45'], [20, 126, 'minute walk.']);
  assert.deepEqual(got.readings.map(r => r.value), [287]);
  assert.deepEqual(read([20, 100, 'You still have 500 calories left in your day']).readings, []);
});
test('a unit at the start of the next line belongs to the number that ends a line', () => {
  assert.deepEqual(read([20, 100, 'So far today you have walked for 45'], [20, 126, 'minutes around the park.']).readings, []);
  assert.deepEqual(read([20, 100, 'On your walk this morning you burned 212'], [20, 126, 'calories in all.']).readings.map(r => r.value), [212]);
});
test('a bare Total under an energy title takes the title kind, marked unsure', () => {
  const got = read([20, 20, 'Active Energy'], [20, 300, 'TOTAL 604 cal']);
  assert.equal(got.readings[0].kind, 'active');
  assert.ok(got.readings[0].kindUnsure);
  assert.equal(read([20, 20, 'Resting Energy'], [20, 300, 'TOTAL 1,604 cal']).readings[0].kind, 'resting');
  assert.equal(read([20, 300, 'TOTAL 2,604 cal']).readings[0].kind, 'total');
});
test('a very large plain figure is not assumed to be one workout', () => {
  const got = read([20, 20, 'Workout'], [20, 100, 'CALORIES 2,764'], [20, 200, 'Avg HR 82'], [20, 300, 'Max HR 151']);
  assert.equal(got.scope, null);
  assert.equal(got.scopeWhy, BIG_WORKOUT_QUESTION);
  assert.equal(askAboutBigWorkout({ scope: 'workout', readings: [{ kind: 'plain', kcal: 1499 }] }).scope, 'workout');
  assert.equal(scopeOf('Day Strain 14.2 Avg HR 71 Max HR 160').scope, 'day');
});
test('chart axes and message times do not date the entry', () => {
  assert.equal(findDate(['Dec 22 Dec 23 Dec 24 Dec 25'], now).date, null);
  assert.equal(findDate(['Today 3:14 PM'], now).unsure, true);
  assert.equal(findDate(['Today 3:14 PM', 'Tue, Dec 29'], now).date, '2026-12-29');
  assert.equal(findDate(['Today'], now).unsure, false);
});
test('a lost decimal point is offered back and kept double-check', () => {
  const line = (y, a, b) => [{ text: a, conf: 95, x0: 20, y0: y, x1: 200, y1: y + 30 }, ...(b === undefined ? [] : [{ text: b, conf: 95, x0: 500, y0: y, x1: 580, y1: y + 30 }])];
  const words = [...line(0, 'Typical', 'per'), { text: '100g', conf: 95, x0: 590, y0: 0, x1: 660, y1: 30 },
    ...line(50, 'Energy', '539kcal'), ...line(100, 'Fat', '30.9g'), ...line(150, 'Carbohydrate', '57.5g'), ...line(200, 'Protein', '81g')];
  const pass = { words };
  const zooms = { '100g:kcal': z('539', '539', '539'), '100g:fat': z('30.9', '30.9', '30.9'), '100g:carbs': z('57.5', '57.5', '57.5'), '100g:protein': z('81', '81', '81') };
  const col = parseLabel([pass, pass, pass], { zooms }).columns[0];
  assert.equal(col.protein.value, 81);
  assert.equal(col.protein.status, 'check');
  assert.ok(col.protein.alternatives.includes(8.1));
});
