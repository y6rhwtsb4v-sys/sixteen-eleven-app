// Numbers full of the digit 1, in rounded and light fonts that set it wide apart. Run through the real engine.
// Fails if any number marked clear is not the number that was drawn.
import fs from 'node:fs';
import { openEngine, chromium, dataUrl } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';

const FONTS = [['Varela Round', 400], ['Nunito', 400], ['Poppins', 400], ['Fira Sans', 300], ['DM Sans', 400]];
const NUMBERS = ['1,111', '1,421', '2,111', '1,017', '711', '119', '1,142'];
const SIZES = [15, 24, 44];
const THEMES = [['#ffffff', '#1a1a1a'], ['#101014', '#e9e9ee']];
// Things that sit close together but are not one number: what may be read as active calories.
const CONTROLS = [
  { html: '<div>Active Calories</div><div style="font-size:2em">512 / 600 cal</div>', want: 512 },
  { html: '<div>Active Calories</div><div style="font-size:2em">412 cal</div><div>6.21 mi &nbsp;9:04</div>', want: 412 },
  { html: '<div>Active Calories</div><div style="font-size:2em">318 &nbsp;9:41</div>', want: 318 },
  { html: '<div style="display:flex;gap:28px"><div>Active<br>214 cal</div><div>Total<br>1,611 cal</div></div>', want: 214, also: { total: 1611 } },
  { html: '<div style="display:flex;gap:14px;font-size:1.6em"><div>Steps<br>1,104</div><div>Active Calories<br>111</div></div>', want: 111 },
];

await buildTest();
const dir = fs.mkdtempSync('/tmp/ct-digits-');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 300 }, deviceScaleFactor: 3 });
const shots = [];
const draw = async (body, font, weight, size, [bg, fg], spacing, want, also) => {
  await page.setContent(`<style>body{margin:0;padding:24px;background:${bg};color:${fg};font:${weight} ${size}px "${font}";letter-spacing:${spacing}}div{margin-bottom:8px}</style>${body}`);
  await page.evaluate(() => document.fonts.ready);
  const file = `${dir}/${shots.length}.png`;
  await page.screenshot({ path: file });
  shots.push({ file, want, also, name: `${font} ${size}px ${bg === '#ffffff' ? 'light' : 'dark'} ${spacing} ${want.toLocaleString('en-US')}` });
};
let i = 0;
for (const [font, weight] of FONTS) {
  for (const number of NUMBERS) {
    for (const size of SIZES) {
      for (const theme of THEMES) {
        // every third one is also set wider apart, as some apps do
        const spacing = i++ % 3 === 0 ? '0.06em' : 'normal';
        await draw(`<div>Active Calories</div><div style="font-size:1.8em">${number} cal</div>`, font, weight, size, theme, spacing, Number(number.replace(',', '')));
      }
    }
  }
}
const numberRenders = shots.length;
for (const [font, weight] of FONTS) for (const c of CONTROLS) await draw(c.html, font, weight, 18, THEMES[0], 'normal', c.want, c.also);
await browser.close();

const engine = await openEngine();
const tally = { numbers: { clear: 0, check: 0, wrongCheck: 0, wrongClear: 0, missed: 0 }, controls: { clear: 0, check: 0, wrongCheck: 0, wrongClear: 0, missed: 0 } };
for (let n = 0; n < shots.length; n++) {
  const shot = shots[n];
  const got = await engine.page.evaluate(async url => {
    const img = await CT.decodeImage(await (await fetch(url)).blob());
    return (window.reader ||= CT.createReader()).readFitness(img, { now: new Date(2026, 11, 30, 12) });
  }, dataUrl(shot.file));
  const t = tally[n < numberRenders ? 'numbers' : 'controls'];
  const wanted = { active: shot.want, ...shot.also };
  const bad = [];
  for (const r of got.readings) {
    const right = r.kcal !== null && (wanted[r.kind] === r.kcal);
    if (right) continue;
    if (r.kind === 'plain' && r.kcal === shot.want) continue; // right number, type left to the person
    if (r.status === 'clear') { t.wrongClear++; bad.push(`WRONG-CLEAR ${r.kind}=${r.value} "${r.rawText}"`); }
  }
  const main = got.readings.find(r => r.kind === 'active' && r.kcal === shot.want) || got.readings.find(r => r.kind === 'active');
  if (!main || main.value === null) { t.missed++; bad.push(main ? 'left empty' : 'missed'); }
  else if (main.kcal === shot.want) { t[main.status === 'clear' ? 'clear' : 'check']++; if (process.env.VERBOSE && main.status !== 'clear') bad.push(`check: ${main.why || ''} agree ${main.agree}/${main.reads} "${main.rawText}"`); }
  else if (main.status !== 'clear') { t.wrongCheck++; bad.push(`wrong-check ${main.value} "${main.rawText}"`); }
  if (bad.length) console.log(shot.name.padEnd(48), bad.join('; '));
}
await engine.close();
fs.rmSync(dir, { recursive: true, force: true });
for (const [k, t] of Object.entries(tally)) {
  console.log(`${k} (${k === 'numbers' ? numberRenders : shots.length - numberRenders} renders): correct and clear ${t.clear}, correct and check ${t.check}, wrong and check ${t.wrongCheck}, wrong and clear ${t.wrongClear}, missed or left empty ${t.missed}`);
}
process.exit(tally.numbers.wrongClear + tally.controls.wrongClear ? 1 : 0);
