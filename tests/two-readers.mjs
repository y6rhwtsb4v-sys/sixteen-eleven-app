// The exam for the two readers: every picture with known answers, with and without the phone reader's words
// (fixtures/vision, made on a Mac). Fails if any number marked clear is wrong.
// Usage: node tests/two-readers.mjs [both|with|without] [fitness|labels|random ...]
import fs from 'node:fs';
import path from 'node:path';
import { openEngine, dataUrl, root } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';
import { judgeFitness, judgeLabel } from './judge.mjs';

await buildTest();
const mode = process.argv[2] || 'both';
const sets = process.argv.length > 3 ? process.argv.slice(3) : ['random', 'fitness', 'labels'];
const DIRS = { random: 'fixtures/dev/random', fitness: 'fixtures/fitness', labels: 'fixtures/labels' };
const engine = await openEngine();
let bad = 0;
for (const set of sets) {
  const dir = path.join(root, DIRS[set]);
  const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
  for (const withVision of mode === 'both' ? [false, true] : [mode === 'with']) {
    const rows = [], times = [];
    for (const file of fs.readdirSync(dir).filter(f => /\.(png|jpg)$/.test(f)).sort()) {
      const name = file.replace(set === 'fitness' ? /__(photo|small)(?=\.)/ : /_photo(?=\.)/, '').replace(/\.\w+$/, '');
      const words = path.join(root, 'fixtures/vision', set, file + '.json');
      const vision = withVision ? JSON.parse(fs.readFileSync(words, 'utf8')) : null;
      const got = await engine.page.evaluate(async ([url, k, vision]) => {
        const img = await CT.decodeImage(await (await fetch(url)).blob());
        const reader = (window.reader ||= CT.createReader());
        await reader.ready();
        const started = performance.now();
        const now = new Date(2026, 11, 30, 12);
        const out = k === 'labels' ? await reader.readLabel(img, { vision }) : await reader.readFitness(img, { vision, now });
        return { out, ms: performance.now() - started };
      }, [dataUrl(path.join(dir, file)), set, vision]);
      times.push(got.ms);
      let found;
      if (set === 'labels') found = judgeLabel(file, truth[name], got.out);
      else if (set === 'fitness') found = judgeFitness(file, truth[name], got.out);
      else found = judgeRandom(file, truth[name], got.out);
      rows.push(...found);
    }
    const n = o => rows.filter(r => r.outcome === o).length;
    times.sort((a, b) => a - b);
    console.log(`${set.padEnd(8)} ${withVision ? 'with apple words' : 'tesseract only  '}  clear ${n('correct-clear')}  check ${n('correct-check')}  missed ${n('missed')}  wrong-flagged ${n('wrong-check') + n('MUSTNOT')}  WRONG-CLEAR ${n('WRONG-CLEAR')}  | other ok ${n('ok')} undetermined ${n('soft-miss')} failed ${n('FAIL')}  | ms median ${Math.round(times[times.length >> 1])} p90 ${Math.round(times[Math.floor(times.length * 0.9)])} max ${Math.round(times.at(-1))}`);
    bad += n('WRONG-CLEAR');
    if (process.env.VERBOSE) for (const r of rows) if (!['ok', 'correct-clear'].includes(r.outcome)) console.log('   ', r.file, r.what, r.expected, '->', r.got, r.outcome);
  }
}
if (engine.errors.length) console.log('page errors:', engine.errors);
await engine.close();
process.exit(bad || engine.errors.length ? 1 : 0);

// The random set: numbers by kind, plus the numbers that must never be offered.
function judgeRandom(file, truth, got) {
  const rows = [], used = new Set();
  const add = (what, expected, actual, outcome) => rows.push({ file, what, expected: String(expected), got: String(actual), outcome });
  for (const kind of ['active', 'total', 'resting', 'plain']) {
    const want = truth[kind];
    if (typeof want !== 'number') continue;
    const hit = got.readings.find(r => !used.has(r) && r.kcal === want && (r.kind === kind || r.kind === 'plain'));
    const at = hit || got.readings.find(r => !used.has(r) && r.kind === kind);
    if (at) used.add(at);
    if (hit) add(kind, want, hit.status, hit.status === 'clear' ? 'correct-clear' : 'correct-check');
    else if (at && at.value !== null) add(kind, want, `${at.value} ${at.status}`, at.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check');
    else add(kind, want, 'missed', 'missed');
  }
  for (const r of got.readings) {
    if (used.has(r)) continue;
    add(r.kind + ' (unexpected)', 'nothing', `${r.value} ${r.status}`, r.status === 'clear' ? 'WRONG-CLEAR' : (truth.mustNot || []).includes(r.value) ? 'MUSTNOT' : 'wrong-check');
  }
  if (truth.scope && truth.scope !== 'any') add('scope', truth.scope, got.scope, got.scope === truth.scope ? 'ok' : got.scope === null ? 'soft-miss' : 'FAIL');
  return rows;
}
