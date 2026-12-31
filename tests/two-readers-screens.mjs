// Screens drawn here, with the words a phone's reader would return for them, to try what the fixtures lack:
// a leaning photo, a wide gap, a number the phone's reader lost. Usage: node tests/two-readers-screens.mjs
import assert from 'node:assert/strict';
import { openEngine } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';

await buildTest();
const engine = await openEngine();
const run = spec => engine.page.evaluate(async ({ items, degrees, lost }) => {
  const c = document.createElement('canvas');
  c.width = 1170; c.height = 1400;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#111'; g.textBaseline = 'alphabetic';
  const a = degrees * Math.PI / 180;
  g.translate(585, 700); g.rotate(a); g.translate(-585, -700);
  const lines = [];
  for (const [text, x, y, size] of items) {
    g.font = `${size}px sans-serif`;
    g.fillText(text, x, y);
    const words = [];
    let at = x;
    for (const t of text.split(' ')) {
      const w = g.measureText(t).width;
      const corners = [[at, y - size * 0.8], [at + w, y - size * 0.8], [at, y + size * 0.2], [at + w, y + size * 0.2]]
        .map(([px, py]) => [585 + (px - 585) * Math.cos(a) - (py - 700) * Math.sin(a), 700 + (px - 585) * Math.sin(a) + (py - 700) * Math.cos(a)]);
      const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
      words.push({ t, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)] });
      at += w + g.measureText(' ').width;
    }
    const keep = words.filter(w => !(lost || []).includes(w.t));
    if (keep.length) lines.push({ t: keep.map(w => w.t).join(' '), c: 1, w: keep });
  }
  const reader = (window.reader ||= CT.createReader());
  await reader.ready();
  const r = await reader.readFitness(c, { vision: { w: c.width, h: c.height, lines }, now: new Date(2026, 11, 30, 12) });
  return r.readings.map(x => [x.kind, x.value, x.status]);
}, spec);

const list = [
  ['Summary', 60, 160, 80],
  ['Active Calories', 60, 400, 40], ['523', 930, 400, 56],
  ['Resting Calories', 60, 520, 40], ['1,812', 900, 520, 56],
  ['Total Calories', 60, 640, 40], ['2,335', 900, 640, 56],
  ['Steps', 60, 760, 40], ['8,412', 900, 760, 56],
];
let failed = 0;
const check = async (name, spec, test) => {
  const got = await run(spec);
  try { test(got); console.log('ok  ', name); } catch { failed++; console.log('FAIL', name, JSON.stringify(got)); }
};
const named = got => {
  assert.deepEqual(Object.fromEntries(got.map(x => [x[0], x[1]])), { active: 523, resting: 1812, total: 2335 });
};
for (const degrees of [0, 2, 3, -2, -3]) await check(`a list leaning ${degrees} degrees keeps each number with its name`, { items: list, degrees }, named);
await check('a calorie name whose number was lost is looked at again, and only offered', { items: list, degrees: 0, lost: ['523'] }, got => {
  const active = got.find(x => x[0] === 'active');
  assert.deepEqual(active, ['active', 523, 'check']);
});
await check('a figure whose name was lost is not clear beside named ones', { items: [['BMR', 60, 240, 40], ['1,223 kcal', 880, 240, 46], ['Total burn', 60, 400, 40], ['2,233 kcal', 880, 400, 46], ['Active calories', 60, 540, 40], ['1,010 kcal', 880, 540, 46]], degrees: 0, lost: ['BMR'] }, got => {
  assert.equal(got.find(x => x[1] === 1223)[2], 'check');
});
await check('a date under a title is not a figure', { items: [['Energy Burned', 60, 200, 60], ['Dec 30, 2026', 60, 290, 40], ['612 kcal', 60, 500, 90]], degrees: 0 }, got => {
  assert.deepEqual(got.map(x => x[1]), [612]);
});
if (engine.errors.length) { failed++; console.log(engine.errors); }
await engine.close();
process.exit(failed ? 1 : 0);
