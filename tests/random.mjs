// A random battery with known answers: fonts, themes, layouts, unit styles, numbers, tilt, blur, noise,
// JPEG quality and sizes. Fixed seed, so every run draws the same pictures.
// Usage: node tests/random.mjs [shard shards]     SEED=n IMAGES=n VERBOSE=1 to change.
// Fails if any number marked clear is wrong, including an extra reading that was never drawn.
import fs from 'node:fs';
import { openEngine, chromium, dataUrl } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';

const SEED = Number(process.env.SEED || 20261230), IMAGES = Number(process.env.IMAGES || 320);
const [shard = 0, shards = 1] = process.argv.slice(2).map(Number);
const FONTS = [['Varela Round', 400], ['Nunito', 400], ['Poppins', 400], ['Fira Sans', 300], ['Fira Sans', 400], ['DM Sans', 400], ['Roboto', 400],
  ['Roboto', 300], ['Open Sans', 400], ['Montserrat', 500], ['Inter', 400], ['Source Sans 3', 400], ['DejaVu Sans', 400], ['Liberation Sans', 700]];
const THEMES = [['#ffffff', '#1a1a1a', ''], ['#000000', '#ffffff', ''], ['#101014', '#e9e9ee', ''], ['#e9e9ec', '#222226', ''], ['#ffffff', '#1c1c1e', '#f1f1f4'],
  ['#000000', '#f2f2f7', '#1c1c1e'], ['#0f2e2b', '#e8fff8', '#17423d'], ['#fff7ef', '#3a2410', '']];

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeCase(i) {
  const r = random(SEED + i * 7919);
  const pick = list => list[Math.floor(r() * list.length)];
  const between = (a, b) => a + r() * (b - a);
  // half of the numbers are rich in the digit 1
  const number = () => {
    if (r() < 0.5) return pick([111, 117, 119, 171, 311, 411, 514, 711, 1017, 1111, 1114, 1142, 1191, 1421, 1434, 1611, 1711, 2111, 2114, 3111, 1001, 1071]);
    return Math.floor(r() < 0.6 ? between(30, 999) : between(1000, 3500));
  };
  const show = n => (r() < 0.85 ? n.toLocaleString('en-US') : String(n));
  const [font, weight] = pick(FONTS), [bg, fg, card] = pick(THEMES);
  const size = Math.round(between(15, 44)), small = Math.max(12, Math.round(size * between(0.4, 0.65)));
  const value = number(), total = r() < 0.35 ? value + Math.floor(between(900, 1800)) : null;
  const unit = pick(['cal', 'CAL', 'kcal', 'Cal', 'attached', 'below']);
  const label = pick(['Active Calories', 'Active', 'Move', 'Active Energy']);
  const amount = (n, u) => {
    const s = show(n);
    if (u === 'attached') return `${s}<span style="font-size:.6em">cal</span>`;
    if (u === 'below') return `${s}<div style="font-size:${small}px">CAL</div>`;
    return `${s} <span style="font-size:${r() < 0.5 ? '.6em' : '1em'}">${u}</span>`;
  };
  const big = html => `<div style="font-size:${size}px">${html}</div>`;
  const tag = text => `<div style="font-size:${small}px">${text}</div>`;
  const layout = pick(['above', 'below', 'row', 'card']);
  const block = (text, n) => {
    if (layout === 'below') return big(amount(n, unit)) + tag(text);
    if (layout === 'row') return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:${Math.min(size, 26)}px"><div>${text}</div><div>${amount(n, unit === 'below' ? 'cal' : unit)}</div></div>`;
    return tag(text) + big(amount(n, unit));
  };
  const steps = Math.floor(between(1000, 16000)), bpm = Math.floor(between(55, 170)), km = between(0.4, 14).toFixed(2);
  const extras = [];
  if (r() < 0.45) extras.push(tag('Steps') + `<div style="font-size:${small + 4}px">${steps.toLocaleString('en-US')}</div>`);
  if (r() < 0.3) extras.push(tag('Avg Heart Rate') + `<div style="font-size:${small + 4}px">${bpm} BPM</div>`);
  if (r() < 0.25) extras.push(tag(`Distance ${km} km`));
  if (r() < 0.2) extras.push(tag('9:41'));
  let body = block(label, value) + (total ? block('Total Calories', total) : '') + extras.join('');
  if (card || layout === 'card') body = `<div style="background:${card || 'transparent'};border-radius:18px;padding:14px">${body}</div>`;
  const jpeg = r() < 0.7 ? Math.round(between(55, 95)) : 0;
  return {
    name: `#${i} ${font} ${weight} ${size}px ${layout}/${unit} ${value}${total ? ' + ' + total : ''}`,
    html: `<style>body{margin:0;padding:26px;background:${bg};color:${fg};font-family:"${font}";font-weight:${weight};line-height:1.25}div{margin-bottom:6px}</style>${body}`,
    truth: { active: value, ...(total ? { total } : {}) },
    drawn: [value, total, steps, bpm].filter(x => x !== null),
    dpr: r() < 0.6 ? 3 : 2,
    tilt: r() < 0.55 ? between(-3, 3) : 0,
    blur: r() < 0.35 ? between(0.3, 1.1) : 0,
    noise: r() < 0.5 ? between(3, 14) : 0,
    jpeg, noiseSeed: Math.floor(r() * 1e9),
  };
}

if (!process.env.ENGINE) await buildTest(); // ENGINE=path runs the battery against an older build
const dir = fs.mkdtempSync('/tmp/ct-random-');
const cases = Array.from({ length: IMAGES }, (_, i) => makeCase(i)).filter((_, i) => (process.env.ONLY ? process.env.ONLY.split(",").includes(String(i)) : i % shards === shard));
const browser = await chromium.launch();
const painter = await browser.newPage();
for (const [k, c] of cases.entries()) {
  const page = await browser.newPage({ viewport: { width: 390, height: 420 }, deviceScaleFactor: c.dpr });
  await page.setContent(c.html);
  await page.evaluate(() => document.fonts.ready);
  const png = (await page.screenshot()).toString('base64');
  await page.close();
  // tilt, blur, noise and JPEG, all from the case's own seed
  const url = await painter.evaluate(async ([png, c, fill]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = fill;
    g.fillRect(0, 0, img.width, img.height);
    g.translate(img.width / 2, img.height / 2);
    g.rotate(c.tilt * Math.PI / 180);
    g.filter = c.blur ? `blur(${c.blur}px)` : 'none';
    g.drawImage(img, -img.width / 2, -img.height / 2);
    if (c.noise) {
      const d = g.getImageData(0, 0, canvas.width, canvas.height);
      let a = c.noiseSeed >>> 0;
      for (let i = 0; i < d.data.length; i += 4) {
        a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
        const n = ((a >>> 16) / 65536 - 0.5) * 2 * c.noise;
        for (let j = 0; j < 3; j++) d.data[i + j] += n;
      }
      g.putImageData(d, 0, 0);
    }
    return c.jpeg ? canvas.toDataURL('image/jpeg', c.jpeg / 100) : canvas.toDataURL('image/png');
  }, [png, c, /background:(#\w+)/.exec(c.html)[1]]);
  c.file = `${dir}/${k}.${c.jpeg ? 'jpg' : 'png'}`;
  fs.writeFileSync(c.file, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();

const engine = await openEngine(process.env.ENGINE);
if (process.env.ONLY) engine.page.on('console', m => console.log('   ', m.text()));
const detail = [];
const t = { images: cases.length, numbers: 0, correctClear: 0, correctCheck: 0, wrongCheck: 0, missed: 0, wrongClear: 0, extraCheck: 0 };
for (const c of cases) {
  const got = await engine.page.evaluate(async url => {
    const img = await CT.decodeImage(await (await fetch(url)).blob());
    return (window.reader ||= CT.createReader()).readFitness(img, { now: new Date(2026, 11, 30, 12) });
  }, dataUrl(c.file));
  const notes = [];
  const used = new Set();
  for (const [kind, n] of Object.entries(c.truth)) {
    t.numbers++;
    // the right number with its type left to the person still counts as read
    const hit = got.readings.find(r => !used.has(r) && r.kcal === n && (r.kind === kind || r.kind === 'plain'));
    const at = hit || got.readings.find(r => !used.has(r) && r.kind === kind);
    if (at) used.add(at);
    detail.push({ case: c.name, kind, n, result: hit ? hit.status : at && at.value !== null ? 'wrong' : 'missed', why: at?.why || '' });
    if (hit) t[hit.status === 'clear' ? 'correctClear' : 'correctCheck']++;
    else if (at && at.value !== null) { t.wrongCheck += at.status === 'clear' ? 0 : 1; notes.push(`wrong ${kind}=${at.value} (${at.status})`); }
    else { t.missed++; notes.push(`missed ${kind}=${n}`); }
  }
  for (const r of got.readings) {
    const right = c.truth[r.kind] === r.kcal || (r.kind === 'plain' && Object.values(c.truth).includes(r.kcal));
    if (r.status === 'clear' && !right) { t.wrongClear++; notes.push(`WRONG-CLEAR ${r.kind}=${r.value} "${r.rawText}"`); }
    else if (!used.has(r) && !right) { t.extraCheck++; notes.push(`extra ${r.kind}=${r.value} (check) "${r.rawText}"`); }
  }
  for (const o of got.others) if (o.status === 'clear' && !c.drawn.includes(o.value)) { t.wrongClear++; notes.push(`WRONG-CLEAR other=${o.value} "${o.rawText}"`); }
  if (notes.some(n => n.includes('WRONG-CLEAR')) || (process.env.VERBOSE && notes.length)) console.log(c.name, '|', notes.join('; '));
}
await engine.close();
if (process.env.KEEP) console.log('images kept in', dir);
else fs.rmSync(dir, { recursive: true, force: true });
if (process.env.OUT) fs.writeFileSync(`${process.env.OUT}-${shard}.json`, JSON.stringify(detail));
console.log('TOTALS ' + JSON.stringify(t));
process.exit(t.wrongClear ? 1 : 0);
