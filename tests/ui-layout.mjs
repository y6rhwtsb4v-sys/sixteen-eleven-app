// Sizes: every screen at four phone sizes, light and dark, and at 135% text.
// Nothing wider than the screen, no two controls on top of each other, every control at least 44px and named.
//   node tests/ui-layout.mjs [part of a screen's name]
import { serve, chromium, openApp } from './ui-common.mjs';
import { SCREENS, tools } from './ui-screens.mjs';

const RUNS = [
  { width: 320, height: 568, scheme: 'light', safe: [20, 0] },
  { width: 375, height: 667, scheme: 'dark', safe: [20, 0] },
  { width: 393, height: 852, scheme: 'light' },
  { width: 440, height: 956, scheme: 'dark' },
  { width: 393, height: 852, scheme: 'light', textSize: 1.35 },
  { width: 320, height: 568, scheme: 'dark', textSize: 1.35, safe: [20, 0] },
];

const inspect = () => {
  const out = [];
  const modal = [...document.querySelectorAll('dialog[open]')].pop();
  const scope = modal || document.body;
  const W = innerWidth;
  const name = el => `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ')[0]} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}"`;
  const visible = el => {
    if (el.closest('[hidden], .sr')) return false;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  // What of an element can be seen, after the boxes that scroll or clip it.
  const clipped = el => {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowY === 'visible' && s.overflowX === 'visible') continue;
      const r = p.getBoundingClientRect();
      left = Math.max(left, r.left); right = Math.min(right, r.right); top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom);
    }
    return { left, top, right, bottom };
  };
  for (const el of scope.querySelectorAll('*')) {
    if (!visible(el) || el.ownerSVGElement) continue;
    const r = el.getBoundingClientRect();
    if (r.right > W + 1 || r.left < -1) out.push(`off the side: ${name(el)} ${Math.round(r.left)}..${Math.round(r.right)}`);
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') out.push(`cut off: ${name(el)}`);
  }
  for (const box of scope.querySelectorAll('.sheet-body, .list, .first')) if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${name(box)}`);
  const controls = [...scope.querySelectorAll('button, input, select, a[href], textarea')].filter(el => visible(el) && el.type !== 'file');
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    // A date input laid over the date counts with the date.
    if (r.height < 43.5 || r.width < 43.5) out.push(`small: ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.labels?.length || (el.matches('button, a') && el.textContent.trim());
    if (!labelled) out.push(`no name: ${name(el)}`);
  }
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j];
      if (a.contains(b) || b.contains(a)) continue;
      const p = clipped(a), q = clipped(b);
      const x = Math.min(p.right, q.right) - Math.max(p.left, q.left), y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (x > 1 && y > 1) out.push(`overlap: ${name(a)} and ${name(b)}`);
    }
  }
  // Keys and heads stay on the screen.
  for (const el of scope.querySelectorAll('.key, .sheet-head, .keys')) {
    const r = el.getBoundingClientRect();
    if (visible(el) && (r.bottom > innerHeight + 1 || r.top < -1)) out.push(`outside the screen: ${name(el)}`);
  }
  // Room left to read in a sheet.
  const body = scope.querySelector('.sheet-body');
  if (body && body.scrollHeight > body.clientHeight && body.clientHeight < 120) out.push(`only ${body.clientHeight}px of page`);
  return out;
};

const only = process.argv[2];
const server = await serve();
const browser = await chromium.launch();
let looked = 0, problems = 0;
for (const run of process.env.RUN ? [RUNS[Number(process.env.RUN)]] : RUNS) {
  const tag = `${run.width}x${run.height} ${run.scheme}${run.textSize ? ' 135%' : ''}`;
  for (const [name, options, steps] of SCREENS) {
    if (only && !name.includes(only)) continue;
    const { page, context } = await openApp(browser, server.url, { ...options, ...run, look: true });
    const t = tools(page);
    let found;
    try {
      await t.tick();
      if (steps) await steps(t);
      await t.tick(1200);
      // A sheet that is still sliding in would read as off the screen.
      await page.waitForTimeout(150);
      found = await page.evaluate(inspect);
      looked++;
    } catch (e) { found = ['could not reach: ' + e.message.split('\n')[0]]; }
    if (found.length) { problems += found.length; console.log(`${tag}  ${name}\n   ${[...new Set(found)].slice(0, 6).join('\n   ')}`); }
    await context.close();
  }
}
await browser.close();
server.close();
console.log(`\n${looked} screen views looked at, ${problems} problems`);
process.exit(problems ? 1 : 0);
