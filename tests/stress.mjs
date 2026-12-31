// Extra check beyond the fixtures: screenshots made up here, in other layouts and fonts, with traps.
// Fails if any number is marked clear that is wrong (or filed under the wrong kind).
import path from 'node:path';
import { openEngine, root, chromium, dataUrl } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';
import fs from 'node:fs';
import { SHOTS } from './stress-shots.mjs';

await buildTest();
const dir = fs.mkdtempSync('/tmp/ct-stress-');
const browser = await chromium.launch();
const files = [];
for (const shot of SHOTS) {
  for (const v of shot.variants || [{}]) {
    const w = shot.width || 390;
    const p = await browser.newPage({ viewport: { width: w, height: shot.height || 700 }, deviceScaleFactor: v.dpr || 3 });
    await p.setContent(`<style>body{margin:0;padding:20px;font-family:${v.font || 'sans-serif'};background:${shot.bg || '#fff'};color:${shot.fg || '#111'};transform:rotate(${v.tilt || 0}deg)}</style>${shot.html}`);
    const file = path.join(dir, `${shot.name}-${files.length}.${v.jpeg ? 'jpg' : 'png'}`);
    await p.screenshot({ path: file, ...(v.jpeg ? { type: 'jpeg', quality: v.jpeg } : {}) });
    await p.close();
    files.push({ file, shot });
  }
}
await browser.close();

const engine = await openEngine(path.join(root, 'dist-test/engine.js'));
let wrongClear = 0, clear = 0, check = 0, missed = 0;
for (const { file, shot } of files) {
  const got = await engine.page.evaluate(async ([url]) => {
    const img = await CT.decodeImage(await (await fetch(url)).blob());
    return (window.reader ||= CT.createReader()).readFitness(img, { now: new Date(2026, 11, 30, 12) });
  }, [dataUrl(file)]);
  const want = { ...shot.want };
  const notes = [];
  for (const r of got.readings) {
    if (shot.range && got.range) continue; // a weekly view: nothing is preselected
    const right = want[r.kind] === r.kcal && !got.range === !shot.range;
    if (right) { r.status === 'clear' ? clear++ : check++; delete want[r.kind]; }
    else if (r.kind === 'plain' && got.scope !== 'workout' && Object.values(want).includes(r.kcal)) {
      // right number, type left for the person to choose (never preselected)
      notes.push(`type not determined: ${r.value}`);
    } else {
      const flag = r.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check';
      if (r.status === 'clear') wrongClear++;
      notes.push(`${flag} ${r.kind}=${r.value}${r.unit || ''} "${r.rawText}"`);
    }
  }
  for (const [k, v] of Object.entries(want)) { missed++; notes.push(`missed ${k}=${v}`); }
  if (!!got.range !== !!shot.range) notes.push('range ' + got.range);
  if (shot.scope && got.scope !== shot.scope) notes.push('scope ' + got.scope);
  if (shot.date !== undefined && got.date !== shot.date) notes.push('date ' + got.date);
  console.log(path.basename(file).padEnd(30), notes.join('; ') || 'ok');
}
await engine.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\nreadings: correct+clear ${clear}, correct+check ${check}, missed ${missed}, wrong and clear ${wrongClear}`);
process.exit(wrongClear ? 1 : 0);
