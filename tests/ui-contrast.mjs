// Every piece of text on every screen against what is behind it, light and dark, computed from the page.
// 4.5:1 is wanted. Text of switched-off keys is listed apart (WCAG leaves it out).
//   node tests/ui-contrast.mjs
import { serve, chromium, openApp } from './ui-common.mjs';
import { SCREENS, tools } from './ui-screens.mjs';

const inspect = () => {
  const rgb = s => { const m = s.match(/[\d.]+/g); return m ? { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] } : null; };
  const lum = c => [c.r, c.g, c.b].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const behind = el => {
    for (let p = el; p; p = p.parentElement) {
      const c = rgb(getComputedStyle(p).backgroundColor);
      if (c && c.a > 0.99) return c;
      // A sheet's backdrop isn't an element; everything in a sheet sits on its panel.
    }
    return rgb(getComputedStyle(document.body).backgroundColor);
  };
  const modal = [...document.querySelectorAll('dialog[open]')].pop();
  const out = [];
  for (const el of (modal || document.body).querySelectorAll('*')) {
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || (el.tagName === 'INPUT' && (el.value || el.placeholder));
    if (!own || el.closest('.sr, [hidden], option, svg')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).opacity === '0') continue;
    const s = getComputedStyle(el);
    const fg = rgb(el.tagName === 'INPUT' && !el.value ? getComputedStyle(el, '::placeholder').color : s.color), bg = behind(el);
    const a = lum(fg), b = lum(bg);
    out.push({ pair: `${hex(fg)} on ${hex(bg)}`, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), off: !!el.closest(':disabled'), text: (el.textContent || el.placeholder || '').trim().slice(0, 30) });
  }
  return out;
};

const server = await serve();
const browser = await chromium.launch();
let low = 0;
for (const scheme of ['light', 'dark']) {
  const pairs = new Map();
  for (const [name, options, steps] of SCREENS) {
    const { page, context } = await openApp(browser, server.url, { ...options, scheme, look: true });
    const t = tools(page);
    await t.tick();
    if (steps) await steps(t);
    await t.tick(1200);
    for (const x of await page.evaluate(inspect)) {
      const key = x.pair + (x.off ? ' (switched off)' : '');
      if (!pairs.has(key)) pairs.set(key, { ...x, name, count: 0 });
      pairs.get(key).count++;
    }
    await context.close();
  }
  console.log(`\n${scheme}`);
  for (const [key, x] of [...pairs].sort((a, b) => a[1].ratio - b[1].ratio)) {
    const bad = !x.off && x.ratio < 4.5;
    if (bad) low++;
    console.log(`${bad ? 'LOW ' : '    '}${x.ratio.toFixed(2).padStart(6)}  ${key}   ${x.name}: "${x.text}"`);
  }
}
await browser.close();
server.close();
console.log(`\n${low} text colors below 4.5:1`);
process.exit(low ? 1 : 0);
