// How often the right food is among the suggestions. fixtures/photo/classifier-results.json holds only the
// names and scores Apple's classifier gave on a Mac for about 40 pictures of each kind (Food-101 pizza,
// steak and sushi; fruit and vegetables from GroceryStoreDataset). Usage: node tests/photo.mjs
import fs from 'node:fs';
import { buildIndex } from '../src/foods.js';
import { suggestFoods } from '../src/photo.js';

const idx = buildIndex(JSON.parse(fs.readFileSync(new URL('../src/generated/foods.json', import.meta.url))));
const RIGHT = {
  pizza: ['Pizza'], steak: ['Steak', 'Beef'], sushi: ['Sushi'], Apple: ['Apple'], Banana: ['Banana'], Orange: ['Orange'], Pear: ['Pear'],
  Kiwi: ['Kiwi'], Melon: ['Melon', 'Cantaloupe', 'Honeydew', 'Watermelon'], Avocado: ['Avocado'], Lemon: ['Lemon'], Tomato: ['Tomato'],
  Potato: ['Potato'], Pepper: ['Bell pepper', 'Jalapeno', 'Hot pepper'], Carrots: ['Carrots'],
};
const rows = JSON.parse(fs.readFileSync(new URL('../fixtures/photo/classifier-results.json', import.meta.url)));
const sum = { n: 0, three: 0, five: 0, none: 0 };
console.log('kind      pictures  first 3  first 5  nothing suggested');
for (const [cls, right] of Object.entries(RIGHT)) {
  const got = rows.filter(r => r.cls === cls).map(r => suggestFoods(r.labels, idx).map(g => g.name));
  const hit = k => got.filter(names => names.slice(0, k).some(n => right.includes(n))).length;
  const s = { n: got.length, three: hit(3), five: hit(5), none: got.filter(x => !x.length).length };
  for (const k of Object.keys(sum)) sum[k] += s[k];
  console.log(`${cls.padEnd(10)}${String(s.n).padStart(8)}${String(s.three).padStart(9)}${String(s.five).padStart(9)}${String(s.none).padStart(12)}`);
}
console.log(`all       ${String(sum.n).padStart(8)}${String(sum.three).padStart(9)}${String(sum.five).padStart(9)}${String(sum.none).padStart(12)}`);
console.log(`first 3: ${(100 * sum.three / sum.n).toFixed(1)}%   first 5: ${(100 * sum.five / sum.n).toFixed(1)}%`);
