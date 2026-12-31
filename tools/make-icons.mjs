// Draws the app icons (a small food label) with the browser used for testing. The PNGs are kept in src/icons.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');
const font = fs.readFileSync(path.join(root, 'vendor/fonts/archivo-latin-900-normal.woff2')).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<style>@font-face{font-family:A;font-weight:900;src:url(data:font/woff2;base64,${font})}</style><span style="font:900 20px A">cal</span>`);
await page.evaluate(() => document.fonts.ready);
fs.mkdirSync(path.join(root, 'src/icons'), { recursive: true });
for (const [name, size, inset] of [['icon-180', 180, 0.1], ['icon-192', 192, 0.1], ['icon-512', 512, 0.1], ['maskable-512', 512, 0.2]]) {
  const url = await page.evaluate(([s, m]) => {
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    g.fillStyle = '#eceee6';
    g.fillRect(0, 0, s, s);
    const x = s * m, w = s - 2 * x;
    g.fillStyle = '#fbfcf7';
    g.fillRect(x, x, w, w);
    g.strokeStyle = '#14180f';
    g.lineWidth = w * 0.05;
    g.strokeRect(x, x, w, w);
    g.fillStyle = '#14180f';
    g.textBaseline = 'alphabetic';
    g.font = `900 ${w * 0.3}px A`;
    g.fillText('CAL', x + w * 0.1, x + w * 0.36, w * 0.8);
    g.fillRect(x + w * 0.1, x + w * 0.44, w * 0.8, w * 0.12);
    g.fillRect(x + w * 0.1, x + w * 0.65, w * 0.8, w * 0.05);
    g.fillStyle = '#2b47e8';
    g.fillRect(x + w * 0.1, x + w * 0.78, w * 0.55, w * 0.11);
    return c.toDataURL('image/png');
  }, [size, inset]);
  fs.writeFileSync(path.join(root, 'src/icons', name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
console.log('icons written to src/icons');
