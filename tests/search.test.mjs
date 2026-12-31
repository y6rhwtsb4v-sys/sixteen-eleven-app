import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as F from '../src/foods.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/generated/foods.json', import.meta.url)));
const index = F.buildIndex(data);
const byId = new Map(data.foods.map(f => [f[0], f]));
const top = q => F.search(index, q, 3);

test('all 8,789 foods with numeric values', () => {
  assert.equal(data.foods.length, 8789);
  for (const f of data.foods) for (const v of f.slice(4, 8)) assert.ok(Number.isFinite(v));
});
// The raw USDA files are not in this branch; without them there is nothing to compare against.
test('values match the raw file', { skip: !fs.existsSync(new URL('../data/usda-sr28/NUT_DATA.txt', import.meta.url)) && 'raw USDA files not present' }, () => {
  const banana = byId.get('09040');
  assert.equal(banana[1], 'Bananas, raw');
  const raw = fs.readFileSync(new URL('../data/usda-sr28/NUT_DATA.txt', import.meta.url), 'latin1');
  for (const [i, nut] of [[4, 208], [5, 203], [6, 204], [7, 205]]) {
    const line = raw.split('\n').find(l => l.startsWith(`~09040~^~${nut}~^`));
    assert.equal(banana[i], Number(line.split('^')[2]));
  }
});
test('every boosted id exists', () => { for (const id of F.BOOST) assert.ok(byId.has(id), id); });

const cases = {
  banana: f => f.id === '09040', egg: f => ['01123', '01129'].includes(f.id),
  'chicken breast': f => ['05064', '05747'].includes(f.id), 'white rice': f => /^Rice, white.*cooked/.test(f.name),
  oatmeal: f => /oats.*cooked with water/.test(f.name), apple: f => f.id === '09003',
  'peanut butter': f => /^Peanut butter, (smooth|chunk) style/.test(f.name), 'olive oil': f => f.id === '04053',
  'whole milk': f => f.id === '01077', salmon: f => /^Fish, salmon.*(raw|cooked)/.test(f.name),
  broccoli: f => ['11090', '11091'].includes(f.id), 'french fries': f => f.group === 'Fast Foods' && /french fried|french fries/.test(f.name),
};
for (const [q, ok] of Object.entries(cases)) {
  test(`search "${q}" ranks the everyday food in the top 3`, () => assert.ok(top(q).some(ok), top(q).map(f => f.id + ' ' + f.name).join(' | ')));
}
test('plurals and synonyms', () => {
  assert.equal(top('bananas')[0].id, '09040');
  assert.equal(top('eggs')[0].id, '01129'); // eggs are eaten cooked: the raw entry no longer leads
  assert.match(top('coke')[0].name, /cola/);
  assert.ok(top('prawns').some(f => /shrimp, .*cooked|shrimp, cooked/.test(f.name)));
  assert.equal(F.search(index, 'zzzzqq').length, 0);
  assert.equal(F.search(index, '').length, 0);
});
test('grams arithmetic', () => {
  const f = top('banana')[0];
  assert.equal(F.forGrams(f, 200).kcal, f.kcal * 2);
});

const everyday = {
  steak: /^Beef, top sirloin, steak/, corn: /^Corn, sweet, yellow/, 'fried chicken': /Fried Chicken, (Thigh|Breast)/, 'diet coke': /low calorie, cola/,
  toast: /^Bread, .*toasted/, 'almond milk': /^Beverages, almond milk/, pizza: /cheese topping/, taco: /taco with/, ham: /^Ham, sliced/,
  popcorn: /^Snacks, popcorn, (air|oil)/, cereal: /^Cereals ready-to-eat/, chips: /potato chips, plain/, 'cottage cheese': /^Cheese, cottage, (creamed, large|lowfat)/,
  salad: /Side Salad|Potato salad|tuna salad/i, 'apple pie': /^Pie, apple/, 'chicken wings': /[Ww]ing/, bagel: /^Bagels, plain/, 'soy milk': /^Soymilk/,
};
for (const [q, re] of Object.entries(everyday)) {
  test(`everyday search "${q}" gives the plain food first`, () => assert.match(top(q)[0]?.name ?? '(nothing)', re));
}
test('baby food and candy never lead', () => {
  for (const q of Object.keys(everyday)) assert.ok(!top(q).some(f => f.group === 'Baby Foods' || /^Candies/.test(f.name)), q);
});
test('foods USDA does not list give nothing', () => {
  for (const q of ['oat milk', 'latte']) assert.deepEqual(F.search(index, q), [], q);
});
