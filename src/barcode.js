// Barcodes from a photo, and one lookup at Open Food Facts when the person asks for it.
import { getAsset } from './assets.js';
import { sizeOf, makeCanvas } from './image.js';
import { kjToKcal } from './calc.js';

export const OFF_MESSAGES = {
  offline: 'Looking up a barcode needs the internet. You can scan the nutrition label instead.',
  notFound: "That barcode isn't in Open Food Facts. Scan the nutrition label instead.",
  noCalories: 'Open Food Facts has no calories for this product. Scan the nutrition label instead.',
  busy: "Open Food Facts didn't answer. Wait a minute and try again, or scan the nutrition label.",
};
export const OFF_CREDIT = 'From Open Food Facts, entered by volunteers. Check it against the package.';
const FIELDS = 'code,product_name,brands,quantity,serving_size,serving_quantity,nutriments';

// EAN-8, UPC-A, EAN-13 and ITF-14 check digit.
export function checkDigitOk(code) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

let prepared = null;
async function engine() {
  prepared ||= getAsset('zxing_reader.wasm', 'bytes').then(async bytes => {
    await globalThis.ZXingWASM.prepareZXingModule({ overrides: { wasmBinary: bytes.buffer }, fireImmediately: true });
  }).catch(e => { prepared = null; throw e; });
  await prepared;
  return globalThis.ZXingWASM;
}

export async function readBarcodes(img) {
  const zxing = await engine();
  const { w, h } = sizeOf(img);
  const codes = new Set();
  for (const limit of [1600, 1000]) {
    const k = Math.min(1, limit / Math.max(w, h));
    const c = makeCanvas(w * k, h * k), g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const found = await zxing.readBarcodes(g.getImageData(0, 0, c.width, c.height), { tryHarder: true, formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], maxNumberOfSymbols: 3 });
    for (const f of found) if (f.isValid && checkDigitOk(f.text)) codes.add(f.text);
    if (codes.size) break;
  }
  return [...codes];
}

const number = x => {
  const n = typeof x === 'string' && x.trim() !== '' ? Number(x) : x;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round1 = n => (n === null ? null : Math.round(n * 10) / 10);

// What the reply says, per 100 g or 100 ml. Missing stays missing.
export function productFrom(code, reply) {
  if (!reply || reply.status !== 1 || !reply.product) return { ok: false, reason: 'notFound' };
  const p = reply.product, n = p.nutriments || {};
  let kcal = number(n['energy-kcal_100g']), note = null;
  if (kcal === null) {
    const kj = number(n['energy-kj_100g']) ?? number(n.energy_100g);
    if (kj !== null) { kcal = kjToKcal(kj); note = `Worked out from ${kj} kJ per 100 g ÷ 4.184.`; }
  }
  if (kcal === null) return { ok: false, reason: 'noCalories' };
  const text = x => (typeof x === 'string' ? x.slice(0, 120) : '');
  const serving = number(p.serving_quantity);
  return {
    ok: true,
    product: {
      code, name: text(p.product_name), brand: text(p.brands), quantity: text(p.quantity), servingText: text(p.serving_size),
      servingGrams: serving !== null && serving > 0 && serving <= 5000 ? serving : null,
      per100: { kcal: Math.round(kcal), p: round1(number(n.proteins_100g)), c: round1(number(n.carbohydrates_100g)), f: round1(number(n.fat_100g)) },
      doubleCheck: kcal > 900, // pure fat is about 900 per 100 g, so more is impossible
      note,
    },
  };
}

const CACHE = 'calorie-tracker-2-barcodes';
const readCache = storage => { try { return JSON.parse(storage.getItem(CACHE)) || {}; } catch { return {}; } };

export async function lookupBarcode(code, { fetch = (...a) => globalThis.fetch(...a), online = () => navigator.onLine, storage = null, timeout = 12000 } = {}) {
  if (!checkDigitOk(code)) return { ok: false, reason: 'badCode' };
  const cached = storage && readCache(storage)[code];
  if (cached && number(cached?.per100?.kcal) !== null) return { ok: true, product: cached };
  if (!online()) return { ok: false, reason: 'offline' };
  const url = `https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`;
  const get = async headers => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, { headers, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.status === 404) return { status: 0 };
      if (!res.ok) return null;
      return await res.json();
    } finally { clearTimeout(timer); }
  };
  let reply = null;
  try {
    reply = await get({ 'X-User-Agent': 'CalorieTracker/2.0' });
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, reason: 'busy' };
    if (!online()) return { ok: false, reason: 'offline' };
    // Some networks refuse the extra header: try once without it.
    try { reply = await get({}); } catch { return { ok: false, reason: online() ? 'busy' : 'offline' }; }
  }
  if (!reply) return { ok: false, reason: 'busy' };
  const out = productFrom(code, reply);
  if (out.ok && storage) {
    try {
      const all = readCache(storage);
      all[code] = out.product;
      storage.setItem(CACHE, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-200))));
    } catch { /* a full store only means no cache */ }
  }
  return out;
}
