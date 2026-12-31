// Screenshots of the built file, phone and computer, light and dark. Written to screenshots/.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, chromium } from './harness.mjs';

const out = path.join(root, 'screenshots');
fs.mkdirSync(out, { recursive: true });
const file = pathToFileURL(path.join(root, 'dist/Calorie Tracker.html')).href;
const fixture = name => path.join(root, 'fixtures/fitness', name);
const browser = await chromium.launch();
const sizes = { phone: { width: 390, height: 844 }, desk: { width: 1200, height: 900 } };

// A week of typed entries, so the normal day has something to show. Only used for these pictures.
const sample = () => {
  const food = (name, meal, kcal, p, c, f, i) => ({ id: 'f' + i, meal, name, serving: '1 serving', qty: 1, kcal, p, c, f, src: { type: 'typed', ref: '' }, t: i });
  const burn = v => ({ v, src: 'typed', edited: false, t: 1 });
  const days = {};
  [['2026-12-24', 2400, 420], ['2026-12-25', 2650, 180], ['2026-12-27', 1900, 510], ['2026-12-28', 2150, 300], ['2026-12-29', 1138, 0]].forEach(([k, kcal, b], i) => {
    days[k] = { foods: [food('Meals', 'dinner', kcal, 90, 200, 60, i)], burn: b ? { active: burn(b), total: null, resting: null } : null, workouts: [] };
  });
  days['2026-12-30'] = {
    foods: [food('Oatmeal with milk', 'breakfast', 320, 12, 52, 7, 10), food('Chicken salad sandwich', 'lunch', 540, 31, 48, 24, 11), food('Salmon, rice and broccoli', 'dinner', 690, 42, 70, 25, 12), food('Homemade granola bar, the long name from the bakery on the corner', 'snacks', 100, null, null, null, 13)],
    burn: { active: burn(512), total: burn(2134), resting: null }, workouts: [{ id: 'w1', name: 'Workout', kind: 'active', extra: false, v: 263, src: 'image', edited: false, t: 1 }],
  };
  localStorage.setItem('calorie-tracker-2', JSON.stringify({ app: 'calorie-tracker', version: 2, settings: { goal: 2000, count: 1 }, days }));
};

const overflow = [];
for (const scheme of ['light', 'dark']) {
  for (const [size, viewport] of Object.entries(sizes)) {
    const shot = async (page, name, full = false) => {
      await page.screenshot({ path: path.join(out, `${name}-${size}-${scheme}.png`), fullPage: full });
    };
    const open = async seed => {
      const context = await browser.newContext({ viewport, colorScheme: scheme, offline: true });
      if (seed) await context.addInitScript(seed);
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
      page.on('pageerror', e => console.log('page error:', e.message));
      await page.goto(file);
      return { context, page };
    };
    let s = await open();
    await shot(s.page, 'empty', true);
    await s.context.close();

    s = await open(sample);
    await shot(s.page, 'day', true);
    await s.page.locator('[data-act="food"]:visible').click();
    await s.page.getByLabel('Food', { exact: true }).fill('chicken breast');
    await s.page.locator('#food-body .results button').first().waitFor();
    await shot(s.page, 'search');
    await s.page.locator('#food-close').click();
    await s.page.locator('[data-act="fitness"]:visible').click();
    await s.page.locator('#fitness-body input[type="file"]').setInputFiles(fixture('dark_rings.png'));
    await s.page.locator('#fitness-body .summary .live').waitFor({ timeout: 120000 });
    await shot(s.page, 'result');
    await s.page.locator('#dlg-fitness').evaluate(d => { d.scrollTop = d.scrollHeight; });
    await shot(s.page, 'result-end');
    await s.context.close();
  }
}
// nothing may scroll sideways on a narrow phone
{
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, offline: true });
  await context.addInitScript(sample);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
  await page.goto(file);
  const check = async name => overflow.push([name, await page.evaluate(() => {
    const d = document.querySelector('dialog[open]');
    return d ? d.scrollWidth - d.clientWidth : document.documentElement.scrollWidth - innerWidth;
  })]);
  await check('day');
  await page.locator('.bottom [data-act="food"]').click();
  for (const tab of ['Search', 'Scan label', 'Barcode', 'Type it in']) { await page.getByRole('tab', { name: tab }).click(); await check(tab); }
  await page.locator('#food-close').click();
  await page.locator('[data-act="settings"]').first().click();
  await check('settings');
  await page.screenshot({ path: path.join(out, 'settings-360.png') });
  await page.locator('#settings-close').click();
  await page.locator('.bottom [data-act="fitness"]').click();
  await page.locator('#fitness-body input[type="file"]').setInputFiles(fixture('dark_workout_grid.png'));
  await page.locator('#fitness-body .summary').waitFor({ timeout: 120000 });
  await check('result');
  await page.locator('#fitness-close').click();
  await page.locator('.bottom [data-act="food"]').click();
  await page.getByRole('tab', { name: 'Scan label' }).click();
  await page.locator('#food-body input[type="file"]').setInputFiles(path.join(root, 'fixtures/labels/us_label2_photo.jpg'));
  await page.locator('#food-body .labelfields').waitFor({ timeout: 120000 });
  await check('label');
  await page.screenshot({ path: path.join(out, 'label-360.png') });
  await context.close();
}
await browser.close();
console.log('sideways overflow in px:', JSON.stringify(overflow));
console.log('screenshots in', out);
