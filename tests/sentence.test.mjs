import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildIndex, normalPortion, foodById } from '../src/foods.js';
import { parseEntry, parseMeal, matchMeal } from '../src/sentence.js';
import { COMMON } from '../src/common-foods.js';
import { SENTENCES } from './sentence-list.mjs';

const idx = buildIndex(JSON.parse(fs.readFileSync(new URL('../src/generated/foods.json', import.meta.url))));
const match = s => matchMeal(parseMeal(s), idx);
const names = s => match(s).map(m => m.food?.name.split(',')[0] ?? null);

test('at least 120 sentences, all of them read and matched without an error', () => {
  assert.ok(SENTENCES.length >= 120);
  for (const s of SENTENCES) {
    const e = parseEntry(s);
    assert.notEqual(e.kind, 'empty', s);
    if (e.kind === 'number' || e.kind === 'named-number') continue;
    for (const m of match(s)) assert.ok(m.food === null || (m.grams > 0 && m.kcal >= 0), s);
  }
});

test('a number is calories, with or without a name', () => {
  assert.deepEqual(parseEntry('320'), { kind: 'number', kcal: 320 });
  assert.equal(parseEntry('320 burrito').kind, 'named-number');
  assert.equal(parseEntry('2 eggs').kind, 'food');
  assert.equal(parseEntry('150 g chicken breast').grams, 150);
});

test('meals come apart, dishes stay whole', () => {
  assert.equal(parseMeal('2 eggs, toast with butter and a coffee').length, 4);
  assert.equal(parseMeal('macaroni and cheese').length, 1);
  assert.deepEqual(names('eggs bacon and toast'), ['Egg', 'Pork', 'Bread']);
  assert.equal(match('2 eggs 2 bacon 1 toast coffee').length, 4);
  assert.equal(match('for breakfast i had two eggs and toast').length, 2);
});

test('plain words lead to plain foods and sensible portions', () => {
  assert.match(match('meatballs')[0].food.name, /Italian/);
  assert.match(match('3 strips of bacon')[0].food.name, /^Pork, cured, bacon/);
  assert.equal(match('3 strips of bacon')[0].qty, 3);
  assert.ok(match('2 cookies')[0].food);
  assert.ok(match('pepperoni')[0].grams < 40);
  assert.equal(match('cherry tomato')[0].grams, 17);
  assert.equal(match('a tomato')[0].grams, 123);
});

test('an amount that cannot be known is asked for', () => {
  for (const s of ['a bag of chips', 'a smoothie', 'a slice of sourdough']) assert.ok(match(s)[0].needsAmount, s);
  const milk = match('coffee with milk')[1];
  assert.ok(milk.needsAmount && milk.grams < 30);
});

test('nothing is offered where the list has nothing honest', () => {
  for (const s of ['sushi', 'a protein bar', 'guacamole']) assert.equal(match(s)[0].food, null, s);
});

test('every everyday word has its food and portion', () => {
  for (const c of COMMON) {
    const food = foodById(idx, c.id);
    assert.ok(food, c.phrases[0]);
    assert.ok(normalPortion(food).grams > 0, c.phrases[0]);
  }
});
