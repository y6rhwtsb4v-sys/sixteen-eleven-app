// Shared by the interface tests: a local web server for dist/app, a page with a fixed clock and a seeded
// log, and (for review pictures) an iPhone's safe areas with Inter standing in for the system font.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { root, chromium } from './harness.mjs';

export const APP = path.join(root, 'dist/app');
export const NOW = '2026-12-30T18:30:00';
export const TODAY = '2026-12-30';
export { root, chromium };

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.gz': 'application/gzip' };
export function serve(dir = APP) {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, name === '/' ? 'index.html' : name);
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

const inter = () => fs.readFileSync(path.join(root, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64');
export const phoneLook = (top = 59, bottom = 34) => `@font-face{font-family:InterStandIn;src:url(data:font/woff2;base64,${inter()});font-weight:100 900}
  body{font-family:InterStandIn,sans-serif!important} :root{--sat:${top}px!important;--sab:${bottom}px!important}`;

// Opens the app. `state` is written once, before the first load.
export async function openApp(browser, url, { state = null, width = 393, height = 852, scheme = 'light', scale = 1, look = false, now = NOW, textSize = null, init = null, safe = [59, 34] } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: scheme, hasTouch: true, bypassCSP: look || !!textSize, acceptDownloads: true, locale: 'en-US' });
  if (state !== null) {
    await context.addInitScript(json => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('calorie-tracker-2', json); sessionStorage.setItem('seeded', '1'); } }, typeof state === 'string' ? state : JSON.stringify(state));
  }
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.clock.install({ time: new Date(now) });
  await page.goto(url);
  await page.locator('html[data-ready]').waitFor();
  let css = look ? phoneLook(...safe) : '';
  if (textSize) css += `html{font-size:${17 * textSize}px!important}`;
  if (css) { await page.addStyleTag({ content: css }); await page.evaluate(() => { dispatchEvent(new Event('resize')); }); }
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

// ---------- made-up logs, for tests and pictures only ----------
let n = 0;
export const food = (name, meal, kcal, serving = '1 serving', extra = {}) => ({ id: 'f' + (++n), meal, name, serving, qty: 1, kcal, p: 10, c: 20, f: 5, src: { type: 'typed', ref: '' }, t: n, ...extra });
export const val = (v, src = 'image') => ({ v, src, edited: false, t: Date.parse('2026-12-30T18:02:00') });
export const state = (days = {}, settings = {}, more = {}) => ({ version: 3, settings: { goal: 2000, count: 1, seenFirstRun: true, ...settings }, days, weights: {}, meals: [], ...more });
export const evening = () => state({
  [TODAY]: {
    foods: [food('Oatmeal with milk', 'breakfast', 320), food('Chicken salad sandwich', 'lunch', 540), food('Salmon, rice and broccoli', 'dinner', 690), food('Granola bar', 'snacks', 100)],
    burn: { active: val(512), total: null, resting: null }, workouts: [],
  },
});
