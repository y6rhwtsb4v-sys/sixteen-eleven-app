import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildIndex } from '../src/foods.js';
import { suggestFoods } from '../src/photo.js';

const idx = buildIndex(JSON.parse(fs.readFileSync(new URL('../src/generated/foods.json', import.meta.url))));

test('suggestions are foods from the list, most likely first', () => {
  const got = suggestFoods([{ id: 'banana', c: 0.4 }, { id: 'apple', c: 0.9 }, { id: 'fruit', c: 0.99 }, { id: 'screenshot', c: 0.5 }], idx);
  assert.deepEqual(got.map(g => g.name), ['Apple', 'Banana']);
  assert.ok(got.every(g => g.foods.length && g.foods.every(f => f.name)));
});

test('hardly-there labels and nothing at all give nothing', () => {
  assert.deepEqual(suggestFoods([{ id: 'apple', c: 0.001 }], idx), []);
  assert.deepEqual(suggestFoods([], idx), []);
  assert.deepEqual(suggestFoods(null, idx), []);
});
