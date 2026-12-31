// Rules that apply when the phone's reader supplies the words, tried on made-up screens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFitness, verifyReadings, wholeAgrees } from '../src/parse-fitness.js';

// lines: [text, x, y, height]; lean: how far the picture drops per pixel to the right
function screen(lines, { lean = 0, slope = lean, when = [] } = {}) {
  const words = [];
  for (const [text, x, y, h = 40] of lines) {
    let at = x;
    for (const t of text.split(' ')) {
      const w = t.length * h * 0.55, dy = lean * (at + w / 2);
      words.push({ text: t, conf: 100, x0: at, y0: y + dy, x1: at + w, y1: y + h + dy, symbols: [] });
      at += w + h * 0.3;
    }
  }
  return { words, when: words.filter(w => when.includes(w.text)), slope, two: true };
}
const read = (pass, again = v => v) => {
  const parsed = parseFitness([pass], { now: new Date(2026, 11, 30, 12) });
  const zooms = [...parsed.readings, ...parsed.others].map(r => ({ reads: [1, 2, 3].map(() => ({ text: String(again(r.value)), conf: 90 })), whole: null }));
  return verifyReadings(parsed, zooms, { two: true });
};
const brief = r => r.readings.map(x => [x.kind, x.value, x.status]);

test('a label far to the left of its number names it', () => {
  const got = read(screen([['Active Calories', 40, 300], ['523', 880, 298, 46], ['Resting Calories', 40, 420], ['1,812', 860, 418, 46]]));
  assert.deepEqual(brief(got).map(x => x.slice(0, 2)), [['active', 523], ['resting', 1812]]);
});

test('two calorie figures with no name are never both clear', () => {
  const got = read(screen([['412 cal', 40, 200, 60], ['530 cal', 40, 600, 60]]));
  assert.equal(got.readings.length, 2);
  assert.ok(got.readings.every(r => r.status === 'check'), JSON.stringify(brief(got)));
});

test('a year in a date is never offered', () => {
  const got = read(screen([['Energy Burned', 40, 100], ['Dec 30, 2026', 40, 170]], { when: ['Dec', '30,', '2026'] }));
  assert.ok(![...got.readings, ...got.others].some(r => r.value === 2026));
});

test('a label split over two lines still names the number under it', () => {
  const got = read(screen([['Total calories', 40, 100], ['burned', 40, 148], ['2,707', 40, 215, 70]]));
  assert.deepEqual(brief(got).map(x => x.slice(0, 2)), [['total', 2707]]);
});

test('a second reader that reads something else makes it "check"', () => {
  const got = read(screen([['Active Calories', 40, 300], ['1,035', 500, 300]]), () => '1,835');
  assert.deepEqual(brief(got), [['active', 1035, 'check']]);
  assert.deepEqual(got.readings[0].alternatives, [1835]);
});

test('the whole stretch of ink must not show a longer number', () => {
  const reads = t => [{ text: t }, { text: t }];
  assert.equal(wholeAgrees(reads('51/600CAL'), 51), true);
  assert.equal(wholeAgrees(reads('512/600CAL'), 51), false);
  assert.equal(wholeAgrees(reads('17.3g'), 17), false);
  assert.equal(wholeAgrees(reads('129'), 1), false);
  assert.equal(wholeAgrees(reads('1,325kcal'), 1325), true);
});
