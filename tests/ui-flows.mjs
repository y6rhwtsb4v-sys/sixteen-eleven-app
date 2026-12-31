// Every journey, tapped through in Chromium at 393x852. Run after `npm run build`.
//   node tests/ui-flows.mjs [part of a journey's name]
import fs from 'node:fs';
import path from 'node:path';
import { serve, chromium, openApp, state, food, val, evening, TODAY, root } from './ui-common.mjs';

const server = await serve();
const browser = await chromium.launch();
const only = process.argv[2];
// The same journeys on a small phone and with large text: WIDTH=320 HEIGHT=568 TEXT=1.35
const SIZE = {
  ...(process.env.WIDTH ? { width: Number(process.env.WIDTH), height: Number(process.env.HEIGHT || 568), safe: [20, 0] } : {}),
  ...(process.env.TEXT ? { textSize: Number(process.env.TEXT), look: true } : {}),
};
let passed = 0;
const failed = [];

const is = (got, want, what) => {
  const ok = want instanceof RegExp ? want.test(String(got)) : got === want;
  if (!ok) throw new Error(`${what}: got ${JSON.stringify(got)}, wanted ${want}`);
  passed++;
};

async function journey(name, options, run) {
  if (only && !name.includes(only)) return;
  const app = await openApp(browser, server.url, { ...options, ...SIZE });
  const { page } = app;
  page.setDefaultTimeout(8000);
  const tick = async (ms = 800) => { await page.clock.runFor(ms); await page.waitForTimeout(60); };
  const t = {
    page, tick,
    day: () => page.locator('.day h1').innerText(),
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('calorie-tracker-2'))),
    tap: async (label, scope = page) => { await scope.getByRole('button', { name: label, exact: typeof label === 'string' }).first().click(); await tick(); },
    sheet: () => page.locator('dialog.sheet[open]').last(),
    key: () => page.locator('dialog.sheet[open] .sheet-foot .key').last(),
    closed: async () => is(await page.locator('dialog.sheet[open]').count(), 0, 'sheets left open'),
    add: async () => { await page.locator('.day .keys').getByRole('button', { name: 'Food' }).click(); await tick(); },
    burned: async () => { await page.locator('.day .keys').getByRole('button', { name: 'Burned' }).click(); await tick(); },
    type: async text => { await page.locator('dialog[open] input.search').fill(text); await tick(); },
    pick: async (kind, file) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), t.key().click()]);
      await chooser.setFiles(path.join(root, 'fixtures', kind, file));
    },
  };
  try {
    await run(t);
    is(app.errors.join(' | '), '', 'page errors');
    console.log('ok   ', name);
  } catch (e) {
    failed.push(name);
    console.log('FAIL ', name, '\n      ', e.message.split('\n').slice(0, Number(process.env.LINES_OF_ERROR || 4)).join('\n       '));
    await page.screenshot({ path: `/tmp/flow-${failed.length}.png` }).catch(() => {});
  }
  await app.context.close();
}

const one = (foods, settings = {}, more = {}) => state({ [TODAY]: { foods, burn: null, workouts: [] } }, settings, more);

await journey('first run: type a goal', { state: state({}, { seenFirstRun: false, goal: null }) }, async t => {
  for (const d of ['1', '8', '0', '0']) await t.tap(d);
  await t.tap('Use 1,800 a day');
  is(await t.day(), '1,800 calories left today', 'day');
  await t.page.reload(); await t.page.locator('html[data-ready]').waitFor();
  is(await t.page.locator('dialog.firstrun').count(), 0, 'first run not shown again');
});

await journey('first run: skip, then set a goal from the day', { state: state({}, { seenFirstRun: false, goal: null }) }, async t => {
  await t.tap('Skip');
  is(await t.day(), '0 calories eaten today', 'day without a goal');
  await t.tap('Set a daily goal');
  await t.page.getByLabel('Calories a day').fill('900'); await t.tick();
  is(await t.key().isDisabled(), true, 'under 1,200 refused');
  await t.page.getByLabel('Calories a day').fill('2200'); await t.tick();
  await t.key().click(); await t.tick();
  is(await t.day(), '2,200 calories left today', 'goal used');
});

await journey('first run: work it out', { state: state({}, { seenFirstRun: false, goal: null }) }, async t => {
  await t.tap('Work it out for me');
  const s = t.sheet();
  await s.getByRole('radio', { name: 'Female' }).click();
  await s.getByLabel('Age').fill('40');
  await s.getByRole('radio', { name: 'cm', exact: true }).click();
  await s.getByLabel('Height, cm').fill('165');
  await s.getByRole('radio', { name: 'kg', exact: true }).click();
  await s.getByLabel('Weight, kg').fill('70');
  await s.getByRole('radio', { name: /All my active/ }).click(); await t.tick();
  // Mifflin-St Jeor: 10*70 + 6.25*165 - 5*40 - 161 = 1370.25
  is(await t.key().innerText(), /Use 1,370 a day/, 'resting figure');
  await t.key().click(); await t.tick();
  is(await t.day(), '1,370 calories left today', 'day');
  await t.closed();
});

await journey('quick number, named number, undo', { state: state() }, async t => {
  await t.add(); await t.type('320');
  await t.tap('Add 320 calories');
  is(await t.day(), '1,680 calories left today', 'after 320');
  await t.tap('Undo');
  is(await t.day(), '2,000 calories left today', 'undone');
  await t.add(); await t.type('320 burrito');
  await t.tap(/Add .burrito. as 320 calories/);
  is((await t.saved()).days[TODAY].foods[0].name, 'burrito', 'named');
});

await journey('a food with 1/2 as the amount, then delete and undo', { state: state() }, async t => {
  await t.add(); await t.type('banana');
  await t.page.locator('dialog[open] .results .hit').first().click(); await t.tick();
  const whole = Number((await t.key().innerText()).match(/Add ([\d,]+)/)[1]);
  await t.page.getByLabel('Amount', { exact: true }).fill('1/2'); await t.tick();
  const half = Number((await t.key().innerText()).match(/Add ([\d,]+)/)[1]);
  is(Math.abs(half - whole / 2) <= 1, true, `half of ${whole} is ${half}`);
  await t.key().click(); await t.tick();
  await t.page.locator('.day .group button.line:not(.head)').first().click(); await t.tick();
  await t.tap(/^Delete/, t.sheet());
  is((await t.saved()).days[TODAY]?.foods.length ?? 0, 0, 'deleted');
  await t.tap('Undo');
  is((await t.saved()).days[TODAY].foods.length, 1, 'back again');
});

await journey('plus button adds once on a double tap', { state: state({ '2026-12-29': { foods: [food('Stew', 'dinner', 400)], burn: null, workouts: [] } }) }, async t => {
  await t.add();
  const plus = t.sheet().getByRole('button', { name: 'Add Stew, 400 calories' });
  await plus.dblclick(); await t.tick();
  is((await t.saved()).days[TODAY].foods.length, 1, 'one entry');
});

await journey('a whole meal from one sentence', { state: state() }, async t => {
  await t.add(); await t.type('2 eggs, toast with butter and a coffee');
  await t.tap(/^Look up \d+ foods/);
  await t.key().filter({ hasText: /Add \d+ foods/ }).waitFor();
  const label = await t.key().innerText();
  const [, n, total] = label.match(/Add (\d+) foods, ([\d,]+)/);
  await t.key().click(); await t.tick();
  const foods = (await t.saved()).days[TODAY].foods;
  is(foods.length, Number(n), 'foods added');
  is(foods.reduce((s, f) => s + Math.round(f.kcal * f.qty), 0), Number(total.replace(',', '')), 'total matches the key');
});

await journey('over the goal and back', { state: one([food('Big dinner', 'dinner', 1900)]) }, async t => {
  await t.add(); await t.type('300'); await t.tap('Add 300 calories');
  is(await t.day(), '200 calories over goal today', 'over');
  is(await t.page.locator('html.over').count(), 1, 'red');
  await t.burned(); await t.tap('Type a number', t.sheet());
  await t.sheet().getByRole('radio', { name: 'Active, whole day' }).click();
  await t.page.getByLabel('Calories', { exact: true }).fill('512'); await t.tick();
  is(await t.key().innerText(), /Subtract 512/, 'key says the number');
  await t.key().click(); await t.tick();
  is(await t.day(), '312 calories left today', 'back under');
  is(await t.page.locator('html.over').count(), 0, 'not red');
});

await journey('the sum with no goal', { state: one([food('Dinner', 'dinner', 1650)], { goal: null }) }, async t => {
  await t.burned(); await t.tap('Type a number', t.sheet());
  await t.sheet().getByRole('radio', { name: 'Active, whole day' }).click();
  await t.page.getByLabel('Calories', { exact: true }).fill('263'); await t.tick();
  is(await t.sheet().locator('.sum-line').innerText(), '1,650 eaten \u2212 263 burned = 1,387.', 'no goal in the sum');
});

await journey('burned in kJ and a workout already inside the day', { state: one([food('Lunch', 'lunch', 600)]) }, async t => {
  await t.burned(); await t.tap('Type a number', t.sheet());
  await t.sheet().getByRole('radio', { name: 'Active, whole day' }).click();
  await t.page.getByLabel('Calories', { exact: true }).fill('2092');
  await t.page.getByRole('radio', { name: 'kJ' }).click(); await t.tick();
  await t.key().click(); await t.tick();
  is(await t.day(), '1,900 calories left today', '500 subtracted');
  await t.burned(); await t.tap('Type a number', t.sheet());
  await t.sheet().getByRole('radio', { name: 'One workout' }).click();
  await t.page.getByLabel('Calories', { exact: true }).fill('200'); await t.tick();
  await t.key().click(); await t.tick();
  is(await t.day(), '1,900 calories left today', 'not counted twice');
});

await journey('a past day', { state: state() }, async t => {
  await t.tap('Previous day');
  await t.add(); await t.type('450'); await t.tap('Add 450 calories');
  is(await t.day(), '1,550 calories under goal', 'past day');
  is((await t.saved()).days['2026-12-29'].foods.length, 1, 'saved to the 29th');
  await t.tap('Next day');
  is(await t.day(), '2,000 calories left today', 'today untouched');
  is(await t.page.getByRole('button', { name: 'Next day' }).isDisabled(), true, 'no future');
});

await journey('copy a meal and save a meal', { state: state({ '2026-12-29': { foods: [food('Oats', 'breakfast', 300), food('Milk', 'breakfast', 100)], burn: null, workouts: [] } }) }, async t => {
  await t.tap('Previous day');
  await t.tap(/^Breakfast, 400 calories/);
  await t.tap(/Copy to another day/, t.sheet());
  await t.page.getByLabel('Day', { exact: true }).fill(TODAY); await t.tick();
  await t.key().click(); await t.tick();
  is((await t.saved()).days[TODAY].foods.length, 2, 'copied');
  await t.tap(/^Breakfast, 400 calories/);
  await t.tap(/Save as a meal/, t.sheet());
  await t.page.getByLabel('Name', { exact: true }).fill('Porridge');
  await t.key().click(); await t.tick();
  await t.add();
  await t.tap(/^Add Porridge/, t.sheet());
  is((await t.saved()).days[TODAY].foods.length, 4, 'saved meal added');
});

await journey('macro goals', { state: evening() }, async t => {
  await t.tap('Settings'); await t.tap(/Macro goals/, t.sheet());
  await t.page.getByLabel('Protein, grams a day').fill('120');
  await t.key().click(); await t.tick();
  await t.tap('Done', t.sheet());
  is(await t.page.locator('.macros').innerText(), /40 of 120 g/, 'bar text');
});

await journey('count half of what was burned', { state: evening() }, async t => {
  await t.tap('Settings'); await t.tap(/Burned calories to count/, t.sheet());
  await t.sheet().getByRole('radio', { name: 'Half' }).click(); await t.tick();
  await t.tap('Done', t.sheet());
  is(await t.day(), '606 calories left today', '2000 - 1650 + 256');
});

const v2 = JSON.stringify({ app: 'Calorie Tracker', format: 'calorie-log-backup', version: 2, savedAt: '2026-11-01T10:00:00Z', settings: { goal: 1800, count: 1 }, days: { '2026-10-31': { foods: [{ id: 'a', meal: 'lunch', name: 'Old soup', serving: '1 bowl', qty: 1, kcal: 250, p: null, c: null, f: null, src: { type: 'typed', ref: '' }, t: 1 }], burn: null, workouts: [] } } });
await journey('restore a version 2 backup', { state: evening() }, async t => {
  await t.tap('Settings');
  const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.sheet().getByRole('button', { name: /Restore a backup/ }).click()]);
  await chooser.setFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(v2) });
  await t.tick();
  is(await t.sheet().innerText(), /holds 1 day/, 'says what is in it');
  await t.key().click(); await t.tick();
  const s = await t.saved();
  is(s.settings.goal, 1800, 'goal restored');
  is(s.days['2026-10-31'].foods[0].name, 'Old soup', 'day restored');
  is(s.settings.seenFirstRun, true, 'no first run again');
});

await journey('save a backup and a spreadsheet, then erase', { state: evening() }, async t => {
  await t.tap('Settings');
  let [download] = await Promise.all([t.page.waitForEvent('download'), t.sheet().getByRole('button', { name: /Save a backup/ }).click()]);
  is(download.suggestedFilename(), 'eat-sum-backup-2026-12-30.json', 'backup name');
  is(fs.readFileSync(await download.path(), 'utf8'), /Salmon, rice and broccoli/, 'backup holds the log');
  [download] = await Promise.all([t.page.waitForEvent('download'), t.sheet().getByRole('button', { name: /spreadsheet/ }).click()]);
  is(download.suggestedFilename(), /\.csv$/, 'csv name');
  await t.tap(/Erase everything/, t.sheet());
  is(await t.key().innerText(), 'Keep my log', 'safe choice on the key');
  await t.tap('Erase everything', t.sheet());
  await t.tap('Yes, erase everything', t.sheet());
  is(Object.keys((await t.saved()).days).length, 0, 'erased');
  is(await t.page.evaluate(() => localStorage.getItem('calorie-tracker-2-previous')), null, 'no old copy left');
});

await journey('a damaged log', { state: '{"version": 3, "days": ' }, async t => {
  is(await t.page.locator('.banner').innerText(), /couldn't be read/, 'says so');
  const [download] = await Promise.all([t.page.waitForEvent('download'), t.page.getByRole('button', { name: 'Save the old file' }).click()]);
  is(fs.readFileSync(await download.path(), 'utf8'), '{"version": 3, "days": ', 'old bytes kept');
});

await journey('brand search offline and online', { state: state() }, async t => {
  await t.page.route('https://search.openfoodfacts.org/**', r => r.abort('internetdisconnected'));
  await t.add(); await t.type('oat crunch');
  await t.tap(/Search brands online/, t.sheet());
  is(await t.sheet().innerText(), /needs the internet/, 'offline message');
  await t.page.unroute('https://search.openfoodfacts.org/**');
  await t.page.route('https://search.openfoodfacts.org/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hits: [{ code: '3017620422003', product_name: 'Oat Crunch', brands: ['Acme'], serving_size: '40 g', serving_quantity: 40, nutriments: { 'energy-kcal_100g': 450, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 18 } }] }) }));
  await t.tap('Try again', t.sheet());
  await t.tap(/Oat Crunch, Acme/, t.sheet());
  is(await t.key().innerText(), /Add 180 to/, '40 g of 450 per 100 g');
});

const product = { status: 1, product: { code: '3017620422003', product_name: 'Hazelnut spread', brands: 'Acme', serving_size: '15 g', serving_quantity: 15, nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 } } };
await journey('scan a barcode', { state: state(), init: `window.__nncPhone = { scan: () => ({ barcode: '3017620422003', symbology: 'ean13' }), getJson: () => (${JSON.stringify({ status: 200, json: product })}) };` }, async t => {
  await t.add(); await t.tap(/Scan a label or barcode/, t.sheet());
  await t.key().filter({ hasText: /Add 81/ }).waitFor();
  await t.key().click(); await t.tick();
  is((await t.saved()).days[TODAY].foods[0].name, /Hazelnut spread/, 'logged');
});

await journey('camera refused', { state: state(), init: "window.__nncPhone = { scan: () => ({ unavailable: 'denied' }) };" }, async t => {
  await t.add(); await t.tap(/Scan a label or barcode/, t.sheet());
  is(await t.sheet().innerText(), /camera is off/, 'says why');
  await t.tap(/Type the barcode number/, t.sheet());
  is(await t.sheet().innerText(), /Only this number is sent/, 'says what is sent');
});

await journey('scan a nutrition label', { state: state() }, async t => {
  await t.add();
  const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.sheet().getByRole('button', { name: /Scan a label or barcode/ }).click()]);
  await chooser.setFiles(path.join(root, 'fixtures/labels/us_label.png'));
  await t.key().filter({ hasText: /Add/ }).waitFor({ timeout: 90000 });
  // Anything the two readers did not agree on is confirmed by hand.
  const right = t.sheet().getByRole('button', { name: "It's right" });
  while (await right.count()) { await right.first().click(); await t.tick(); }
  is(await t.key().innerText(), /Add 230 to/, 'one serving');
  await t.page.getByLabel('Amount', { exact: true }).fill('2'); await t.tick();
  is(await t.key().innerText(), /Add 460 to/, 'two servings');
  await t.key().click(); await t.tick();
  is((await t.saved()).days[TODAY].foods[0].src.type, 'label', 'logged from the label');
});

// ---------- the reading screen, every question ----------
const dinner = () => one([food('Dinner', 'dinner', 1650)]);
const read = async (t, file) => {
  await t.burned(); await t.pick('fitness', file);
  await t.page.locator('dialog[open] .sum-line').waitFor({ timeout: 90000 }); await t.tick();
};
const settle = async t => {
  const right = t.sheet().getByRole('button', { name: "It's right" });
  while (await right.count()) { await right.first().click(); await t.tick(); }
};

await journey('screenshot from another day asks which day', { state: dinner() }, async t => {
  await read(t, 'dark_rings.png');
  is(await t.sheet().innerText(), /Which day is it for/, 'asks');
  await settle(t);
  is(await t.key().isDisabled(), true, 'waits for the answer');
  await t.tap('Today', t.sheet());
  is(await t.key().innerText(), /Subtract 512/, 'key');
  await t.key().click(); await t.tick();
  is(await t.day(), '862 calories left today', 'subtracted');
  await t.tap('Undo');
  is(await t.day(), '350 calories left today', 'undone');
  // The same picture again is pointed out.
  await read(t, 'dark_rings.png'); await settle(t); await t.tap('Today', t.sheet()); await t.key().click(); await t.tick();
  await read(t, 'dark_rings.png'); await t.tap('Today', t.sheet());
  is(await t.sheet().innerText(), /already added this picture/, 'same picture twice');
});

await journey('screenshot of one workout, and change the number', { state: dinner() }, async t => {
  await read(t, 'dark_workout_grid.png');
  is(await t.sheet().innerText(), /active, one workout/, 'caption follows the scope');
  is(await t.sheet().innerText(), /2,000 \+ 263 burned \u2212 1,650 eaten leaves 613\./, 'sum above the key');
  await settle(t);
  is(await t.key().innerText(), /Subtract 263/, 'key');
  await t.tap(/^Change 263/, t.sheet());
  await t.page.getByLabel('Calories as they should read').fill('300'); await t.tick();
  is(await t.key().innerText(), /Subtract 300/, 'corrected');
});

await journey('screenshot of a week is refused', { state: dinner() }, async t => {
  await read(t, 'dark_week_view.png');
  is(await t.sheet().innerText(), /week or a month/, 'warns');
  is(await t.key().isDisabled(), true, 'nothing to add');
});

await journey('screenshot in kJ', { state: dinner() }, async t => {
  await read(t, 'light_kj.png');
  await t.tap('My whole day', t.sheet());
  is(await t.sheet().innerText(), /kJ \u00f7 4\.184/, 'shows the conversion');
});

await journey('screenshot with no calories: type it', { state: dinner() }, async t => {
  await read(t, 'no_calories.png');
  is(await t.sheet().innerText(), /No calorie number was found/, 'says so');
  is(await t.key().isDisabled(), true, 'nothing to add');
});

await journey('screenshot of rows with a total', { state: dinner() }, async t => {
  await read(t, 'light_rows_total.png');
  is(await t.sheet().innerText(), /523/, 'active figure');
  is(await t.sheet().innerText(), /Total 2,?335[\s\S]*isn't subtracted/, 'total not subtracted');
});

await journey('Apple Health', { state: dinner(), init: "window.__nncPhone = { healthAvailable: () => ({ available: true }), healthRequest: () => ({ asked: true }), healthDay: () => ({ active: 400, resting: 1600, workouts: [] }) };" }, async t => {
  await t.burned(); await t.tap(/Apple Watch and Health/, t.sheet());
  is(await t.day(), '750 calories left today', 'subtracted');
  is(await t.sheet().innerText(), /400[\s\S]*Type a number|Active today, read at 6:30/, 'row shows the number');
});

await journey('progress: week, weight, delete and undo', { state: evening() }, async t => {
  await t.tap('Progress');
  is(await t.sheet().innerText(), /No weigh-ins yet/, 'empty');
  is(await t.sheet().innerText(), /Not enough to say yet/, 'no guess');
  await t.tap('Log weight', t.sheet());
  await t.page.getByLabel('Weight', { exact: true }).fill('180'); await t.tick();
  await t.key().click(); await t.tick();
  is(await t.sheet().innerText(), /180 lb/, 'listed');
  await t.tap(/^Delete the weigh-in/, t.sheet());
  is(Object.keys((await t.saved()).weights).length, 0, 'deleted');
  await t.tap('Undo');
  is(Object.keys((await t.saved()).weights).length, 1, 'back');
});

await journey('small print pages', { state: state() }, async t => {
  await t.tap('Settings');
  for (const [name, text] of [[/Where the numbers/, /USDA/], [/^Privacy/, /no account/], [/^Licenses/, /Open Font License/i], [/Apple Health/, /only reads/]]) {
    await t.tap(name, t.sheet()); await t.tick();
    is(await t.sheet().innerText(), text, String(name));
    await t.tap('Back', t.sheet());
  }
});

await journey('left open overnight', { state: evening(), now: '2026-12-30T23:59:00' }, async t => {
  await t.page.clock.fastForward('05:00'); await t.tick(31000);
  is(await t.day(), '2,000 calories left today', 'new day');
});

await journey('keyboard: escape closes a sheet and focus returns', { state: state() }, async t => {
  await t.tap('Settings');
  await t.page.keyboard.press('Escape'); await t.tick();
  await t.closed();
  is(await t.page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Settings', 'focus back');
});


// ---------- Apple Watch, through a pretend Health ----------
const health = `window.__health = { available: true, days: {}, asked: [], reads: [] };
window.__nncPhone = {
  healthAvailable: () => ({ available: window.__health.available }),
  healthRequest: a => { window.__health.asked.push(a); return { asked: true }; },
  healthDay: ({ day }) => { window.__health.reads.push(day); const d = window.__health.days[day] ?? window.__health.days.every ?? {}; return { active: null, resting: null, workouts: [], ...d }; },
};`;
const feed = (t, days) => t.page.evaluate(d => { window.__health.days = d; }, days);
const reads = t => t.page.evaluate(() => window.__health.reads.slice());
const back = async t => { await t.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await t.tick(); };
const on = (foods = [food('Lunch', 'lunch', 1650)], burn = null) => state({ [TODAY]: { foods, burn, workouts: [] } }, { health: { burn: true, weight: false } });

await journey('watch: first run offers it, and Use connects', { state: state({}, { seenFirstRun: false, goal: null }), init: health }, async t => {
  await feed(t, { every: { active: 320 } });
  for (const d of ['2', '0', '0', '0']) await t.tap(d);
  await t.tap('Use 2,000 a day');
  const text = await t.page.locator('dialog.firstrun').innerText();
  is(text, /Got an Apple Watch\?[\s\S]*It only reads/, 'second screen');
  await t.tap('Use Apple Health');
  is(await t.page.locator('dialog.firstrun').count(), 0, 'closed');
  is(await t.day(), '2,320 calories left today', 'read and added');
  is(await t.page.locator('.day .list').innerText(), /From Apple Health, 6:30 PM/, 'says where and when');
});
await journey('watch: not now', { state: state({}, { seenFirstRun: false, goal: null }), init: health }, async t => {
  await t.tap('Skip');
  await t.tap("I'll type it myself");
  is((await t.saved()).settings.health.burn, false, 'left off');
  is((await reads(t)).length, 0, 'nothing read');
});
await journey('watch: nothing comes back, as when refused', { state: on(), init: health }, async t => {
  is(await t.day(), '350 calories left today', 'nothing subtracted');
  is((await t.saved()).days[TODAY].burn, null, 'no zero saved');
  await t.burned();
  is(await t.sheet().innerText(), /Nothing from Apple Health yet\. Check that Eat Sum may read Active Energy/, 'says what to check');
  is(/\b0\b/.test(await t.sheet().innerText()), false, 'no 0 shown');
});
await journey('watch: the number rises during the day', { state: on(), init: health }, async t => {
  await feed(t, { [TODAY]: { active: 200 } }); await back(t);
  is(await t.day(), '550 calories left today', 'first reading');
  await feed(t, { [TODAY]: { active: 450, workouts: [{ name: 'Run', kcal: 300, start: '2026-12-30T07:00:00Z' }] } }); await back(t);
  is(await t.day(), '800 calories left today', 'second reading, workout inside it');
  is(await t.page.locator('.day .list').innerText(), /Already in the whole day/, 'workout listed as inside');
  await t.burned();
  is(await t.sheet().innerText(), /Active today, read at 6:30 PM[\s\S]*450|450[\s\S]*Active today/, 'row');
});
await journey('watch: a day with a screenshot number keeps it', { state: on([food('Lunch', 'lunch', 1650)], { active: val(500), total: null, resting: null }), init: health }, async t => {
  await feed(t, { [TODAY]: { active: 540 } }); await back(t);
  is(await t.day(), '850 calories left today', 'kept');
  await t.tap(/Apple Health says 540\. Use it instead/);
  is(await t.day(), '890 calories left today', 'used when asked');
  await t.tap('Undo');
  is(await t.day(), '850 calories left today', 'and undone');
});
await journey('watch: a typed total is not replaced', { state: on([food('Lunch', 'lunch', 1650)], { active: null, total: val(2300, 'typed'), resting: null }), init: health }, async t => {
  await feed(t, { [TODAY]: { active: 540, resting: 1500 } }); await back(t);
  const burn = (await t.saved()).days[TODAY].burn;
  is(JSON.stringify([burn.active, burn.resting]), '[null,null]', 'nothing filled beside it');
});
await journey('watch: past day, Progress and midnight', { state: on(), init: health, now: '2026-12-30T23:59:00' }, async t => {
  await feed(t, { '2026-12-29': { active: 250 }, '2026-12-31': { active: 40 } });
  await t.tap('Previous day');
  is((await t.saved()).days['2026-12-29'].burn.active.v, 250, 'past day read when shown');
  await t.tap('Next day');
  await t.tap('Progress');
  const asked = new Set(await reads(t));
  is(['24', '25', '26', '27', '28', '29', '30'].every(d => asked.has('2026-12-' + d)), true, 'seven days');
  await t.tap('Done', t.sheet());
  await t.page.clock.fastForward('05:00'); await t.tick(31000);
  is(await t.day(), '2,040 calories left today', 'new day read');
});
await journey('watch: turned off keeps numbers and reads no more', { state: on(), init: health }, async t => {
  await feed(t, { every: { active: 300 } }); await back(t);
  await t.tap('Settings'); await t.tap(/Apple Health/, t.sheet());
  await t.sheet().getByRole('switch', { name: /Burned calories/ }).click(); await t.tick();
  await t.tap('Done', t.sheet());
  const before = (await reads(t)).length;
  await feed(t, { every: { active: 900 } }); await back(t); await t.tap('Previous day'); await t.tap('Next day');
  is((await reads(t)).length, before, 'no new reads');
  is(await t.day(), '650 calories left today', 'number stays');
});
await journey('watch: work it out already knows', { state: state({}, { health: { burn: true, weight: false } }), init: health }, async t => {
  await t.tap('Settings'); await t.tap(/Daily goal/, t.sheet()); await t.tap(/Work it out for me/, t.sheet());
  is(await t.sheet().getByRole('radio', { name: /All my active/ }).getAttribute('aria-checked'), 'true', 'chosen');
});

// 2026-12-30 is a Wednesday.
await journey('a different goal by weekday', { state: state({ '2026-12-29': { foods: [food('Stew', 'dinner', 500)], burn: null, workouts: [] } }) }, async t => {
  await t.tap('Settings'); await t.tap(/Daily goal/, t.sheet()); await t.tap(/Different on some days/, t.sheet());
  await t.tap(/^Wednesday/, t.sheet());
  await t.page.getByLabel('Calories on Wednesdays').fill('900'); await t.tick();
  is(await t.key().isDisabled(), true, 'same lower limit');
  await t.page.getByLabel('Calories on Wednesdays').fill('2500'); await t.tick();
  await t.key().click(); await t.tick();
  is(await t.sheet().locator('.row.own').innerText(), /Wednesday\s+2,500/, 'own number bold');
  is(await t.sheet().locator('.row.normal').count(), 6, 'the others quiet');
  await t.tap('Done', t.sheet());
  is(await t.day(), '2,500 calories left today', 'Wednesday');
  await t.tap('Previous day');
  is(await t.day(), '1,500 calories under goal', 'Tuesday keeps the normal goal');
  await t.tap('Next day'); await t.tap('Progress');
  is(await t.sheet().innerText(), /1,500 left over the day you logged/, 'week sums by date');
  await t.tap('Done', t.sheet());
  await t.tap('Settings'); await t.tap(/Daily goal/, t.sheet()); await t.tap(/Different on some days/, t.sheet()); await t.tap(/^Wednesday/, t.sheet());
  await t.tap('Clear', t.sheet()); await t.tap('Done', t.sheet());
  is(await t.day(), '2,000 calories left today', 'cleared');
});

// ---------- tips, through a pretend store (the prices are made up here and nowhere else) ----------
const store = tips => `window.__shop = { result: 'done', bought: [], late: null };
window.__nncPhone = {
  tips: () => ${tips},
  tip: ({ id }) => { window.__shop.bought.push(id); return { result: window.__shop.result }; },
  onTipDone: fn => { window.__shop.late = fn; return () => { window.__shop.late = null; }; },
};`;
const three = "['banana', 'coffee', 'burrito'].map((k, i) => ({ id: 'com.tyrellpowe.nononsensecal.tip.' + k, price: ['A$1.49', 'A$4.49', 'A$11.99'][i] }))";
const openTips = async t => { await t.tap('Settings'); await t.tap(/^Tip sum/, t.sheet()); };
await journey('tips: prices, cancel, fail, thanks', { state: state(), init: store(three) }, async t => {
  await openTips(t);
  is(await t.sheet().innerText(), /A tip unlocks nothing[\s\S]*A coffee\s+A\$4\.49/, 'store prices');
  const choose = async result => { await t.page.evaluate(r => { window.__shop.result = r; }, result); await t.tap(/A coffee/, t.sheet()); return t.sheet().innerText(); };
  is(await choose('cancelled'), /A tip unlocks nothing/, 'cancel changes nothing');
  is(await choose('failed'), /didn't answer\. Nothing was charged/, 'failed');
  is(await choose('done'), /Thank you\. Really\./, 'thanks');
  is(await t.page.evaluate(() => window.__shop.bought.at(-1)), 'com.tyrellpowe.nononsensecal.tip.coffee', 'the right product');
});
await journey('tips: waiting for approval, then done', { state: state(), init: store(three) }, async t => {
  await openTips(t);
  await t.page.evaluate(() => { window.__shop.result = 'pending'; });
  await t.tap(/A banana/, t.sheet());
  is(await t.sheet().innerText(), /Waiting for approval\. Thank you already\./, 'pending');
  await t.page.evaluate(() => window.__shop.late({})); await t.tick();
  is(await t.sheet().innerText(), /Thank you\. Really\./, 'approved');
});
await journey('tips: loading', { state: state(), init: store('new Promise(() => {})') }, async t => {
  await openTips(t);
  is(await t.sheet().getByRole('button', { name: /A banana|A coffee|A burrito/ }).count(), 0, 'not tappable');
  is(await t.sheet().innerText(), /A burrito/, 'rows shown');
});
await journey('tips: the store does not answer', { state: state(), init: store('[]') }, async t => {
  await openTips(t);
  is(await t.sheet().innerText(), /isn't answering right now/, 'says so');
});

// ---------- a photo of food, with a pretend classifier ----------
const eye = labels => `window.__nncClassify = () => ({ labels: ${JSON.stringify(labels)} });
const pic = document.createElement('canvas'); pic.width = pic.height = 40;
window.__nncPhone = { takePhoto: () => ({ path: pic.toDataURL(), w: 40, h: 40 }) };`;
const snap = async t => { await t.add(); await t.tap(/^Photo of your food/, t.sheet()); await t.tap('Take a photo', t.sheet()); await t.page.locator('dialog[open] img.food ~ .row, dialog[open] img.food ~ .para').first().waitFor(); };
await journey('photo of food: five names at most, then a portion', { state: state(), init: eye(['banana', 'apple', 'bread', 'egg', 'cheese', 'rice', 'pizza'].map((id, i) => ({ id, c: 0.9 - i / 10 }))) }, async t => {
  await snap(t);
  is(await t.sheet().locator('.sheet-body .row').count(), 6, 'five foods and None of these');
  is((await t.saved()).days[TODAY]?.foods.length ?? 0, 0, 'nothing logged by itself');
  await t.sheet().locator('.sheet-body .row .hit').first().click(); await t.tick();
  await t.key().click(); await t.tick();
  const logged = (await t.saved()).days[TODAY].foods;
  is(logged[0].name, /Banana/i, 'the chosen food');
  is(JSON.stringify(await t.saved()).includes('data:image'), false, 'no picture kept');
});
await journey('photo of food: none of these', { state: state(), init: eye([{ id: 'banana', c: 0.8 }]) }, async t => {
  await snap(t); await t.tap(/None of these/, t.sheet());
  is(await t.sheet().locator('input.search').inputValue(), '', 'empty search');
});
await journey('photo of food: a word the list lacks', { state: state(), init: eye([{ id: 'sushi', c: 0.8 }]) }, async t => {
  await snap(t);
  is(await t.sheet().innerText(), /Looks like sushi\. It isn't in the list\./, 'says so');
  await t.page.getByLabel('Calories for Sushi').fill('350');
  await t.tap(/^Add Sushi/, t.sheet());
  is((await t.saved()).days[TODAY].foods[0].name, 'Sushi', 'typed with the name');
});
await journey('photo of food: a word the list lacks among foods it has', { state: state(), init: eye([{ id: 'salad', c: 0.8 }, { id: 'lettuce', c: 0.5 }, { id: 'tomato', c: 0.3 }, { id: 'sandwich', c: 0.2 }]) }, async t => {
  await snap(t);
  const text = await t.sheet().innerText();
  is(text, /Looks like salad\. It isn't in the list\./, 'says so');
  is(text, /Lettuce[\s\S]*Tomato[\s\S]*None of these/, 'and still offers the foods it has');
  is(await t.page.getByLabel(/^Calories for/).count(), 2, 'a field for each word the list lacks');
  await t.page.getByLabel('Calories for Salad').fill('410');
  await t.tap(/^Add Salad/, t.sheet());
  is((await t.saved()).days[TODAY].foods[0].kcal, 410, 'typed calories');
});
await journey('photo of food: nothing recognised', { state: state(), init: eye([{ id: 'table', c: 0.9 }]) }, async t => {
  await snap(t);
  is(await t.sheet().innerText(), /I can't tell what this is\./, 'says so');
  await t.tap('Search or type a number', t.sheet());
  is(await t.sheet().locator('input.search').count(), 1, 'back at the field');
});

await browser.close();
server.close();
console.log(`\n${passed} checks passed, ${failed.length} journeys failed${failed.length ? ': ' + failed.join('; ') : ''}`);
process.exit(failed.length ? 1 : 0);
