// The built single file, opened from disk with no network, used the way a person would.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { root, chromium } from './harness.mjs';

const file = pathToFileURL(path.join(root, 'dist/Calorie Tracker.html')).href;
const fixture = name => path.join(root, 'fixtures/fitness', name);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-profile-'));
const requests = [], problems = [];
const launch = async () => {
  const context = await chromium.launchPersistentContext(profile, { offline: true, viewport: { width: 390, height: 844 } });
  context.on('request', r => requests.push(r.url()));
  const page = context.pages()[0] || await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  return { context, page };
};
const step = text => console.log('ok  ' + text);
const text = (page, sel) => page.locator(sel).innerText();
const number = s => Number(s.replace(/[^\d-]/g, ''));

let { context, page } = await launch();
await page.goto(file);
assert.match(await text(page, '#label'), /Set a goal|Goal/i);
assert.doesNotMatch(await text(page, '#label'), /\b2,?000\b/);
step('opens from disk with nothing filled in');

await page.locator('[data-act="settings"]').first().click();
await page.getByLabel('Daily calorie goal').fill('2000');
await page.getByRole('button', { name: 'Save goal' }).click();
assert.match(await text(page, '#label'), /2,000/);
step('goal set to 2,000');

await page.locator('.bottom [data-act="food"]').click();
await page.getByLabel('Food', { exact: true }).fill('banana');
await page.locator('#food-body .results button').first().click();
const picked = await text(page, '#food-body h3');
assert.match(picked, /banana/i);
const addLine = number((await text(page, '#food-body .live')).split('\n')[0]);
assert.ok(addLine > 0);
await page.locator('#food-body').getByRole('button', { name: 'Add', exact: true }).click();
assert.match(await text(page, '#meals'), /banana/i);
step(`added USDA food "${picked}" at ${addLine} calories`);

// whole-day screenshot (dated yesterday)
await page.locator('.bottom [data-act="fitness"]').click();
await page.locator('#fitness-body input[type="file"]').setInputFiles(fixture('dark_rings.png'));
await page.locator('#fitness-body .summary .live').waitFor({ timeout: 120000 });
const values = await page.locator('#fitness-body .reading').evaluateAll(lis => lis.map(li => ({
  value: li.querySelector('input[inputmode]').value, kind: li.querySelectorAll('select')[1].value,
  ticked: li.querySelector('input[type="checkbox"]').checked, badge: li.querySelector('.badge').textContent,
})));
console.log('    read:', JSON.stringify(values));
const got = Object.fromEntries(values.filter(v => v.ticked).map(v => [v.kind, v.value]));
assert.equal(got.active?.replace(/,/g, ''), '512');
assert.equal(got.total?.replace(/,/g, ''), '2134');
const addButton = page.locator('#fitness-body .footer .btn.primary');
assert.equal(await addButton.innerText(), 'Add to Tue, Dec 29');
assert.match(await text(page, '#fitness-body .daybox'), /Found on the image/);
await addButton.click();
await page.locator('#dlg-fitness').waitFor({ state: 'hidden' });
const yesterday = await text(page, '#label');
assert.match(yesterday, /December 29/);
assert.match(yesterday, /512/);
assert.match(yesterday, /2,134/);
assert.match(yesterday, /2,512|2,000/);
step('read dark_rings.png: 512 active and 2,134 total, added to Tue, Dec 29, numbers on the day label');

// a workout on the same day must not be counted on top of the whole-day figure
await page.locator('.bottom [data-act="fitness"]').click();
await page.locator('#fitness-body input[type="file"]').setInputFiles(fixture('dark_workout_grid.png'));
await page.locator('#fitness-body .summary').waitFor({ timeout: 120000 });
await page.getByRole('radio', { name: 'One workout' }).check();
const workoutSummary = await text(page, '#fitness-body .summary');
assert.match(workoutSummary, /already inside your whole-day number/);
assert.match(await addButton.innerText(), /Dec 29/);
await addButton.click();
await page.locator('#dlg-fitness').waitFor({ state: 'hidden' });
const after = await text(page, '#label');
assert.match(await text(page, '#burned'), /263/);
assert.match(await text(page, '#burned'), /Already in your whole-day number/);
assert.match(after, /512/);
assert.doesNotMatch(after, /\b775\b/);
step('added dark_workout_grid.png (263) to the same day; burned stays 512, not 775');

await context.close();
({ context, page } = await launch());
await page.goto(file);
await page.getByRole('button', { name: 'Previous day' }).click();
assert.match(await text(page, '#label'), /December 29/);
assert.match(await text(page, '#label'), /512/);
assert.match(await text(page, '#burned'), /263/);
await page.getByRole('button', { name: 'Back to today' }).first().click();
assert.match(await text(page, '#meals'), /banana/i);
step('closed and reopened: goal, food, burned figures are still there');
await context.close();
fs.rmSync(profile, { recursive: true, force: true });

const network = requests.filter(u => !/^(file|data|blob):/.test(u));
console.log(`requests seen: ${requests.length}, over the network: ${network.length}`, network);
console.log('console errors and warnings:', problems);
assert.equal(network.length, 0);
assert.equal(problems.filter(p => /page error|Content Security|Refused/i.test(p)).length, 0);
console.log('PASS e2e-single');
