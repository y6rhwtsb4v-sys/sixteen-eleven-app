// Open Food Facts: one product by barcode, or a brand search, only when the person asks.
// getJson({ url }) -> { status, json } is passed in; nothing here touches the network by itself.
//
// Written against the public documentation, not tried against the live service:
//   product read  https://openfoodfacts.github.io/openfoodfacts-server/api/
//   search        https://github.com/openfoodfacts/search-a-licious (app/_types.py, data/config/openfoodfacts.yml)
//   limits        15 product reads and 10 searches a minute for each person
import { checkDigitOk } from './barcode.js';
import { kjToKcal } from './calc.js';

export const OFF_MESSAGES = {
  badCode: "That barcode number doesn't check out. Type it again.",
  offline: 'This needs the internet. You can scan the nutrition label instead.',
  notFound: "That barcode isn't in Open Food Facts. Scan the nutrition label instead.",
  noCalories: 'Open Food Facts has no calories for this product. Scan the nutrition label instead.',
  busy: "Open Food Facts didn't answer. Wait a minute and try again.",
  tooFast: 'Too many lookups in a minute. Wait a little, then try again.',
  nothing: 'Open Food Facts has nothing with calories for that. Try other words, or scan the label.',
  empty: 'Type a brand or product name.',
};
export const OFF_CREDIT = 'From Open Food Facts, entered by volunteers. Check it against the package.';

export const PRODUCT_URL = 'https://world.openfoodfacts.org/api/v2/product/';
export const SEARCH_URL = 'https://search.openfoodfacts.org/search';
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,nutriments';
const TIMEOUT = 13000;

// ---------- the documented limits ----------
export function limiter(max, windowMs = 60000, clock = () => Date.now()) {
  let times = [];
  return () => {
    const now = clock();
    times = times.filter(t => now - t < windowMs);
    if (times.length >= max) return false;
    times.push(now);
    return true;
  };
}
let reads = limiter(15), searches = limiter(10);
export function resetLimits(clock) { reads = limiter(15, 60000, clock); searches = limiter(10, 60000, clock); }

// ---------- values ----------
// Numbers arrive as numbers or as strings ("15", "0.5", "1,5"). Anything else is missing, never 0.
export function number(x) {
  if (typeof x === 'string') {
    if (!/^\s*\d+([.,]\d+)?\s*$/.test(x)) return null;
    x = Number(x.trim().replace(',', '.'));
  }
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 100000 ? x : null;
}
const round1 = n => (n === null ? null : Math.round(n * 10) / 10);
const clean = x => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 120) : '');

function nameOf(p) {
  const n = p.product_name;
  if (typeof n === 'string') return clean(n);
  if (n && typeof n === 'object') return clean(n.en || n.main || Object.values(n).find(v => typeof v === 'string'));
  return clean(p.product_name_en);
}
// Product reads give "Ferrero, Nutella"; search hits give a list, sometimes of tags such as "xx:ferrero".
function brandOf(p) {
  const raw = Array.isArray(p.brands) ? p.brands : typeof p.brands === 'string' ? p.brands.split(',') : [];
  const first = raw.map(clean).find(Boolean) || '';
  const tag = /^[a-z]{2}:(.*)$/.exec(first);
  if (!tag) return first;
  return tag[1].split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// Grams or millilitres of one serving, from the number field or from the free text ("2 biscuits (25 g)").
export function servingOf(p) {
  const text = clean(p.serving_size);
  const unitField = /^ml$/i.test(p.serving_quantity_unit) ? 'ml' : /^g$/i.test(p.serving_quantity_unit) ? 'g' : null;
  let inText = null;
  // the last weight or volume written in the text, which is the one in brackets on most labels
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml|cl)(?![a-z])/gi)) {
    const unit = m[2].toLowerCase();
    const n = Number(m[1].replace(',', '.')) * (unit === 'cl' ? 10 : 1);
    inText = { amount: n, unit: unit === 'ml' || unit === 'cl' ? 'ml' : 'g' };
  }
  const quantity = number(p.serving_quantity);
  let amount = quantity, unit = unitField || inText?.unit || 'g';
  if (amount === null && inText) ({ amount, unit } = inText);
  if (amount === null || !(amount > 0 && amount <= 2000)) return { text, amount: null, unit: null };
  return { text, amount, unit };
}

// Calories in a set of nutriments for the suffix "_100g" or "_serving". kJ is converted.
function energyOf(n, suffix) {
  const kcal = number(n['energy-kcal' + suffix]);
  if (kcal !== null) return { kcal, kj: null };
  const kj = number(n['energy-kj' + suffix]) ?? number(n['energy' + suffix]); // "energy" is always kJ
  return kj === null ? null : { kcal: kjToKcal(kj), kj };
}
const macrosOf = (n, suffix) => ({ p: number(n['proteins' + suffix]), c: number(n['carbohydrates' + suffix]), f: number(n['fat' + suffix]) });

// Do the calories fit the macros? Returns a reason when they plainly don't.
export function misfit(kcal, { p, c, f }, grams, fibre = null, alcohol = null) {
  const per100 = grams ? 100 / grams : null;
  if (per100) {
    if (kcal * per100 > 910) return 'more calories than pure fat has';
    if ((p ?? 0) * per100 + (c ?? 0) * per100 + (f ?? 0) * per100 > 105) return 'more protein, carbs and fat than the weight can hold';
  }
  const known = 4 * (p ?? 0) + 4 * (c ?? 0) + 9 * (f ?? 0);
  const slack = Math.max(per100 ? 20 / per100 : 25, kcal * 0.25);
  const extra = alcohol && per100 ? alcohol * 0.789 * 7 / per100 : 0; // % vol
  const fibreLess = fibre ? 4 * fibre : 0; // some labels count fibre in carbs without its calories
  if (known - fibreLess > kcal + slack) return "the protein, carbs and fat add up to more than the calories";
  if (p !== null && c !== null && f !== null && known + extra < kcal - slack) return "the protein, carbs and fat add up to less than the calories";
  return null;
}

/**
 * One product as a list entry, or null when it has no calories.
 * { code, name, brand, serving, grams, unit, kcal, p, c, f, per100, note, check }
 * kcal, p, c, f are for `serving`. grams is its weight (or volume when unit is "ml"), null when unknown.
 */
export function itemFrom(product, code = product?.code) {
  if (!product || typeof product !== 'object') return null;
  const n = product.nutriments && typeof product.nutriments === 'object' ? product.nutriments : {};
  const serving = servingOf(product);
  const e100 = energyOf(n, '_100g'), eServing = energyOf(n, '_serving');
  if (!e100 && !eServing) return null;
  const unit = serving.unit || 'g';
  let grams, kcal, macros, energy, label, per100 = null;
  if (e100) per100 = { kcal: Math.round(e100.kcal), ...macrosOf(n, '_100g') };
  if (serving.amount !== null) {
    grams = serving.amount;
    label = serving.text || `${grams} ${unit}`;
    if (e100) {
      const m = macrosOf(n, '_100g'), k = grams / 100;
      energy = e100;
      kcal = e100.kcal * k;
      macros = Object.fromEntries(Object.entries(m).map(([key, v]) => [key, v === null ? null : v * k]));
    } else { energy = eServing; kcal = eServing.kcal; macros = macrosOf(n, '_serving'); }
  } else if (e100) {
    grams = 100; label = '100 g'; energy = e100; kcal = e100.kcal; macros = macrosOf(n, '_100g');
  } else {
    grams = null; label = serving.text ? `1 serving (${serving.text})` : '1 serving'; energy = eServing; kcal = eServing.kcal; macros = macrosOf(n, '_serving');
  }
  const notes = [];
  if (energy.kj !== null) notes.push(`Worked out from ${energy.kj} kJ ÷ 4.184.`);
  let check = misfit(kcal, macros, grams, e100 ? number(n.fiber_100g) * (grams ?? 0) / 100 : number(n.fiber_serving), number(n.alcohol_100g));
  // the serving and per-100 g figures of one product should tell the same story
  if (!check && e100 && eServing && serving.amount !== null && Math.abs(e100.kcal * serving.amount / 100 - eServing.kcal) > Math.max(10, eServing.kcal * 0.15)) {
    check = 'the figure per serving and the figure per 100 g disagree';
  }
  return {
    code: clean(String(code ?? '')), name: nameOf(product) || 'Unnamed product', brand: brandOf(product),
    serving: label, grams, unit: grams === null ? null : unit,
    kcal: Math.round(kcal), p: round1(macros.p), c: round1(macros.c), f: round1(macros.f),
    per100, note: notes.join(' ') || null, check,
  };
}

// ---------- asking ----------
const fail = (reason) => ({ ok: false, reason, items: [], message: OFF_MESSAGES[reason] });

async function ask(getJson, url, timeout) {
  let timer;
  try {
    const reply = await Promise.race([
      getJson({ url }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), timeout); }),
    ]);
    return { status: Number(reply?.status) || 0, json: parse(reply?.json) };
  } catch (e) {
    const offline = globalThis.navigator?.onLine === false || /offline|internet|network connection|not connected|hostname/i.test(e?.message || '');
    return { failed: offline ? 'offline' : 'busy' };
  } finally { clearTimeout(timer); }
}
function parse(json) {
  if (typeof json !== 'string') return json;
  try { return JSON.parse(json); } catch { return null; } // an error page
}

export async function lookupBarcode(code, { getJson, timeout = TIMEOUT } = {}) {
  const digits = String(code ?? '').replace(/\s/g, '');
  if (!checkDigitOk(digits)) return fail('badCode');
  if (!reads()) return fail('tooFast');
  const r = await ask(getJson, `${PRODUCT_URL}${digits}?fields=${FIELDS}`, timeout);
  if (r.failed) return fail(r.failed);
  if (r.status === 404 || String(r.json?.status) === '0') return fail('notFound');
  if (r.status !== 200 || !r.json || typeof r.json !== 'object' || !r.json.product) return fail('busy');
  const item = itemFrom(r.json.product, digits);
  return item ? { ok: true, items: [item], message: OFF_CREDIT } : fail('noCalories');
}

// The search box reads Lucene syntax: marks that mean something there are taken out, words stay words.
export const searchWords = text => String(text ?? '').replace(/[+\-=&|><!(){}[\]^"~*?:\\/]/g, ' ')
  .replace(/\b(AND|OR|NOT)\b/g, w => w.toLowerCase()).replace(/\s+/g, ' ').trim().slice(0, 100);

export async function searchBrands(text, { getJson, timeout = TIMEOUT } = {}) {
  const q = searchWords(text);
  if (q.length < 2) return fail('empty');
  if (!searches()) return fail('tooFast');
  const url = `${SEARCH_URL}?q=${encodeURIComponent(q)}&langs=en&page_size=25&boost_phrase=true&fields=${FIELDS}`;
  const r = await ask(getJson, url, timeout);
  if (r.failed) return fail(r.failed);
  if (r.status !== 200 || !Array.isArray(r.json?.hits)) return fail('busy');
  const seen = new Set();
  const items = r.json.hits.map(h => itemFrom(h)).filter(item => {
    if (!item) return false;
    const key = `${item.name}|${item.brand}|${item.serving}|${item.kcal}`.toLowerCase();
    return seen.has(key) ? false : seen.add(key);
  });
  if (!items.length) return r.json.timed_out ? fail('busy') : fail('nothing');
  return { ok: true, items, message: OFF_CREDIT };
}
