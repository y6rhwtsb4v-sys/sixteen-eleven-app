// Rules added after review: split digits, slashes, broken groups, the status word, label printing rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFitness, verifyReadings, decide, parseNumber, zoomValue, withoutAxes } from '../src/parse-fitness.js';
import { parseLabel, printable } from '../src/parse-label.js';
import { dayStatus } from '../src/calc.js';

const now = new Date(2026, 11, 30, 12);
// words laid out by hand: [text, x0, width, y0], 40 px tall
const w = (text, x0, width, y0 = 100) => ({ text, conf: 95, x0, x1: x0 + width, y0, y1: y0 + 40, symbols: [] });
const parse = words => parseFitness([{ words }, { words }], { now });
const label = w('Active', 0, 100, 40), label2 = w('Calories', 110, 130, 40);
const reads = (...texts) => ({ reads: texts.map(text => ({ text, conf: 90 })), inkBeside: false, glyphs: 0 });
const check = (words, ...texts) => { const p = parse(words); return verifyReadings(p, [...p.readings, ...p.others].map(() => reads(...texts))); };

test('digits set wide apart are one number', () => {
  const r = check([label, label2, w('1', 0, 10), w('42', 28, 44), w('1', 90, 10), w('cal', 115, 60)], '1 42 1', '1421', '1,421').readings;
  assert.deepEqual(r.map(x => [x.value, x.status]), [[1421, 'clear']]);
});
test('pieces stay double-check unless every close-up of the whole agrees', () => {
  const r = check([label, label2, w('1', 0, 10), w('42', 28, 44), w('cal', 95, 60)], '142', '142', '12').readings;
  assert.equal(r[0].status, 'check');
});
test('separate numbers are not joined, and a neighbour means double-check', () => {
  const goal = parse([label, label2, w('512', 0, 66), w('/', 80, 12), w('600', 106, 66), w('cal', 190, 60)]);
  assert.deepEqual(goal.readings.map(x => [x.value, x.goal, x.crowded]), [[512, 600, false]]);
  const clock = check([label, label2, w('318', 0, 66), w('9:41', 80, 70)], '318', '318', '318');
  assert.ok(!clock.readings.some(x => x.value !== 318));
  assert.ok(clock.readings.every(x => x.status === 'check'));
});
test('a slash that is not before a round goal is a misread digit', () => {
  const r = check([label, label2, w('7', 0, 22), w('/', 30, 10), w('11', 46, 30), w('cal', 100, 60)], '7/11', '7/11', '7/11').readings;
  assert.ok(r.every(x => x.status === 'check'));
});
test('a broken thousands group is never offered', () => {
  assert.equal(parseNumber('3,12').malformed, true);
  assert.ok(Number.isNaN(zoomValue('1,42')));
  const r = check([label, label2, w('1,42', 0, 90), w('cal', 110, 60)], '1,42', '1,42', '1,42').readings;
  assert.deepEqual(r.map(x => [x.value, x.status, x.incomplete]), [[null, 'check', true]]);
});
test('more shapes than digits is never clear', () => {
  const p = parse([label, label2, w('19', 0, 66), w('cal', 90, 60)]);
  const r = verifyReadings(p, [{ ...reads('19', '19', '19'), glyphs: 3 }]).readings;
  assert.equal(r[0].status, 'check');
  assert.equal(decide([19, 19], reads('19', '19', '19').reads).status, 'clear');
});
test('a week has no single date', () => {
  const p = parse([w('Weekly', 0, 120, 0), w('Dec', 0, 60, 60), w('22', 70, 40, 60), w('-', 120, 10, 60), w('28', 140, 40, 60), w('2,100', 0, 90, 200), w('cal', 110, 60, 200)]);
  assert.equal(p.range, true);
  assert.equal(p.date, null);
});
test('other numbers leave out ruled-out units and chart axes', () => {
  const p = parse([w('72', 0, 40), w('BPM', 50, 80), w('6.2', 0, 50, 300), w('mi', 60, 40, 300), w('45%', 0, 60, 500)]);
  assert.deepEqual(p.others, []);
  const at = (value, y0) => ({ value, box: { x0: 0, x1: 40, y0, y1: y0 + 20 } });
  assert.deepEqual(withoutAxes([at(1000, 0), at(500, 100), at(0, 200), at(318, 600)]).map(x => x.value), [318]);
});
test('the status word', () => {
  const s = net => ({ goal: 2000, left: 2000 - net, net });
  assert.equal(dayStatus(s(105), 1, false).pill, 'Under goal');
  assert.equal(dayStatus(s(105), 1, false).state, 'none');
  assert.equal(dayStatus(s(-300), 0, false).pill, 'No food logged');
  assert.equal(dayStatus(s(0), 0, true).pill, 'No food logged');
  assert.equal(dayStatus(s(2100), 2, false).pill, 'Over goal');
  assert.equal(dayStatus(s(500), 1, true).pill, 'On track');
  assert.equal(dayStatus(s(1900), 1, true).pill, 'Close to goal');
});

test('impossible label weights', () => {
  assert.equal(printable('fat', 2.5, true), true);
  assert.equal(printable('fat', 2.59, true), false);
  assert.equal(printable('carbs', 2.5, true), false);
  assert.equal(printable('carbs', 59.98, false), false);
  assert.equal(printable('protein', 24.08, false), false);
});
const labelWords = rows => ({ words: rows.flatMap(([y, ...texts]) => texts.map((t, i) => w(t, i * 200, 150, y))) });
test('a 2.5g fat line misread as 2.59 offers 2.5 only, and claims nothing untrue', () => {
  const pass = labelWords([[0, 'Serving', 'size'], [100, 'Calories', '150'], [200, 'Total Fat', '2.59'], [300, 'Carbs', '29g'], [400, 'Protein', '4g']]);
  const c = parseLabel([pass, pass, pass]).columns[0];
  assert.equal(c.fat.value, 2.5);
  assert.ok(!c.fat.alternatives.includes(2.59));
  for (const f of ['kcal', 'fat', 'carbs', 'protein']) assert.doesNotMatch(c[f].why || '', /don't add up/);
});

test('digits, unreadable marks and a unit are one number: one reading, never clear', () => {
  const bad = { words: [label, label2, w('1', 0, 10), { ...w('ya34', 24, 90), conf: 0 }, w('cal', 130, 60)] };
  const other = { words: [label, label2, { ...w('wa', 24, 90), conf: 40 }] };
  const p = parseFitness([bad, other], { now });
  const r = verifyReadings(p, [...p.readings, ...p.others].map(() => reads('1,434', '1,434', '34'))).readings;
  assert.deepEqual(r.map(x => [x.value, x.status]), [[1434, 'check']]);
  const none = verifyReadings(p, [...p.readings, ...p.others].map(() => reads('1,434', '14', '34'))).readings;
  assert.deepEqual(none.map(x => [x.value, x.status, x.incomplete]), [[null, 'check', true]]);
});
test('a number cut out of a longer word, faint digits or a lone digit are never clear', () => {
  for (const words of [[label, label2, w('(434', 0, 90), w('cal', 110, 60)], [label, label2, w('434x', 0, 90), w('cal', 110, 60)],
    [label, label2, { ...w('434', 0, 80), conf: 12 }, w('cal', 100, 60)]]) {
    const r = check(words, '434', '434', '434').readings;
    assert.ok(r.length === 1 && r[0].status === 'check', words[2].text);
  }
  assert.equal(check([label, label2, w('434', 0, 80), w('cal', 100, 60)], '434', '434', '434').readings[0].status, 'clear');
  const lone = check([w('5', 0, 20)], '5', '5', '5');
  assert.ok([...lone.readings, ...lone.others].every(x => x.status === 'check'));
});
