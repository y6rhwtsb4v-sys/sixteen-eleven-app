// The day heading on each of the last 7 days, at phone widths: it touches no button and nothing overflows.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { root, chromium } from './harness.mjs';

const file = pathToFileURL(path.join(root, 'dist/Calorie Tracker.html')).href;
const out = path.join(root, 'screenshots');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
let checked = 0;
// a Wednesday today, and a day whose week includes a Wednesday in the past with the longest month name
for (const today of ['2026-12-30', '2026-10-02']) {
  for (const width of [340, 360, 390, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 740 }, offline: true });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
    await page.goto(file);
    await page.evaluate(() => document.fonts.ready);
    for (let back = 0; back < 7; back++) {
      if (back) await page.getByRole('button', { name: 'Previous day' }).click();
      const got = await page.evaluate(() => {
        const textBox = el => { const r = document.createRange(); r.selectNodeContents(el); return [...r.getClientRects()]; };
        const h1 = document.querySelector('#label h1'), date = document.querySelector('#label .when p'), label = document.querySelector('#label').getBoundingClientRect();
        const hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const texts = [h1.getBoundingClientRect(), ...textBox(h1), ...textBox(date)];
        const buttons = [...document.querySelectorAll('#label .label-head button, .top button')].filter(b => b.offsetParent);
        return {
          title: h1.textContent,
          touching: buttons.filter(b => texts.some(t => hits(t, b.getBoundingClientRect()))).map(b => b.textContent),
          buttonsOverlap: buttons.some((a, i) => buttons.slice(i + 1).some(b => hits(a.getBoundingClientRect(), b.getBoundingClientRect()))),
          outside: texts.some(t => t.right > label.right || t.left < label.left),
          overflow: Math.max(document.documentElement.scrollWidth - innerWidth, h1.scrollWidth - h1.clientWidth),
          dateLines: textBox(date).length,
        };
      });
      const where = `${today} -${back} ${got.title} at ${width}px`;
      assert.deepEqual(got.touching, [], where);
      assert.equal(got.buttonsOverlap, false, where);
      assert.equal(got.outside, false, where);
      assert.ok(got.overflow <= 0, `${where}: overflow ${got.overflow}`);
      if (width >= 390) assert.equal(got.dateLines, 1, where);
      checked++;
      if (width === 360 && today === '2026-12-30' && back === 1) await page.screenshot({ path: path.join(out, 'heading-yesterday-360.png') });
      if (width === 360 && today === '2026-10-02' && got.title === 'Wednesday') await page.screenshot({ path: path.join(out, 'heading-wednesday-360.png') });
    }
    await context.close();
    console.log(`ok  today ${today}, ${width}px: all 7 days clear`);
  }
}
await browser.close();
console.log(`PASS e2e-heading (${checked} day views)`);
