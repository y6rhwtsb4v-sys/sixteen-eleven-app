// What if the phone's reader misreads? The words it really returned are altered (every digit of a figure
// swapped with each look-alike, dropped, doubled; words split and merged) and the picture is read again.
// No altered figure may come out "clear". Usage: node tests/apple-mistakes.mjs [cases per set, default 400]
import fs from 'node:fs';
import path from 'node:path';
import { openEngine, dataUrl, root } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';

const LIKE = { 0: '869', 1: '74', 2: '7', 3: '859', 4: '19', 5: '638', 6: '580', 7: '12', 8: '03695', 9: '8043' };
const per = Number(process.argv[2] || 400);
const SETS = { fitness: 'fixtures/fitness', random: 'fixtures/dev/random', labels: 'fixtures/labels' };
const FIELDS = ['kcal', 'fat', 'carbs', 'protein'];

const clone = o => JSON.parse(JSON.stringify(o));
const digitsOf = v => String(v).replace(/\D/g, '');
// the words that print one of the true figures
function targets(vision, figures) {
  const out = [];
  vision.lines.forEach((line, li) => (line.w || []).forEach((word, wi) => {
    const m = word.t.match(/\d[\d.,]*/);
    if (m && figures.some(f => Number(m[0].replace(/,(?=\d{3})/g, '')) === f)) out.push({ li, wi, from: m.index, len: m[0].length });
  }));
  return out;
}

function mutations(vision, { li, wi, from, len }) {
  const word = vision.lines[li].w[wi], t = word.t;
  const out = [];
  const make = (how, edit) => {
    const v = clone(vision), line = v.lines[li];
    edit(line, line.w[wi]);
    line.t = line.w.map(w => w.t).join(' ');
    out.push({ how: `${t} ${how}`, vision: v });
  };
  const retext = (text, shrink) => (line, w) => {
    // shrink: the reader also drew its box round less ink
    if (shrink) w.b = [w.b[0] + (shrink < 0 ? w.b[2] * -shrink : 0), w.b[1], w.b[2] * (1 - Math.abs(shrink)), w.b[3]];
    w.t = text;
  };
  for (let i = from; i < from + len; i++) {
    const c = t[i];
    if (!/\d/.test(c)) continue;
    for (const other of LIKE[c]) make(`swap ${i} to ${other}`, retext(t.slice(0, i) + other + t.slice(i + 1)));
    const less = t.slice(0, i) + t.slice(i + 1), more = t.slice(0, i) + c + t.slice(i);
    if (/\d/.test(less)) {
      make(`drop ${i}`, retext(less));
      if (i === from) make('drop first, box cut too', retext(less, -1 / t.length));
      if (i === t.length - 1) make('drop last, box cut too', retext(less, 1 / t.length));
    }
    make(`double ${i}`, retext(more));
  }
  for (let i = from + 1; i < from + len; i++) {
    make(`split at ${i}`, line => {
      const w = line.w[wi], [x, y, bw, h] = w.b, cut = bw * i / t.length;
      line.w.splice(wi, 1, { t: t.slice(0, i), b: [x, y, cut - h * 0.05, h] }, { t: t.slice(i), b: [x + cut + h * 0.05, y, bw - cut - h * 0.05, h] });
    });
  }
  const join = (a, b) => ({ t: a.t + b.t, b: [Math.min(a.b[0], b.b[0]), Math.min(a.b[1], b.b[1]), Math.max(a.b[0] + a.b[2], b.b[0] + b.b[2]) - Math.min(a.b[0], b.b[0]), Math.max(a.b[1] + a.b[3], b.b[1] + b.b[3]) - Math.min(a.b[1], b.b[1])] });
  // merged with another number: the next one on the same line, or the one on the next line that has one
  const flat = vision.lines.flatMap((l, i) => (l.w || []).map(w => ({ ...w, li: i })));
  const near = flat.filter(o => /\d/.test(o.t) && !(o.b[0] === word.b[0] && o.b[1] === word.b[1]))
    .sort((a, b) => Math.hypot(a.b[0] - word.b[0], a.b[1] - word.b[1]) - Math.hypot(b.b[0] - word.b[0], b.b[1] - word.b[1]))[0];
  if (near) {
    make(`merged after ${near.t}`, line => { line.w[wi] = { ...line.w[wi], t: near.t.match(/\d/)[0] + t }; });
    make(`merged before ${near.t}`, line => { line.w[wi] = { ...line.w[wi], t: t.slice(0, from + len) + near.t.match(/\d/)[0] + t.slice(from + len) }; });
    if (near.li === li) make(`one word with ${near.t}`, line => { const j = line.w.findIndex(w => w.b[0] === near.b[0] && w.b[1] === near.b[1]); line.w.splice(Math.min(wi, j), 2, join(line.w[Math.min(wi, j)], line.w[Math.max(wi, j)])); });
  }
  return out;
}

await buildTest();
let failures = 0, total = 0;
const engine = await openEngine();
if (process.env.ONLY) engine.page.on('console', m => console.log(m.text()));
if (process.env.ONLY) await engine.page.evaluate(() => { window.CTDBG = 1; });
for (const [set, dir] of Object.entries(SETS)) {
  const truth = JSON.parse(fs.readFileSync(path.join(root, dir, 'truth.json'), 'utf8'));
  const cases = [];
  for (const file of fs.readdirSync(path.join(root, dir)).filter(f => /\.(png|jpg)$/.test(f)).sort()) {
    const name = file.replace(set === 'fitness' ? /__(photo|small)(?=\.)/ : /_photo(?=\.)/, '').replace(/\.\w+$/, '');
    const known = truth[name];
    const vision = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/vision', set, file + '.json'), 'utf8'));
    const figures = set === 'labels' ? known.columns.flatMap(c => FIELDS.map(f => c[f])) : ['active', 'resting', 'total', 'plain'].map(k => known[k]).filter(v => typeof v === 'number');
    for (const at of targets(vision, figures)) for (const m of mutations(vision, at)) cases.push({ file, known, ...m });
  }
  // an even spread over all images and kinds of mistake, the same every run
  if (process.env.ONLY) cases.splice(0, cases.length, ...cases.filter(c => `${set}/${c.file} ${c.how}`.includes(process.env.ONLY)));
  const step = Math.max(1, cases.length / per);
  const chosen = [];
  for (let i = 0; i < cases.length; i += step) chosen.push(cases[Math.floor(i)]);
  let bad = 0, url = null, last = null;
  for (const c of chosen) {
    if (last !== c.file) { last = c.file; url = dataUrl(path.join(root, dir, c.file)); await engine.page.evaluate(async u => { window.img = await CT.decodeImage(await (await fetch(u)).blob()); }, url); }
    const got = await engine.page.evaluate(async ([k, vision]) => {
      const reader = (window.reader ||= CT.createReader());
      await reader.ready();
      return k === 'labels' ? reader.readLabel(window.img, { vision }) : reader.readFitness(window.img, { vision, now: new Date(2026, 11, 30, 12) });
    }, [set, c.vision]);
    const wrong = [];
    if (set === 'labels') {
      for (const col of got.columns) {
        const want = c.known.columns.find(w => w.per === col.per);
        for (const f of FIELDS) if (col[f].status === 'clear' && col[f].value !== want?.[f]) wrong.push(`${col.per} ${f} ${col[f].value} (really ${want?.[f]})`);
      }
    } else {
      const real = ['active', 'resting', 'total', 'plain'].map(k => c.known[k]).filter(v => v !== null && v !== undefined);
      for (const r of got.readings) if (r.status === 'clear' && !real.includes(r.value) && !real.includes(r.kcal) && !(r.kcal === 186 && c.known.plain)) wrong.push(`${r.kind} ${r.value}`);
    }
    if (wrong.length) { bad++; console.log(`  CLEAR AND WRONG  ${set}/${c.file}  "${c.how}"  ->  ${wrong.join(', ')}`); }
  }
  console.log(`${set}: ${chosen.length} altered readings (of ${cases.length} possible), ${bad} came out clear and wrong`);
  failures += bad;
  total += chosen.length;
}
if (engine.errors.length) console.log('page errors:', engine.errors.slice(0, 5));
await engine.close();
console.log(`total ${total}, clear and wrong ${failures}`);
process.exit(failures || engine.errors.length ? 1 : 0);
