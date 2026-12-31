// Stand-ins with the contract's names, used until the reading and sentence modules land.
import * as foods from '../foods.js';
import { productFrom, checkDigitOk } from '../barcode.js';

export function normalPortion(food) {
  const p = food.portions.find(x => /\bmedium\b/i.test(x[1])) || food.portions[0];
  return p ? { label: `${p[0]} ${p[1]}`, grams: p[2] } : { label: '100 g', grams: 100 };
}

const UNIT = /^(g|grams?|ml|oz|ounces?|cups?|tbsp|tsp|slices?|pieces?|glass(es)?|bowls?)\b/i;
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, half: 0.5 };
const count = s => {
  const m = s.match(/^(\d+(?:[.,]\d+)?|\d+\s*\/\s*\d+|a|an|one|two|three|four|half(?: a)?)\s+(.*)$/i);
  if (!m) return { qty: 1, query: s };
  const q = m[1].toLowerCase().replace(' a', '');
  const frac = q.match(/^(\d+)\s*\/\s*(\d+)$/);
  return { qty: frac ? frac[1] / frac[2] : WORDS[q] ?? Number(q.replace(',', '.')), query: m[2] };
};

export function parseMeal(text) {
  return String(text).split(/\s*(?:,|\+|\band\b|\bwith\b|&)\s*/i).map(s => s.trim()).filter(Boolean)
    .map(raw => { const c = count(raw); return { raw, qty: c.qty, unit: null, grams: null, query: c.query, kcal: null }; });
}

export function parseEntry(input) {
  const text = String(input ?? '').trim();
  if (!text) return { kind: 'empty' };
  const plain = text.match(/^(\d{1,2},\d{3}|\d{1,5})\s*(?:k?cals?|calories)?$/i);
  if (plain) return { kind: 'number', kcal: Number(plain[1].replace(',', '')) };
  const named = text.match(/^(\d{1,2},\d{3}|\d{2,5})\s*(?:(?:k?cals?|calories)\b)?\s+(.+)$/i);
  if (named && !UNIT.test(named[2])) {
    const kcal = Number(named[1].replace(',', ''));
    if (kcal >= 20) return { kind: 'named-number', kcal, name: named[2] };
  }
  const parts = parseMeal(text);
  if (parts.length > 1) return { kind: 'meal', parts };
  return { kind: 'food', query: parts[0]?.query || text, qty: parts[0]?.qty ?? 1 };
}

export function matchMeal(parts, idx) {
  return parts.map(part => {
    const [food, ...others] = foods.search(idx, part.query, 8);
    if (!food) return { part, food: null, portion: null, qty: part.qty, grams: null, kcal: part.kcal, p: null, c: null, f: null, others: [] };
    const portion = normalPortion(food);
    const k = portion.grams * part.qty / 100;
    return { part, food, portion, qty: part.qty, grams: portion.grams * part.qty, kcal: food.kcal * k, p: food.p * k, c: food.c * k, f: food.f * k, others };
  });
}

const SITE = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,brands,serving_size,serving_quantity,nutriments';
const item = product => {
  const grams = product.servingGrams || 100;
  const of = v => (v === null ? null : Math.round(v * grams) / 100);
  return {
    code: product.code, name: product.name || 'Unnamed product', brand: product.brand,
    serving: product.servingGrams ? product.servingText || 'serving' : '100 g', grams,
    kcal: of(product.per100.kcal), p: of(product.per100.p), c: of(product.per100.c), f: of(product.per100.f),
  };
};
const OFFLINE = 'That needs the internet. Try again when you are connected.';
const BUSY = "Open Food Facts didn't answer. Wait a minute and try again.";

export async function lookupBarcode(code, { getJson }) {
  if (!checkDigitOk(code)) return { ok: false, items: [], message: "That number doesn't check out. Look at the digits under the bars again." };
  let reply;
  try { reply = await getJson({ url: `${SITE}/api/v2/product/${code}?fields=${FIELDS}` }); }
  catch { return { ok: false, items: [], message: navigator.onLine === false ? OFFLINE : BUSY }; }
  if (reply.status !== 200 && reply.status !== 404) return { ok: false, items: [], message: BUSY };
  const out = productFrom(code, reply.json || { status: 0 });
  if (out.ok) return { ok: true, items: [item(out.product)], message: '' };
  return { ok: false, items: [], message: out.reason === 'noCalories' ? 'Open Food Facts has no calories for this product. Scan the label instead.' : "That barcode isn't in Open Food Facts. Scan the label instead." };
}

export async function searchBrands(text, { getJson }) {
  let reply;
  try { reply = await getJson({ url: `${SITE}/cgi/search.pl?search_terms=${encodeURIComponent(text)}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}` }); }
  catch { return { ok: false, items: [], message: navigator.onLine === false ? OFFLINE : BUSY }; }
  if (reply.status !== 200 || !Array.isArray(reply.json?.products)) return { ok: false, items: [], message: BUSY };
  const items = reply.json.products.map(p => productFrom(p.code, { status: 1, product: p })).filter(r => r.ok).map(r => item(r.product));
  return { ok: true, items, message: items.length ? '' : 'No product with calories matches that.' };
}

export const suggestFoods = () => [];

// Formulas exactly as written in the plan.
const round = n => Math.max(1200, Math.round(n / 10) * 10);
export function maintenance({ sex, age, cm, kg }) {
  return round(sex === 'male' ? 753.07 - 10.83 * age + 6.5 * cm + 14.1 * kg : 584.9 - 7.01 * age + 5.72 * cm + 11.71 * kg);
}
export function resting({ sex, age, cm, kg }) {
  return round(10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161));
}
const dayNumber = key => Math.round(Date.parse(key + 'T12:00:00Z') / 864e5);
// Least squares of weight on the day: kg per day, and its standard error.
export function trend(weights) {
  const pts = Object.entries(weights).map(([k, w]) => [dayNumber(k), w.kg]).sort((a, b) => a[0] - b[0]);
  const n = pts.length;
  if (n < 2) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  const slope = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx;
  const sse = pts.reduce((a, p) => a + (p[1] - my - slope * (p[0] - mx)) ** 2, 0);
  return { slope, se: n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : null, line: x => my + slope * (dayNumber(x) - mx) };
}
export function realBurn(days, weights, today) {
  const to = dayNumber(today), eatenOn = new Map();
  for (const [k, d] of Object.entries(days)) if (d.foods.length && k < today) eatenOn.set(dayNumber(k), d.foods.reduce((s, f) => s + Math.round(f.kcal * f.qty), 0));
  const recent = Object.fromEntries(Object.entries(weights).filter(([k]) => dayNumber(k) > to - 28 && dayNumber(k) <= to));
  const at = Object.keys(recent).map(dayNumber).sort((a, b) => a - b);
  const span = at.length ? at[at.length - 1] - at[0] : 0;
  if (at.length < 8 || span < 14) return { ok: false, message: `Needs 8 weigh-ins over at least 14 days. So far: ${at.length} over ${span}.` };
  let logged = 0, sum = 0;
  for (let d = at[0]; d < at[at.length - 1]; d++) if (eatenOn.has(d)) { logged++; sum += eatenOn.get(d); }
  if (logged < span * 0.8) return { ok: false, message: `Needs food logged on 80% of those days. So far: ${logged} of ${span}.` };
  const t = trend(recent);
  const mid = sum / logged - t.slope * 7700, half = Math.max(100, 1.96 * t.se * 7700);
  if (half > 400) return { ok: false, message: "Your weigh-ins aren't steady enough yet to give a useful range." };
  return { ok: true, low: Math.round((mid - half) / 10) * 10, high: Math.round((mid + half) / 10) * 10, days: span, logged, weighIns: at.length };
}
