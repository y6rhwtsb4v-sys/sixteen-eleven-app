// Writes src/generated/foods.json from the raw USDA SR28 files. Every value is copied, none typed by hand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(root, 'data/usda-sr28', name), 'latin1').split(/\r?\n/).filter(Boolean)
  .map(line => line.split('^').map(x => (x.startsWith('~') ? x.slice(1, -1) : x)));
const number = (s, where) => { const n = Number(s); if (s === '' || !Number.isFinite(n)) throw new Error('bad number in ' + where); return n; };

const groups = read('FD_GROUP.txt');
const groupIndex = new Map(groups.map((g, i) => [g[0], i]));
const WANT = { 208: 0, 203: 1, 204: 2, 205: 3 };
const nutrients = new Map();
for (const r of read('NUT_DATA.txt')) {
  const slot = WANT[r[1]];
  if (slot === undefined) continue;
  if (!nutrients.has(r[0])) nutrients.set(r[0], [null, null, null, null]);
  nutrients.get(r[0])[slot] = number(r[2], 'NUT_DATA ' + r[0]);
}
const portions = new Map();
for (const r of read('WEIGHT.txt')) {
  if (!portions.has(r[0])) portions.set(r[0], []);
  portions.get(r[0]).push([number(r[2], 'WEIGHT ' + r[0]), r[3], number(r[4], 'WEIGHT ' + r[0])]);
}
const foods = read('FOOD_DES.txt').map(r => {
  const n = nutrients.get(r[0]);
  if (!n || n.some(v => v === null)) throw new Error('missing nutrient for ' + r[0]);
  // [id, description, common name, group, kcal, protein, fat, carbohydrate, portions] per 100 g
  return [r[0], r[2], r[4], groupIndex.get(r[1]), ...n, portions.get(r[0]) || []];
});
const out = { source: 'USDA National Nutrient Database for Standard Reference, Release 28', groups: groups.map(g => g[1]), foods };
fs.mkdirSync(path.join(root, 'src/generated'), { recursive: true });
const json = JSON.stringify(out);
fs.writeFileSync(path.join(root, 'src/generated/foods.json'), json);
console.log(`foods.json: ${foods.length} foods, ${(json.length / 1e6).toFixed(2)} MB`);
