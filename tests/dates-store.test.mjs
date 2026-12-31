import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/dates.js';
import * as S from '../src/store.js';

const now = new Date(2026, 11, 30, 12);
const date = s => D.findDate([s], now).date;

test('date formats', () => {
  assert.equal(date('Dec 29, 2026'), '2026-12-29');
  assert.equal(date('December 28, 2026'), '2026-12-28');
  assert.equal(date('Tue, Dec 29'), '2026-12-29');
  assert.equal(date('Tuesday, December 29'), '2026-12-29');
  assert.equal(date('Dec 31'), '2025-12-31');
  assert.equal(date('29 Dec 2026'), '2026-12-29');
  assert.equal(date('2026-12-29'), '2026-12-29');
  assert.equal(date('12/30/2026'), '2026-12-30');
  assert.equal(date('Today'), '2026-12-30');
  assert.equal(date('Yesterday'), '2026-12-29');
});
test('dates that must not be guessed', () => {
  assert.equal(date('12/11/2026'), null);
  assert.equal(date('Jan 3, 2027'), null);
  assert.equal(date('Feb 30, 2026'), null);
  assert.equal(date('nothing here 512'), null);
});
test('date keys', () => {
  assert.equal(D.shift('2026-12-31', 1), '2027-01-01');
  assert.equal(D.isKey('2026-02-30'), false);
  assert.equal(D.longDate('2026-12-30'), 'Wednesday, December 30, 2026');
});

const sample = () => {
  const s = S.emptyState();
  s.settings.goal = 2000;
  s.days['2026-12-30'] = {
    foods: [{ id: 'a', meal: 'lunch', name: '=HYPERLINK("x")', serving: '1', qty: 2, kcal: 100.5, p: null, c: 3, f: 0, src: { type: 'typed', ref: '' }, t: 1 }],
    burn: { active: { v: 512, src: 'image', edited: false, t: 2 }, resting: null, total: null },
    workouts: [{ id: 'w', name: 'Run', v: 263, kind: 'plain', src: 'typed', edited: false, t: 3, extra: true }],
  };
  return s;
};
test('backup round trip', () => {
  const s = sample();
  const back = S.readBackup(S.makeBackup(s));
  assert.equal(back.ok, true);
  assert.equal(back.dayCount, 1);
  assert.deepEqual(back.state, S.cleanState(s));
  assert.deepEqual(back.state.days['2026-12-30'].foods, s.days['2026-12-30'].foods);
});
test('restore rejects other files', () => {
  for (const t of ['nope', '{}', '[1]', '{"app":"Other","version":2,"days":{}}']) assert.equal(S.readBackup(t).ok, false);
});
test('cleaning keeps missing values missing', () => {
  const s = S.cleanState({ settings: { goal: 500, count: 7 }, days: { '2026-12-30': { foods: [{ kcal: 10, qty: 1, p: '', c: null }, { kcal: '', qty: 1 }] }, bad: {} } });
  assert.equal(s.settings.goal, null);
  assert.equal(s.settings.count, 1);
  const f = s.days['2026-12-30'].foods;
  assert.equal(f.length, 1);
  assert.equal(f[0].p, null);
  assert.equal(f[0].c, null);
  assert.deepEqual(Object.keys(s.days), ['2026-12-30']);
});
test('storage that refuses to write is reported', () => {
  const bad = { getItem: () => null, setItem: () => { throw new Error('no'); }, removeItem() {} };
  assert.equal(S.loadState(bad).ok, false);
  assert.equal(S.saveState(bad, S.emptyState()), false);
});
test('spreadsheet export neutralises formulas', () => {
  const csv = S.makeCsv(sample());
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
});
