// Barcode screen against a made-up Open Food Facts reply. The live service is never contacted.
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { root, chromium } from './harness.mjs';

const file = pathToFileURL(path.join(root, 'dist/Calorie Tracker.html')).href;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const asked = [];
const product = nutriments => ({ status: 1, product: { product_name: 'Test spread', brands: 'Testco', serving_size: '15 g', serving_quantity: 15, nutriments } });
const replies = {
  '3017624010701': [200, product({ 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 })],
  '049000028904': [404, { status: 0, status_verbose: 'product not found' }],
  '96385074': [200, product({ energy_100g: 2255 })],
  '4006381333931': [200, product({ proteins_100g: 1 })],
};
await context.route(/^https?:/, route => {
  const req = route.request(), url = new URL(req.url());
  asked.push({ method: req.method(), url: req.url(), body: req.postData(), headers: req.headers() });
  const [status, body] = replies[url.pathname.split('/').pop()] || [500, {}];
  route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
});
const page = await context.newPage();
page.on('pageerror', e => { throw e; });
await page.goto(file);
await page.locator('.bottom [data-act="food"]').click();
await page.getByRole('tab', { name: 'Barcode' }).click();
const digits = page.getByLabel('Barcode number');
const lookUp = async code => { await digits.fill(code); await page.getByRole('button', { name: 'Look it up' }).click(); };
const body = () => page.locator('#food-body').innerText();
const see = async re => { await page.locator('#food-body').getByText(re).first().waitFor({ timeout: 20000 }); };
const step = t => console.log('ok  ' + t);

assert.equal(asked.length, 0);
await page.locator('#food-body input[type="file"]').setInputFiles(path.join(root, 'fixtures/barcodes/3017624010701_photo.jpg'));
await page.waitForFunction(() => document.querySelector('#food-body input[inputmode="numeric"]')?.value === '3017624010701', null, { timeout: 60000 });
assert.equal(asked.length, 0);
step('bars read from the photo; nothing sent yet');

await lookUp('3017624010702');
await see(/doesn't check out/);
assert.equal(asked.length, 0);
step('wrong check digit: refused without sending');

await lookUp('3017624010701');
await see(/Per 100 g: 539 calories/);
assert.match(await body(), /entered by volunteers/);
assert.match(await page.locator('#food-body .live').innerText(), /^81 calories/); // 539 × 15 g
step('found: shows per 100 g, the credit, and 81 calories for one 15 g serving');
const gets = asked.filter(a => a.method === 'GET');
assert.equal(gets.length, 1);
assert.match(gets[0].url, /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017624010701\?fields=[a-z_,]+$/);
assert.equal(gets[0].body, null);
assert.equal(gets[0].headers['cookie'], undefined);
step('one request, carrying only the barcode: ' + gets[0].url);
await page.locator('#food-body').getByRole('button', { name: 'Add', exact: true }).click();
assert.match(await page.locator('#meals').innerText(), /Test spread/);
step('added to the log');

await page.locator('.bottom [data-act="food"]').click();
await page.getByRole('tab', { name: 'Barcode' }).click();
await lookUp('049000028904');
await see(/isn't in Open Food Facts/);
step('not found');
await lookUp('96385074');
await see(/Per 100 g: 539 calories/);
assert.match(await body(), /kJ/);
step('kilojoules only: converted (2,255 kJ = 539), and says so');
await lookUp('4006381333931');
await see(/has no calories for this product/);
step('no calories');

const before = asked.length;
await context.setOffline(true);
await lookUp('5449000000996');
await see(/needs the internet/);
assert.equal(asked.length, before);
step('offline: says so, sends nothing');
await browser.close();
console.log('PASS barcode');
