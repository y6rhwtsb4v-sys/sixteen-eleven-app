// Every screen and state, by name, for the layout checks and the review pictures.
import path from 'node:path';
import { state, food, val, evening, TODAY, root } from './ui-common.mjs';

const back = n => new Date(Date.parse('2026-12-30T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
export function month() {
  const days = evening().days;
  for (let i = 1; i < 30; i++) days[back(i)] = { foods: i === 3 ? [] : [food('Stew', 'dinner', 1800 + (i % 5) * 150)], burn: { active: val(200 + (i % 4) * 120), total: null, resting: null }, workouts: [] };
  const weights = {};
  for (let i = 0; i < 30; i += 3) weights[back(i)] = { kg: 82 + i * 0.04 + (i % 2) * 0.3, src: 'typed', t: i };
  return state(days, { macros: { p: 120, c: 220, f: 60 } }, { weights, meals: [{ id: 'm1', name: 'Usual breakfast', foods: [food('Oats', 'breakfast', 300), food('Milk', 'breakfast', 100)] }] });
}

const withDays = () => { const s = month(); s.settings.goalDays = { 0: 2400, 6: 2400 }; return s; };
const shop = result => `window.__nncPhone = { tips: () => ['banana', 'coffee', 'burrito'].map((k, i) => ({ id: 'com.tyrellpowe.nononsensecal.tip.' + k, price: ['$0.99', '$2.99', '$7.99'][i] })), tip: () => ({ result: '${result}' }) };`;
const camera = ids => `window.__nncClassify = () => ({ labels: ${JSON.stringify(ids.map((id, i) => ({ id, c: 0.9 - i / 10 })))} });
const pic = document.createElement('canvas'); pic.width = 400; pic.height = 300; const g = pic.getContext('2d'); g.fillStyle = '#c96'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#653'; g.beginPath(); g.arc(200, 150, 90, 0, 7); g.fill();
window.__nncPhone = { takePhoto: () => ({ path: pic.toDataURL(), w: 400, h: 300 }) };`;
const snap = async t => { await add(t); await t.sheetBtn(/^Photo of your food/); await t.sheetBtn('Take a photo'); await t.page.locator('dialog[open] img.food ~ .row, dialog[open] img.food ~ .para').first().waitFor(); };
const dinner = () => state({ [TODAY]: { foods: [food('Dinner', 'dinner', 1650)], burn: null, workouts: [] } });
const product = { status: 1, product: { code: '3017620422003', product_name: 'Hazelnut spread', brands: 'Acme', serving_size: '15 g', serving_quantity: 15, nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 } } };
const phone = `window.__nncPhone = { healthAvailable: () => ({ available: true }) };`;
const watch = active => `window.__nncPhone = { healthAvailable: () => ({ available: true }), healthRequest: () => ({ asked: true }), healthDay: () => ({ active: ${active}, resting: null, workouts: [] }) };`;
const connected = (burn = null) => state({ [TODAY]: { foods: [food('Dinner', 'dinner', 1650)], burn, workouts: [] } }, { health: { burn: true, weight: false } });

// steps: each gets { page, tick, btn(name), sheetBtn(name), search(text), pick(kind, file) }
const add = async t => t.btn('Food');
const typed = text => async t => { await add(t); await t.search(text); };
const settings = page => async t => { await t.btn('Settings'); if (page) await t.sheetBtn(page); };
const reading = file => async t => {
  await t.btn('Burned');
  await t.pick('fitness', file);
  await t.page.locator('dialog[open] .sum-line').waitFor({ timeout: 90000 });
};

export const SCREENS = [
  ['day-evening', { state: evening() }],
  ['day-full', { state: month() }],
  ['day-first-morning', { state: state() }],
  ['day-log-again', { state: state(Object.fromEntries([1, 2, 3].map(i => [back(i), { foods: [food('Oatmeal with milk', 'dinner', 320, '1 bowl'), food('Coffee with cream', 'dinner', 52, '1 cup')], burn: null, workouts: [] }]))) }],
  ['day-over', { state: state({ [TODAY]: { foods: [food('Big dinner', 'dinner', 2597)], burn: { active: val(512) }, workouts: [] } }) }],
  ['day-no-goal', { state: state(evening().days, { goal: null }) }],
  ['day-past', { state: month() }, t => t.btn('Previous day')],
  ['day-damaged', { state: '{"version": 3, "days": ' }],
  ['add-empty', { state: state() }, add],
  ['add-recents', { state: month() }, add],
  ['add-number', { state: state() }, typed('320 burrito')],
  ['add-search', { state: state() }, typed('egg scrambled')],
  ['add-nothing-found', { state: state() }, typed('zzqx')],
  ['portion', { state: state() }, async t => { await typed('banana')(t); await t.page.locator('dialog[open] .results .hit').first().click(); }],
  ['meal', { state: state() }, async t => { await typed('2 eggs, toast with butter and a coffee')(t); await t.sheetBtn(/^Look up/); await t.page.locator('dialog[open] .sheet-foot .key').waitFor(); }],
  ['burned', { state: dinner(), init: phone }, t => t.btn('Burned')],
  ['burned-watch-on', { state: connected(), init: watch(512) }, t => t.btn('Burned')],
  ['burned-watch-nothing', { state: connected(), init: watch(null) }, t => t.btn('Burned')],
  ['day-watch', { state: connected(), init: watch(512) }],
  ['day-watch-offer', { state: connected({ active: val(500), total: null, resting: null }), init: watch(540) }],
  ['first-run-watch', { state: state({}, { seenFirstRun: false, goal: null }), init: watch(512) }, async t => { await t.btn('Skip'); }],
  ['burned-type', { state: dinner() }, async t => { await t.btn('Burned'); await t.sheetBtn('Type a number'); }],
  ['right-rings', { state: dinner() }, reading('dark_rings.png')],
  ['right-workout', { state: dinner() }, reading('dark_workout_grid.png')],
  ['right-rows', { state: dinner() }, reading('light_rows_total.png')],
  ['right-week', { state: dinner() }, reading('dark_week_view.png')],
  ['right-kj', { state: dinner() }, reading('light_kj.png')],
  ['right-nothing', { state: dinner() }, reading('no_calories.png')],
  ['label-result', { state: state() }, async t => {
    await add(t);
    const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.sheetBtn(/Scan a label or barcode/)]);
    await chooser.setFiles(path.join(root, 'fixtures/labels/us_label.png'));
    await t.page.locator('dialog[open] .sheet-foot .key').filter({ hasText: /Add/ }).waitFor({ timeout: 90000 });
  }],
  ['barcode', { state: state(), init: `window.__nncPhone = { scan: () => ({ barcode: '3017620422003' }), getJson: () => (${JSON.stringify({ status: 200, json: product })}) };` }, async t => { await add(t); await t.sheetBtn(/Scan a label or barcode/); }],
  ['camera-off', { state: state(), init: "window.__nncPhone = { scan: () => ({ unavailable: 'denied' }) };" }, async t => { await add(t); await t.sheetBtn(/Scan a label or barcode/); }],
  ['edit-food', { state: evening() }, t => t.btn(/^Chicken salad/)],
  ['meal-actions', { state: evening() }, t => t.btn(/^Lunch,/)],
  ['first-run', { state: state({}, { seenFirstRun: false, goal: null }) }],
  ['first-run-typed', { state: state({}, { seenFirstRun: false, goal: null }) }, async t => { for (const d of ['2', '0', '0', '0']) await t.btn(d); }],
  ['work-it-out', { state: state({}, { seenFirstRun: false, goal: null }) }, t => t.btn('Work it out for me')],
  ['progress', { state: month() }, t => t.btn('Progress')],
  ['progress-empty', { state: state() }, t => t.btn('Progress')],
  ['log-weight', { state: month() }, async t => { await t.btn('Progress'); await t.sheetBtn('Log weight'); }],
  ['settings', { state: month() }, settings()],
  ['goal', { state: month() }, settings(/Daily goal/)],
  ['macro-goals', { state: month() }, settings(/Macro goals/)],
  ['burned-count', { state: month() }, settings(/Burned calories to count/)],
  ['apple-health', { state: month() }, settings(/Apple Health/)],
  ['erase', { state: month() }, settings(/Erase everything/)],
  ['sources', { state: month() }, settings(/Where the numbers come from/)],
  ['privacy', { state: month() }, settings(/^Privacy/)],
  ['goal-by-day', { state: month() }, async t => { await settings(/Daily goal/)(t); await t.sheetBtn(/Different on some days/); }],
  ['goal-by-day-set', { state: withDays() }, async t => { await settings(/Daily goal/)(t); await t.sheetBtn(/Different on some days/); }],
  ['goal-one-day', { state: withDays() }, async t => { await settings(/Daily goal/)(t); await t.sheetBtn(/Different on some days/); await t.sheetBtn(/^Saturday/); }],
  ['tip', { state: month(), init: shop('done') }, settings(/^Tip sum/)],
  ['tip-thanks', { state: month(), init: shop('done') }, async t => { await settings(/^Tip sum/)(t); await t.sheetBtn(/A coffee/); }],
  ['tip-no-store', { state: month() }, settings(/^Tip sum/)],
  ['food-photo', { state: state(), init: camera(['banana', 'apple', 'bread', 'egg', 'cheese', 'rice']) }, snap],
  ['food-photo-none', { state: state(), init: camera(['table']) }, snap],
  ['food-photo-unlisted', { state: state(), init: camera(['sushi']) }, snap],
  ['licences', { state: month() }, settings(/^Licenses/)],
];

export function tools(page) {
  const tick = async (ms = 700) => { await page.clock.runFor(ms); await page.waitForTimeout(350); };
  return {
    page, tick,
    btn: async name => { await page.getByRole('button', { name, exact: typeof name === 'string' }).first().click(); await tick(); },
    sheetBtn: async name => { await page.locator('dialog.sheet[open]').last().getByRole('button', { name, exact: typeof name === 'string' }).first().click(); await tick(); },
    search: async text => { await page.locator('dialog[open] input.search').fill(text); await tick(); },
    pick: async (kind, file) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog[open] .sheet-foot .key').click()]);
      await chooser.setFiles(path.join(root, 'fixtures', kind, file));
    },
  };
}
