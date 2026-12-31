import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/store.js';
import * as C from '../src/calc.js';
const { goalFor, week } = C;
const { cleanState, readBackup, makeBackup, makeCsv } = S;

const food = (name, meal, kcal = 100, t = 1) => ({ id: name + t, meal, name, serving: '1', qty: 1, kcal, p: 1, c: null, f: 0, src: { type: 'typed', ref: '' }, t });
const v2 = {
  app: 'Calorie Tracker', version: 2, savedAt: '2026-01-02T10:00:00Z', settings: { goal: 2100, count: 0.5, lastBackup: null },
  days: { '2026-01-01': { foods: [food('Toast', 'breakfast')], burn: { active: { v: 300, src: 'image', edited: false, t: 1 }, resting: null, total: null }, workouts: [], images: ['a'] } },
};

test('a version 2 backup loads as version 3', () => {
  const r = S.readBackup(JSON.stringify(v2));
  assert.equal(r.ok, true);
  assert.equal(r.dayCount, 1);
  assert.equal(r.state.version, 3);
  assert.equal(r.state.settings.goal, 2100);
  assert.equal(r.state.settings.count, 0.5);
  assert.deepEqual(r.state.settings.macros, { p: null, c: null, f: null });
  assert.deepEqual(r.state.weights, {});
  assert.deepEqual(r.state.meals, []);
  assert.equal(r.state.days['2026-01-01'].burn.active.v, 300);
  assert.deepEqual(r.state.days['2026-01-01'].images, ['a']);
});
test('a saved version 2 log does not ask the first question again', () => {
  const { state } = S.parseState(JSON.stringify(v2));
  assert.equal(state.settings.seenFirstRun, true);
  assert.equal(S.parseState(null).state.settings.seenFirstRun, false);
});
test('version 3 round trip keeps macros, weights, meals and Health sources', () => {
  const s = S.emptyState();
  s.settings = { ...s.settings, goal: 2000, macros: { p: 140, c: null, f: 70 }, health: { burn: true, weight: false }, units: { weight: 'kg', height: 'cm' }, seenFirstRun: true };
  s.days['2026-02-02'] = { foods: [], burn: { active: { v: 400, src: 'health', edited: false, t: 5 }, resting: null, total: null }, workouts: [] };
  s.weights['2026-02-02'] = { kg: 80.5, src: 'health', t: 5 };
  s.meals = [{ id: 'm', name: 'Usual', foods: [{ name: 'Oats', serving: '1 cup', qty: 1, kcal: 300, p: null, c: null, f: null, src: { type: 'usda', ref: '1' } }] }];
  const back = S.readBackup(S.makeBackup(s));
  assert.equal(back.ok, true);
  assert.deepEqual(back.state, s);
  assert.match(S.makeCsv(s), /2026-02-02,weight,kg/);
});
test('rubbish in weights and meals is dropped', () => {
  const s = S.cleanState({ version: 3, days: {}, weights: { '2026-01-01': { kg: '' }, bad: { kg: 70 }, '2026-01-02': { kg: 70 } }, meals: [{ name: 'x', foods: [] }, 5] });
  assert.deepEqual(Object.keys(s.weights), ['2026-01-02']);
  assert.deepEqual(s.meals, []);
});
test('a damaged log is reported, not read as empty', () => {
  assert.equal(S.parseState('{oops').damaged, true);
  assert.equal(S.parseState('[1]').damaged, true);
});

test('amounts', () => {
  assert.equal(C.parseAmount('1/2'), 0.5);
  assert.equal(C.parseAmount('1 1/2'), 1.5);
  assert.equal(C.parseAmount('1.5'), 1.5);
  assert.equal(C.parseAmount('1,5'), 1.5);
  assert.equal(C.parseAmount('\u00bd'), 0.5);
  assert.equal(C.parseAmount('1\u00bd'), 1.5);
  assert.equal(C.parseAmount(''), null);
  assert.ok(Number.isNaN(C.parseAmount('1/0')));
  assert.ok(Number.isNaN(C.parseAmount('two')));
});
test('log again: eaten at this meal twice, not yet today', () => {
  const days = {
    '2026-03-01': { foods: [food('Oats', 'breakfast'), food('Soup', 'lunch')] },
    '2026-03-02': { foods: [food('Oats', 'breakfast'), food('Egg', 'breakfast'), food('Soup', 'lunch')] },
    '2026-03-03': { foods: [] },
  };
  assert.deepEqual(C.suggestAgain(days, '2026-03-03', 'breakfast').map(f => f.name), ['Oats']);
  days['2026-03-03'].foods = [food('Oats', 'breakfast')];
  assert.deepEqual(C.suggestAgain(days, '2026-03-03', 'breakfast'), []);
});
test('the week leaves days without food out', () => {
  const days = { '2026-03-07': { foods: [food('a', 'lunch', 2500)], burn: null, workouts: [] }, '2026-03-05': { foods: [food('b', 'lunch', 1500)], burn: null, workouts: [] } };
  const w = C.week(days, { goal: 2000, count: 1 }, '2026-03-07');
  assert.equal(w.logged, 2);
  assert.equal(w.average, 2000);
  assert.equal(w.left, 0);
  assert.equal(w.rows[0].over, true);
  assert.equal(w.rows[1].logged, false);
});
test('copies get new ids and the new meal', () => {
  let n = 0;
  const out = C.copyFoods([food('a', 'lunch')], 'dinner', () => 'id' + (++n), 9);
  assert.deepEqual([out[0].id, out[0].meal, out[0].t, out[0].kcal], ['id1', 'dinner', 9, 100]);
});

test('a backup is known by its marker, not by the name of the app', () => {
  const file = JSON.parse(S.makeBackup(S.emptyState()));
  assert.equal(file.format, 'calorie-log-backup');
  assert.equal(S.readBackup(JSON.stringify({ ...file, app: 'Anything' })).ok, true);
  assert.equal(S.readBackup(JSON.stringify({ ...file, format: undefined })).ok, false);
});

test('a goal by weekday: by date, with a normal goal, through backup and spreadsheet', () => {
  // 2026-12-30 is a Wednesday (3).
  const settings = { goal: 2000, goalDays: { 3: 2500 }, count: 1 };
  assert.equal(goalFor(settings, '2026-12-30'), 2500);
  assert.equal(goalFor(settings, '2026-12-29'), 2000);
  assert.equal(goalFor({ ...settings, goal: null }, '2026-12-30'), null);
  const food = { id: 'a', meal: 'lunch', name: 'x', serving: '', qty: 1, kcal: 500, p: null, c: null, f: null, src: { type: 'typed', ref: '' }, t: 1 };
  const days = { '2026-12-30': { foods: [food], burn: null, workouts: [] }, '2026-12-29': { foods: [food], burn: null, workouts: [] } };
  assert.equal(week(days, settings, '2026-12-30').left, 3500);
  const state = cleanState({ version: 3, settings: { goal: 2000, goalDays: { 3: 2500, 4: 900, 9: 2000 } }, days: {} });
  assert.deepEqual(state.settings.goalDays, { 3: 2500 });
  assert.deepEqual(readBackup(makeBackup(state)).state.settings.goalDays, { 3: 2500 });
  assert.match(makeCsv(state), /goal,Wednesday,,,,2500/);
  assert.deepEqual(cleanState({ version: 3, settings: { goal: 2000 }, days: {} }).settings.goalDays, {});
  assert.deepEqual(cleanState({ version: 3, settings: { goalDays: { 3: 2500 } }, days: {} }).settings.goalDays, {});
});
