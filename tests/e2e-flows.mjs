// Other screens in the built file: a plain "Calories" figure on a whole day, a total on its own,
// the status word, a label scan, and backup and restore.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { root, chromium } from './harness.mjs';

const file = pathToFileURL(path.join(root, 'dist/Calorie Tracker.html')).href;
const step = t => console.log('ok  ' + t);
const browser = await chromium.launch();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-flows-'));

// a made-up screenshot of a whole day whose only calorie figure is just "Calories"
const shot = await browser.newPage({ viewport: { width: 390, height: 500 }, deviceScaleFactor: 3 });
await shot.setContent('<body style="font:20px sans-serif;padding:24px"><h2>Today</h2><p>Steps<br><b style="font-size:34px">8,412</b></p><p>Calories<br><b style="font-size:40px">2,140</b></p><p>Floors<br><b>12</b></p>');
const plain = path.join(tmp, 'plain.png');
await shot.screenshot({ path: plain });
await shot.close();

const context = await browser.newContext({ viewport: { width: 390, height: 844 }, offline: true, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
await page.goto(file);
const open = async image => {
  await page.locator('.bottom [data-act="fitness"]').click();
  await page.locator('#fitness-body input[type="file"]').setInputFiles(image);
  await page.locator('#fitness-body .footer .btn.primary').waitFor({ timeout: 120000 });
};
const add = page.locator('#fitness-body .footer .btn.primary');
const pill = () => page.locator('#label .pill').innerText();

assert.equal(await pill(), 'No food logged');
await page.locator('[data-act="settings"]').first().click();
await page.getByLabel('Daily calorie goal').fill('2000');
await page.getByRole('button', { name: 'Save goal' }).click();

await open(plain);
assert.match(await page.locator('#fitness-body').innerText(), /Is this your active calories, or everything you burned\?/);
assert.equal(await add.isDisabled(), true);
step('plain "Calories" on a whole day: asks which it is, Add stays off');
await page.getByRole('button', { name: 'Everything I burned' }).click();
assert.equal(await add.isDisabled(), false);
const live = await page.locator('#fitness-body .footer').innerText();
assert.match(live, /You burned 2,140 in total and have eaten 0\. That's 2,140 more burned than eaten\./);
assert.match(live, /What you can eat stays at 2,000\./);
step('answered "everything": compares it with food, does not add it to what you can eat');
await page.getByRole('button', { name: 'Show the whole image' }).click();
await page.getByRole('button', { name: 'Show less' }).waitFor();
await add.click();
await page.locator('#dlg-fitness').waitFor({ state: 'hidden' });
assert.equal(await pill(), 'No food logged');
step('a burned number and no food: "No food logged"');

const typeFood = async (name, calories) => {
  await page.locator('.bottom [data-act="food"]').click();
  await page.getByRole('tab', { name: 'Type it in' }).click();
  await page.getByLabel('Food', { exact: true }).fill(name);
  await page.getByLabel('Calories per serving').fill(String(calories));
  await page.locator('#food-body').getByRole('button', { name: 'Add', exact: true }).click();
};
await typeFood('Apple', 105);
assert.equal(await pill(), 'On track');
await page.getByRole('button', { name: 'Previous day' }).click();
assert.equal(await pill(), 'No food logged');
await typeFood('Apple', 105);
assert.equal(await pill(), 'Under goal');
assert.equal(await page.locator('#label .pill').getAttribute('class'), 'pill none');
await typeFood('Feast', 3000);
assert.equal(await pill(), 'Over goal');
step('status word: today "On track"; past day "No food logged", then neutral "Under goal", then "Over goal"');

await page.getByRole('button', { name: 'Back to today' }).click();
await page.locator('.bottom [data-act="food"]').click();
await page.getByRole('tab', { name: 'Scan label' }).click();
await page.locator('#food-body input[type="file"]').setInputFiles(path.join(root, 'fixtures/labels/us_label.png'));
await page.locator('#food-body .labelfields').waitFor({ timeout: 120000 });
await page.getByLabel('Food name').fill('Cereal');
await page.locator('#food-body').getByRole('button', { name: 'Add', exact: true }).click();
assert.match(await page.locator('#meals').innerText(), /Cereal/);
step('scanned us_label.png and added it');

const read = () => page.evaluate(() => localStorage.getItem('calorie-tracker-2'));
const saved = JSON.parse(await read());
await page.locator('[data-act="settings"]').first().click();
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()]);
const backup = path.join(tmp, 'backup.json');
await download.saveAs(backup);
await page.getByRole('button', { name: 'Erase everything' }).click();
await page.getByRole('button', { name: 'Yes, erase everything' }).click();
assert.deepEqual(JSON.parse(await read()).days, {});
await page.locator('#restore-file').setInputFiles(backup);
await page.getByRole('button', { name: 'Replace with backup' }).waitFor();
assert.match(await page.locator('#settings-body').innerText(), /This backup holds 2 days/);
await page.getByRole('button', { name: 'Replace with backup' }).click();
assert.deepEqual(JSON.parse(await read()).days, saved.days);
step('backup, erase, restore: the same 2 days come back');

// editing, typing burned figures, recent foods, CSV, weekly view, several images, drop
const today = async () => JSON.parse(await read()).days['2026-12-30'];
await page.locator('#settings-close').click();
await page.locator('#burned').getByRole('button', { name: 'Type it in' }).click();
await page.getByLabel('What is it?').selectOption('workout');
await page.getByLabel('Calories', { exact: true }).fill('1000');
await page.getByLabel('Unit').selectOption('kJ');
assert.match(await page.locator('#edit-body').innerText(), /1000 kJ ÷ 4\.184 = 239 cal/);
await page.getByRole('button', { name: 'Save', exact: true }).click();
assert.equal((await today()).workouts.at(-1).v, 239);
await page.locator('#burned .row', { hasText: 'Workout' }).last().click();
await page.getByLabel('Calories', { exact: true }).fill('250');
await page.getByRole('button', { name: 'Save', exact: true }).click();
assert.deepEqual([(await today()).workouts.at(-1).v, (await today()).workouts.at(-1).edited], [250, true]);
step('typed a workout in kJ (239 cal), then edited it (marked edited)');
await page.locator('#burned').getByRole('button', { name: 'Type it in' }).click();
await page.getByLabel('What is it?').selectOption('active');
await page.getByLabel('Calories', { exact: true }).fill('500');
await page.getByRole('button', { name: 'Save', exact: true }).click();
const burnedLine = () => page.locator('#label .line', { hasText: 'Burned' }).innerText();
assert.match(await burnedLine(), /500/);
await page.getByRole('switch', { name: 'Count it separately' }).last().check();
assert.match(await burnedLine(), /750/);
step('whole-day active replaces workouts; "Count it separately" adds one back (750)');

const food = page.locator('#meals .row', { hasText: 'Cereal' });
await food.click();
await page.getByLabel('Servings').fill('2');
await page.getByRole('button', { name: 'Save', exact: true }).click();
assert.match(await food.innerText(), /460/);
await food.click();
await page.getByRole('button', { name: 'Delete' }).click();
assert.equal(await food.count(), 0);
step('edited a food to 2 servings (460), then deleted it');

await page.locator('.bottom [data-act="food"]').click();
await page.locator('#food-body .results button', { hasText: 'Apple' }).first().click();
await page.locator('#food-body').getByRole('button', { name: 'Add', exact: true }).click();
assert.match(await page.locator('#meals').innerText(), /Apple/);
step('added again from recent foods');

await page.locator('[data-act="settings"]').first().click();
const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as spreadsheet (CSV)' }).click()]);
const csvFile = path.join(tmp, 'log.csv');
await csv.saveAs(csvFile);
assert.ok(fs.readFileSync(csvFile, 'utf8').split('\n').length > 2);
await page.locator('#settings-close').click();
step('spreadsheet file downloads');

await open(path.join(root, 'fixtures/fitness/dark_week_view.png'));
assert.match(await page.locator('#fitness-body').innerText(), /weekly or monthly view/);
assert.equal(await page.locator('#fitness-body .reading input[type="checkbox"]:checked').count(), 0);
assert.match(await page.locator('#fitness-body .daybox').innerText(), /No single date/);
assert.equal(await add.isDisabled(), true);
await page.locator('#fitness-close').click();
step('weekly view: warned, nothing ticked, no date taken from the range');

await open([plain, path.join(root, 'fixtures/fitness/light_burned_big.png')]);
assert.match(await page.locator('#fitness-body').innerText(), /Image 1 of 2/);
await page.getByRole('button', { name: 'Skip this image' }).click();
await page.getByText('Image 2 of 2').waitFor();
await add.waitFor({ timeout: 120000 });
await page.locator('#fitness-close').click();
step('two images at once: one after the other');

const data = fs.readFileSync(path.join(root, 'fixtures/fitness/light_burned_big.png')).toString('base64');
for (const type of ['drop', 'paste']) {
  await page.evaluate(([b64, type]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'a.png', { type: 'image/png' }));
    document.dispatchEvent(type === 'drop' ? new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }) : new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [data, type]);
  await add.waitFor({ timeout: 30000 }).catch(async e => { console.log(type, await page.evaluate(() => [document.querySelector('#dlg-fitness').open, document.querySelector('#fitness-body').innerText, [...document.querySelectorAll('dialog[open]')].map(d => d.id)])); throw e; });
  assert.equal(await page.locator('#fitness-body .reading input[inputmode]').first().inputValue(), '2,345');
  await page.locator('#fitness-close').click();
}
step('a dropped and a pasted image are read');

assert.deepEqual(errors, []);
await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS e2e-flows');
