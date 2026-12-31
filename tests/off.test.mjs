// Open Food Facts handling against example replies in fixtures/off (see the _source in each). The live
// service is never contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lookupBarcode, searchBrands, itemFrom, searchWords, resetLimits, OFF_MESSAGES } from '../src/off.js';

const fixture = name => JSON.parse(fs.readFileSync(new URL(`../fixtures/off/${name}.json`, import.meta.url)));
const answer = (reply, asked = []) => async ({ url }) => { asked.push(url); return { status: reply.status, json: reply.json }; };
test.beforeEach(() => resetLimits());

test('a product by barcode: per serving, from the per-100 g figures', async () => {
  const asked = [];
  const r = await lookupBarcode('3017620422003', { getJson: answer(fixture('product-spread'), asked) });
  assert.equal(r.ok, true);
  const [it] = r.items;
  // 539 x 0.15 = 80.85; 6.3 x 0.15 = 0.945; 57.5 x 0.15 = 8.625; 30.9 x 0.15 = 4.635
  assert.deepEqual([it.name, it.brand, it.serving, it.grams, it.kcal, it.p, it.c, it.f, it.check], ['Nutella', 'Ferrero', '15g', 15, 81, 0.9, 8.6, 4.6, null]);
  assert.equal(it.per100.kcal, 539);
  assert.match(asked[0], /^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017620422003\?fields=[a-z_,]+$/);
});

test('not found, bad check digit, error page, no calories, time-out, offline', async () => {
  const r = async (reply, code = '4006381333931') => (await lookupBarcode(code, { getJson: answer(reply) })).reason;
  assert.equal(await r(fixture('product-not-found')), 'notFound');
  assert.equal(await r({ status: 200, json: { status: 0 } }), 'notFound');
  let called = 0;
  assert.equal((await lookupBarcode('4006381333930', { getJson: async () => { called++; } })).reason, 'badCode');
  assert.equal(called, 0);
  for (const reply of [{ status: 503, json: null }, { status: 200, json: null }, { status: 200, json: '<html>Sorry</html>' }, { status: 429, json: {} }]) assert.equal(await r(reply), 'busy');
  assert.equal(await r({ status: 200, json: { status: 1, product: { product_name: 'x', nutriments: { proteins_100g: 3 } } } }), 'noCalories');
  assert.equal(await r({ status: 200, json: { status: 1, product: { product_name: 'x' } } }), 'noCalories');
  assert.equal((await lookupBarcode('4006381333931', { getJson: () => new Promise(() => {}), timeout: 20 })).reason, 'busy');
  assert.equal((await lookupBarcode('4006381333931', { getJson: async () => { throw new Error('The Internet connection appears to be offline.'); } })).reason, 'offline');
});

test('odd products', () => {
  const item = p => itemFrom({ code: '1', product_name: 'x', ...p });
  // only per serving, no weight anywhere
  let it = item({ serving_size: '1 bar', nutriments: { 'energy-kcal_serving': '190', fat_serving: '7' } });
  assert.deepEqual([it.serving, it.grams, it.kcal, it.f, it.p, it.per100], ['1 serving (1 bar)', null, 190, 7, null, null]);
  // only per 100 g, no serving
  it = item({ nutriments: { 'energy-kcal_100g': 250 } });
  assert.deepEqual([it.serving, it.grams, it.kcal, it.p, it.c, it.f], ['100 g', 100, 250, null, null, null]);
  // kJ only, strings, comma decimals: 1046 / 4.184 = 250
  it = item({ nutriments: { 'energy-kj_100g': '1046', proteins_100g: '1,5' } });
  assert.deepEqual([it.kcal, it.p], [250, 1.5]);
  assert.match(it.note, /1046 kJ/);
  // serving weight only in the free text, in brackets
  it = item({ serving_size: '2 biscuits (25 g)', nutriments: { 'energy-kcal_100g': 480 } });
  assert.deepEqual([it.grams, it.kcal], [25, 120]);
  it = item({ serving_size: '1 can (33 cl)', nutriments: { 'energy-kcal_100g': 42, carbohydrates_100g: 10.6 } });
  assert.deepEqual([it.grams, it.unit, it.kcal], [330, 'ml', 139]);
  // nonsense values are missing, not zero
  assert.equal(item({ nutriments: { 'energy-kcal_100g': '' } }), null);
  assert.equal(item({ nutriments: { 'energy-kcal_100g': -5 } }), null);
  assert.equal(item({ nutriments: { 'energy-kcal_100g': 'about 90' } }), null);
  // zero is a real value
  assert.equal(item({ nutriments: { 'energy-kcal_100g': 0 } }).kcal, 0);
  // calories that don't fit the macros are flagged
  assert.match(item({ nutriments: { 'energy-kcal_100g': 50, fat_100g: 30 } }).check, /more than the calories/);
  assert.match(item({ nutriments: { 'energy-kcal_100g': 500, fat_100g: 1, carbohydrates_100g: 10, proteins_100g: 2 } }).check, /less than/);
  assert.match(item({ nutriments: { 'energy-kcal_100g': 2252 } }).check, /pure fat/);
  assert.match(item({ serving_quantity: 30, nutriments: { 'energy-kcal_100g': 400, 'energy-kcal_serving': 400 } }).check, /disagree/);
  // beer is not flagged for its alcohol
  assert.equal(item({ nutriments: { 'energy-kcal_100g': 43, proteins_100g: 0.5, carbohydrates_100g: 3.6, fat_100g: 0, alcohol_100g: 5 } }).check, null);
  // search hits carry brands as a list of tags
  assert.equal(item({ brands: ['xx:general-mills'], nutriments: { 'energy-kcal_100g': 1 } }).brand, 'General Mills');
});

test('brand search', async () => {
  const asked = [];
  const r = await searchBrands('nutella "B-ready"', { getJson: answer(fixture('search-hits'), asked) });
  assert.equal(r.ok, true);
  assert.deepEqual(r.items.map(i => [i.name, i.serving, i.kcal, i.check]), [['Granulated sugar', '100 g', 400, null], ['Tortellini pesto Rosso', '100 g', 310, null]]);
  assert.match(asked[0], /^https:\/\/search\.openfoodfacts\.org\/search\?q=nutella%20B%20ready&/);
  assert.equal(searchWords('a AND (b): c/d'), 'a and b c d');
  assert.equal((await searchBrands('zzz', { getJson: answer(fixture('search-empty')) })).reason, 'nothing');
  assert.equal((await searchBrands('zzz', { getJson: answer(fixture('search-error')) })).reason, 'busy');
  assert.equal((await searchBrands(' ', { getJson: answer(fixture('search-hits')) })).reason, 'empty');
  // entries without calories are never shown
  const none = { status: 200, json: { hits: [{ code: '2', product_name: 'y', nutriments: {} }, null, 'x'] } };
  assert.equal((await searchBrands('yy', { getJson: answer(none) })).message, OFF_MESSAGES.nothing);
});

test('the documented limits: 10 searches and 15 product reads a minute', async () => {
  let now = 0;
  resetLimits(() => now);
  const getJson = answer(fixture('search-hits'));
  for (let i = 0; i < 10; i++) assert.equal((await searchBrands('sugar', { getJson })).ok, true);
  assert.equal((await searchBrands('sugar', { getJson })).reason, 'tooFast');
  now = 60001;
  assert.equal((await searchBrands('sugar', { getJson })).ok, true);
  const read = answer(fixture('product-spread'));
  for (let i = 0; i < 15; i++) assert.equal((await lookupBarcode('3017620422003', { getJson: read })).ok, true);
  assert.equal((await lookupBarcode('3017620422003', { getJson: read })).reason, 'tooFast');
});
