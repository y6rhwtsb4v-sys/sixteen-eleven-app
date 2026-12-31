// What was typed or dictated: a number, a food, or a whole meal. Fixed rules only; nothing is guessed.
// A weight or a calorie figure is only ever the person's own or USDA's. Where an amount can't be worked
// out from those, needsAmount says so and the normal portion is shown to start from.
import { COMMON } from './common-foods.js';
import { search, stem, tokens, phraseKey, commonFor, normalPortion, findPortion, asPortion, onePiece, foodById } from './foods.js';

const MAX_KCAL = 20000;
const round1 = n => Math.round(n * 10) / 10;

// ---------- words ----------
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, couple: 2 };
const UNITS = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', kg: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  floz: 'floz', cup: 'cup', cups: 'cup', tbsp: 'tbsp', tbs: 'tbsp', tbsps: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', slice: 'slice', slices: 'slice', piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece',
  can: 'can', cans: 'can', bottle: 'bottle', bottles: 'bottle', glass: 'glass', glasses: 'glass', bowl: 'bowl', bowls: 'bowl',
  scoop: 'scoop', scoops: 'scoop', strip: 'slice', strips: 'slice', rasher: 'slice', rashers: 'slice', bag: 'bag', bags: 'bag', plate: 'plate', plates: 'plate', handful: 'handful', handfuls: 'handful', serving: 'serving', servings: 'serving',
};
export const WEIGHTS = { g: 1, kg: 1000, oz: 28.349523, lb: 453.59237 };
const VOLUMES = { ml: 1, l: 1000, floz: 29.5735, cup: 236.588, tbsp: 14.787, tsp: 4.929 };
const SIZES = ['small', 'medium', 'large'];

// Dishes whose "and" or "with" belongs to the name, so they are never cut in two.
const TOGETHER = ['macaroni and cheese', 'mac and cheese', 'peanut butter and jelly sandwich', 'peanut butter and jelly', 'pb and j',
  'rice and beans', 'rice and black beans', 'half and half', 'bacon egg and cheese sandwich', 'bacon egg and cheese', 'sausage egg and cheese',
  'egg and cheese sandwich', 'ham and cheese sandwich', 'ham and cheese', 'spaghetti and meatballs', 'spaghetti with meat sauce',
  'fish and chips', 'm and ms', 'm and m', 'salt and vinegar chips', 'sour cream and onion chips', 'cookies and cream ice cream',
  'sweet and sour chicken', 'chicken and dumplings'];
// Other phrases whose words would otherwise read as amounts.
const PROTECT = ['quarter pounder', 'pound cake', '7 up', 'seven up', 'one percent milk', '1 percent milk', 'two percent milk', '2 percent milk'];
const ALIAS = { 'pb and j': 'peanut butter and jelly', 'seven up': 'sprite', '7 up': 'sprite', 'one percent milk': '1% milk', '1 percent milk': '1% milk', 'two percent milk': '2% milk', '2 percent milk': '2% milk' };

// Small things people count in twenties and thirties: "24 almonds" is 24 of them, not 24 calories.
const COUNTED = /^(almonds|grapes|chips|potato chips|pretzels|strawberries|cherries|nuggets|chicken nuggets|wings|chicken wings|crackers|peanuts|raisins|olives|cookies|gummy bears|blueberries|meatballs|pepperonis?|pistachios|cashews|shrimp|gummies)$/;

// "for breakfast i had", "lunch turkey sandwich"
const MEAL_WORD = /^(?:for )?(?:breakfast|lunch|dinner|snack) (?!meat\b)(?:i (?:had|ate) |had |was )?/;
const FILLER = /^(?:(?:i|ive) )?(?:(?:just )?(?:have had|had|ate|eaten|drank|got) )?(?:(?:some|also|then|plus|and|of) )*/;
const TAIL = / (?:for (?:breakfast|lunch|dinner|a snack|snack|dessert)|today|this (?:morning|afternoon|evening))$/;

function normalize(text) {
  return String(text ?? '').slice(0, 600).toLowerCase().replace(/[’']/g, '')
    .replace(/(\d)?\s*½/g, (_, d) => `${d || ''} 1/2`).replace(/(\d)?\s*¼/g, (_, d) => `${d || ''} 1/4`).replace(/(\d)?\s*¾/g, (_, d) => `${d || ''} 3/4`)
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
    .replace(/\bfl\.? ?oz\b|\bfluid ounces?\b/g, 'floz')
    .replace(/&/g, ' and ').replace(/\bn\b/g, 'and')
    .replace(/[,;+\n\r!?]+|\.(?!\d)/g, ' | ')
    .replace(/(\d)(?=(?:g|gr|grams?|kg|oz|lbs?|ml|l|cups?|tbsp|tsp|floz|cals?|kcal|calories)\b)/g, '$1 ')
    .replace(/[^a-z0-9%/.|\s-]/g, ' ').replace(/-(?=\D)|(?<=\D)-/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

// ---------- amounts ----------
// Turns the amount words of one stretch into single marks: { q } for a number, { w } for any other word.
function marks(words) {
  const out = [];
  const num = w => {
    if (/^\d+(\.\d+)?$/.test(w)) return Number(w);
    if (/^\d+\/\d+$/.test(w)) { const [a, b] = w.split('/').map(Number); return b ? a / b : null; }
    return Object.hasOwn(NUMBER_WORDS, w) ? NUMBER_WORDS[w] : null;
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = words[i + 1];
    let q = null, raw = w;
    const article = w === 'a' || w === 'an';
    if (article && (next === 'couple' || next === 'half' || next === 'quarter' || next === 'dozen')) continue;
    if (w === 'half') q = 0.5;
    else if (w === 'quarter') q = 0.25;
    else if (article) q = 1;
    else q = num(w);
    if (q === null) { out.push({ w }); continue; }
    if (w === 'couple' && next === 'of') i++;
    // "half a cup", "half an apple"
    if ((w === 'half' || w === 'quarter') && (words[i + 1] === 'a' || words[i + 1] === 'an')) i++;
    // "1 1/2", "one and a half", "two and a quarter"
    if (/^\d+\/\d+$/.test(words[i + 1] || '') && Number.isInteger(q)) { q += num(words[i + 1]); raw += ' ' + words[++i]; }
    else if (words[i + 1] === '%and%' && (words[i + 2] === 'a' || words[i + 2] === 'an') && (words[i + 3] === 'half' || words[i + 3] === 'quarter')) {
      q += words[i + 3] === 'half' ? 0.5 : 0.25;
      i += 3;
    }
    out.push({ q, raw, article });
  }
  // "a cup and a half"
  for (let i = 0; i < out.length; i++) {
    if (out[i].w !== '%and%') continue;
    const half = out[i + 1];
    const before = out.slice(0, i).reverse().find(m => m.q !== undefined);
    if (before && half && half.q < 1) { before.q += half.q; out.splice(i, 2); i--; }
    else out[i] = { w: 'and' };
  }
  return out;
}

const NOT_FOOD = ['of', 'x', 'and', 'with', 'the', 'some', 'more', 'another', 'small', 'medium', 'large', 'big', 'cal', 'cals', 'calories', 'kcal'];
const isFood = m => m.w !== undefined && !UNITS[m.w] && !NOT_FOOD.includes(m.w);

// Dictation has no commas: "two eggs a slice of toast" is cut where a new amount starts.
function cutAtAmounts(list) {
  const chunks = [[]];
  for (let i = 0; i < list.length; i++) {
    const m = list[i], chunk = chunks[chunks.length - 1];
    if (m.q !== undefined && chunk.some(isFood) && list[i - 1]?.w !== 'x' && list[i - 1]?.w !== 'of') {
      let j = i + 1;
      while (j < list.length && list[j].w !== undefined && !isFood(list[j])) j++;
      // only when a food follows the amount; "chicken 150 g" and "eggs 2" stay whole
      if (list[j] && isFood(list[j])) { chunks.push([m]); continue; }
    }
    chunk.push(m);
  }
  return chunks;
}

// One chunk into { qty, unit, size, query, kcal }.
function readChunk(list) {
  const items = [...list];
  let qty = null, unit = null, size = null, kcal = null;
  const word = i => items[i]?.w;
  const drop = (from, n) => items.splice(from, n);
  // "320 cal", "300 calories"
  for (let i = 0; i + 1 < items.length; i++) {
    if (items[i].q !== undefined && /^(cals?|calories|kcal)$/.test(word(i + 1) || '')) { kcal = items[i].q; drop(i, 2); break; }
  }
  while (['of', 'more', 'another', 'some', 'the'].includes(word(0))) { if (word(0) === 'another') qty = 1; drop(0, 1); }
  const takeSize = () => {
    if (items.length > 1 && SIZES.includes(word(0))) { size = word(0); drop(0, 1); }
    else if (items.length > 1 && word(0) === 'big' && word(1) !== 'mac') { size = 'large'; drop(0, 1); }
  };
  takeSize();
  if (items[0]?.q !== undefined) {
    const lead = items[0];
    qty = lead.q;
    drop(0, 1);
    takeSize();
    if (UNITS[word(0)] && items.length > 1) { unit = UNITS[word(0)]; drop(0, 1); }
    while (['of', 'a', 'the'].includes(word(0)) || (items[0]?.article && items.length > 1)) drop(0, 1);
    takeSize();
    // "320 burrito": a whole number of 20 or more, then words that are not a unit, is that many calories
    const rest = items.map(m => m.w ?? m.raw).join(' ');
    if (kcal === null && unit === null && size === null && !lead.article && /^\d+$/.test(lead.raw) && qty >= 20 && rest && !(qty <= 100 && COUNTED.test(rest))) { kcal = qty; qty = null; }
  } else if (UNITS[word(0)] && word(1) === 'of') { unit = UNITS[word(0)]; drop(0, 2); }
  // trailing amount: "rice 1 cup", "chicken breast 150 g", "eggs x2", "banana x 2"
  if (qty === null && kcal === null) {
    const n = items.length;
    if (items[n - 2]?.q !== undefined && UNITS[word(n - 1)]) { qty = items[n - 2].q; unit = UNITS[word(n - 1)]; drop(n - 2, 2); }
    else if (n > 1 && items[n - 1].q !== undefined && !items[n - 1].article && items[n - 1].q <= 12) { qty = items[n - 1].q; items.pop(); if (word(items.length - 1) === 'x') items.pop(); }
    else if (n > 1 && /^x\d+$/.test(word(n - 1) || '')) { qty = Number(word(n - 1).slice(1)); items.pop(); }
  }
  if (qty !== null && !(qty > 0 && qty <= 5000)) qty = null;
  if (kcal !== null) kcal = kcal >= 0 && kcal <= MAX_KCAL ? Math.round(kcal) : null;
  return { qty, unit, size, query: items.map(m => m.w ?? m.raw).join(' '), kcal };
}

// Everyday foods said one after another: "eggs bacon toast". Returns the pieces, or null.
function inARow(words) {
  const pieces = [];
  for (let i = 0; i < words.length;) {
    let j = words.length;
    while (j > i && !commonFor(words.slice(i, j).join(' '))) j--;
    if (j === i) return null;
    pieces.push(words.slice(i, j).join(' '));
    i = j;
  }
  return pieces;
}
// "2 eggs toast coffee": a plural thing with a number, then more foods, is a list. Anything else stays whole.
function unrun(read) {
  const words = read.query.split(' ');
  if (read.unit || read.kcal !== null || words.length < 2 || commonFor(read.query)) return [read];
  const pieces = inARow(words);
  if (!pieces || pieces.length < 2) return [read];
  // the first one is a plural ("eggs bacon"), or a drink closes a thing that is eaten ("toast coffee")
  const drinkLast = /^(coffee|tea)$/.test(pieces[pieces.length - 1]) && /^(toast|egg|eggs|bacon|bagel|muffin|donut)$/.test(pieces[0]);
  if (!/[^s]s$/.test(pieces[0]) && !drinkLast) return [read];
  return pieces.map((query, i) => (i ? { qty: null, unit: null, size: null, kcal: null, query } : { ...read, query }));
}

// ---------- sentences ----------
export function parseMeal(text) {
  let t = normalize(text);
  if (!t) return [];
  const kept = [];
  for (const phrase of [...TOGETHER, ...PROTECT].sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(`(?<![a-z0-9~])${phrase}(?![a-z0-9~])`, 'g'), () => { kept.push(ALIAS[phrase] || phrase); return `~${kept.length - 1}~`; });
  }
  const back = s => s.replace(/~(\d+)~/g, (_, i) => kept[i]);
  t = t.replace(/ and (?=an? (?:half|quarter)\b)/g, ' %and% ');
  const parts = [];
  for (const piece of t.split('|')) {
    let added = false;
    for (let side of piece.split(/(?:^| )(with|and|plus|also|then)(?= |$)/)) {
      if (/^(with|and|plus|also|then)$/.test(side)) { added ||= side === 'with'; continue; }
      side = side.trim().replace(MEAL_WORD, '').replace(FILLER, '').replace(TAIL, '');
      if (!side) continue;
      for (const chunk of cutAtAmounts(marks(side.split(' ').filter(Boolean)))) {
        const raw = back(chunk.map(m => m.w ?? m.raw).join(' '));
        for (const read of unrun(readChunk(chunk))) {
          const query = back(read.query).trim();
          if (!query && read.kcal === null) continue;
          parts.push({
            raw, qty: read.qty, unit: read.unit, size: read.size,
            grams: read.qty !== null && WEIGHTS[read.unit] ? round1(read.qty * WEIGHTS[read.unit]) : null,
            query, kcal: read.kcal, added,
          });
        }
      }
    }
  }
  return parts.slice(0, 30);
}

export function parseEntry(text) {
  const t = String(text ?? '').trim();
  if (!t) return { kind: 'empty' };
  const bare = /^\+?\s*(\d{1,2},\d{3}|\d{1,5})\s*(?:k?cals?|calories)?\s*$/i.exec(t);
  if (bare) {
    const kcal = Number(bare[1].replace(',', ''));
    return kcal <= MAX_KCAL ? { kind: 'number', kcal } : { kind: 'empty' };
  }
  const parts = parseMeal(t);
  if (!parts.length) return { kind: 'empty' };
  if (parts.length > 1) return { kind: 'meal', parts };
  const [part] = parts;
  if (part.kcal !== null) return part.query ? { kind: 'named-number', kcal: part.kcal, name: part.query, part } : { kind: 'number', kcal: part.kcal };
  return { kind: 'food', qty: part.qty, unit: part.unit, grams: part.grams, query: part.query, part };
}

// ---------- matching ----------
// Words that only describe: dropped when the whole phrase finds nothing.
const EXTRA = new Set(['fresh', 'hot', 'iced', 'cold', 'plain', 'homemade', 'regular', 'cooked', 'little', 'my', 'leftover', 'organic', 'whole', 'of']);
// Asked for in words that the list has no honest match for. The person picks, or types the calories.
const UNLISTED = new Set(['sandwich', 'latte', 'cappuccino', 'sushi', 'chicken salad', 'caesar salad', 'grilled cheese', 'grilled cheese sandwich', 'cheese sandwich',
  'peanut butter sandwich', 'peanut butter and jelly', 'peanut butter and jelly sandwich', 'protein shake', 'fish and chips', 'ham and cheese',
  'ham and cheese sandwich', 'bacon egg and cheese', 'bacon egg and cheese sandwich', 'sausage egg and cheese', 'egg and cheese sandwich',
  'salad', 'soup', 'curry', 'stir fry', 'oat milk', 'protein bar'].map(phraseKey));
// Kinds of entry that merely mention a food. Only taken when the words ask for that kind.
const ASIDE = /^(cookies|crackers|candies|salad dressing|sauce|spices|babyfood|soup|oil|fish oil|sandwich spread|frostings|syrups)\b/i;
const fits = (food, words) => {
  const aside = ASIDE.exec(food.name)?.[1];
  if (aside && !words.some(w => aside.toLowerCase().includes(w))) return false;
  if (food.group === 'Baby Foods' && !words.includes('baby')) return false;
  return !words.some(w => new RegExp(`\\bwithout ${w}`, 'i').test(food.name));
};

// One wrong, missing, extra or swapped letter.
function oneSlip(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
const vocabularies = new WeakMap();
function vocabulary(idx) {
  if (!vocabularies.has(idx)) {
    const count = new Map();
    for (const item of idx) for (const w of item.words) count.set(w, (count.get(w) || 0) + 1);
    vocabularies.set(idx, count);
  }
  return vocabularies.get(idx);
}
// The everyday words a slip is most likely meant to be.
let known = null;
const everyday = () => (known ||= new Set([...COMMON.flatMap(e => e.phrases), ...TOGETHER].flatMap(tokens)));
const spelled = (idx, w) => everyday().has(w) || everyday().has(stem(w)) || vocabulary(idx).has(w) || vocabulary(idx).has(stem(w));

function correct(idx, query) {
  const vocab = vocabulary(idx);
  let changed = false;
  const words = query.split(' ').map(w => {
    if (w.length < 3 || /\d/.test(w) || spelled(idx, w)) return w;
    const often = list => list.sort((a, b) => (vocab.get(b) || 0) - (vocab.get(a) || 0) || a.localeCompare(b))[0];
    // everyday words first; outside them only longer words
    const best = often([...everyday()].filter(v => oneSlip(w, v))) || (w.length >= 5 ? often([...vocab.keys()].filter(v => oneSlip(w, v))) : null);
    if (!best) return w;
    changed = true;
    return best;
  });
  return changed ? words.join(' ') : null;
}

function lookUp(idx, q) {
  const list = search(idx, q, 12);
  if (UNLISTED.has(phraseKey(q))) return { food: null, list: list.slice(0, 6), query: q, known: null, unlisted: true };
  const entry = commonFor(q);
  if (entry) return { food: foodById(idx, entry.id), list, query: q, known: entry };
  const words = tokens(q).map(stem).filter(w => w.length > 2);
  return { food: list.find(f => fits(f, words)) || null, list, query: q, known: null };
}

function findFoods(idx, query) {
  const asTyped = lookUp(idx, query);
  if (asTyped.unlisted || asTyped.known) return asTyped;
  // A word not spelled like any word we know is corrected before the start of a longer word is accepted.
  const misspelt = !query.split(' ').every(w => spelled(idx, w));
  const fixed = misspelt ? correct(idx, query) : null;
  if (fixed) { const r = lookUp(idx, fixed); if (r.food || r.unlisted) return r; }
  if (asTyped.food) return asTyped;
  const shorter = query.split(' ').filter(w => !EXTRA.has(w)).join(' ');
  if (shorter && shorter !== query) { const r = findFoods(idx, shorter); if (r.food) return r; }
  return asTyped;
}

const isDrink = food => food.group === 'Beverages' || /^Milk\b|juice/i.test(food.name);
const CUPISH = { floz: /^fl oz/i, cup: /^cup/i, tbsp: /^(tbsp|tablespoon)/i, tsp: /^(tsp|teaspoon)/i };

// The portion for a volume: the food's own, else worked out from another volume of the same food.
function volumePortion(food, unit) {
  const own = key => food.portions.find(([, d]) => d.toLowerCase() === key) || food.portions.find(([, d]) => CUPISH[key]?.test(d));
  const name = unit === 'floz' ? 'fl oz' : unit;
  if (CUPISH[unit]) {
    const p = own(unit);
    if (p) return { label: `1 ${name}${/^cup, /i.test(p[1]) ? p[1].slice(3) : ''}`, grams: round1(p[2] / p[0]) };
  }
  for (const other of ['floz', 'cup', 'tbsp', 'tsp']) {
    const p = own(other);
    if (p) return { label: unit === 'ml' ? 'ml' : `1 ${name}`, grams: Math.round(p[2] / p[0] * VOLUMES[unit] / VOLUMES[other] * 1000) / 1000 };
  }
  return null;
}

const MEASURE = /^\d+(\.\d+)? (cup|oz|fl oz|tbsp|tablespoon|tsp|g|serving)\b|^100 g$/;
const WHOLES = /^(pizza|cheese pizza|pepperoni pizza|sausage pizza|pie|apple pie|pumpkin pie|cake|chocolate cake|cheesecake|bread|loaf|watermelon|cantaloupe|pineapple)$/;

// { portion, qty, needsAmount } for one food.
function portionFor(food, part, entry, query) {
  // two everyday words can share one food ("tomato", "cherry tomato"): the portion is the one the words mean
  const meant = entry && !/^100$|\*/.test(entry.normal) ? findPortion(food, entry.normal) : null;
  const normal = meant ? asPortion(meant) : normalPortion(food);
  const qty = part.qty;
  const fallback = (n = qty ?? 1) => ({ portion: normal, qty: n, needsAmount: true });
  const one = (portion, n = qty ?? 1) => ({ portion, qty: n, needsAmount: false });
  let unit = part.unit;
  if (unit === 'oz' && isDrink(food) && volumePortion(food, 'floz')) unit = 'floz'; // "12 oz" of a drink is fluid ounces
  if (WEIGHTS[unit]) return qty === null ? fallback() : one({ label: unit, grams: Math.round(WEIGHTS[unit] * 100) / 100 });
  if (unit === 'serving') return one(normal);
  if (VOLUMES[unit]) {
    const portion = volumePortion(food, unit);
    return portion ? one(portion) : fallback();
  }
  if (unit) {
    // some entries only know a whole loaf-sized "slice"
    if (unit === 'slice' && /^Bread/.test(food.name) && food.portions.some(([, d, g]) => d === 'slice' && g > 100)) return fallback();
    // bags and plates come in every size
    if (unit === 'bag' || unit === 'plate') return fallback();
    // the everyday portion of this kind first ("slice (1 oz)" of cheese, the 12 fl oz can)
    if (normal.label.replace(/^\S+ /, '').startsWith(unit)) return one(normal);
    const p = food.portions.find(([, d]) => new RegExp(`^${unit}(?![a-z])(?!, (thin|very|crust))`, 'i').test(d));
    return p ? one(onePiece(p)) : fallback();
  }
  if (part.size) {
    const re = new RegExp(`(^|serving |potato |ear |, |croissant, |roll |^)${part.size}\\b`, 'i');
    const p = food.portions.find(([, d]) => re.test(d) && !/extra|slice|curd/i.test(d));
    return p ? one(asPortion(p)) : fallback();
  }
  // "toast with butter": how much butter was not said
  if (qty === null) return part.added ? fallback() : one(normal, 1);
  // A number of things, with no unit.
  if (WHOLES.test(phraseKey(query))) return fallback(1);
  if (entry?.each) {
    if (entry.each === 'no') return qty === 1 ? one(normal) : fallback(1);
    const p = findPortion(food, entry.each);
    if (p) return one(onePiece(p));
  }
  const head = stem(tokens(query).pop() || '');
  const named = head && food.portions.find(([, d]) => tokens(d.replace(/\(.*/, '')).map(stem).includes(head));
  if (named) return one(onePiece(named));
  // 100 g is a yardstick, not "a smoothie"
  if (normal.label === '100 g') return fallback(qty);
  if (!MEASURE.test(normal.label)) return one(normal);
  return qty === 1 ? one(normal) : fallback(1);
}

/**
 * For each part: the food, one portion { label, grams }, how many, the grams in all and the figures for them.
 * food is null when nothing in the list matches (kcal is then only what the person typed, or null).
 */
export function matchMeal(parts, idx) {
  let hotDrink = false;
  return parts.map(part => {
    const none = { part, food: null, portion: null, qty: part.qty ?? 1, grams: null, kcal: part.kcal ?? null, p: null, c: null, f: null, others: [], needsAmount: (part.kcal ?? null) === null };
    if ((part.kcal ?? null) !== null) return { ...none, qty: 1 };
    const { food, list, query, known: entry } = findFoods(idx, part.query);
    const others = list.filter(f => f !== food).slice(0, 5);
    if (!food) return { ...none, others };
    let { portion, qty, needsAmount } = portionFor(food, part, entry, query);
    // milk or cream "with" coffee or tea is a splash, not a glass: start from USDA's spoonful, and ask
    if (hotDrink && part.added && part.qty === null && !part.unit && /^(Milk|Cream),/.test(food.name)) {
      const spoon = volumePortion(food, 'tbsp');
      if (spoon) portion = spoon;
    }
    hotDrink ||= /^Beverages, (coffee|tea)/.test(food.name);
    const grams = round1(portion.grams * qty);
    const of = x => round1(x * grams / 100);
    return { part, food, portion, qty, grams, kcal: Math.round(food.kcal * grams / 100), p: of(food.p), c: of(food.c), f: of(food.f), others, needsAmount, ...(query !== part.query ? { readAs: query } : {}) };
  });
}
