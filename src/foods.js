// Search over the bundled USDA foods. Nothing here contains a nutrient value.
import { COMMON } from './common-foods.js';

// Words people type that the USDA descriptions spell differently. Words only.
const SYNONYMS = {
  fry: [['fry'], ['fried', 'potato']], diet: [['diet'], ['low', 'calorie']], toast: [['toast'], ['bread', 'toasted']], soda: [['soda'], ['carbonated']],
  coke: [['coke'], ['cola']], oj: [['orange', 'juice']], yoghurt: [['yogurt']], yogourt: [['yogurt']],
  burger: [['burger'], ['hamburger']], mince: [['mince'], ['ground']], prawn: [['shrimp']], oatmeal: [['oatmeal'], ['oat']],
  porridge: [['porridge'], ['oat']], courgette: [['zucchini']], aubergine: [['eggplant']], capsicum: [['pepper']],
  coriander: [['coriander'], ['cilantro']], rocket: [['arugula'], ['rocket']], soya: [['soy']],
};

// Everyday plain foods to show first. Each id was picked by reading its description in FOOD_DES.txt.
export const BOOST = [
  '09040', '01123', '01129', '01128', '01132', '05064', '05747', '20045', '20037', '08121', '09003', '16098', '16097', '04053',
  '01077', '01079', '01082', '01085', '15236', '15237', '15086', '11090', '11091', '21138', '18075', '18069', '20121', '20321',
  '23568', '23573', '01009', '01256', '01117', '14209', '14355', '09206', '09200', '09050', '09316', '09132', '09037',
  '15271', '15151', '11529', '11124', '11205', '11252', '11457', '11282', '11508', '11674', '12061', '12155', '16015', '01001', '19335', '19296',
  '04025', '14003', '14096', '14106', '10862', '15121', '15126', '05220', '16126', '19095', '21228', '14400', '09326', '09252',
  '20137', '16158', '11260', '11821', '09176', '09266',
  '13451', '11168', '21471', '21469', '14416', '18070', '18076', '14091', '14016', '21299', '21224', '21486', '21082',
  '07029', '19034', '19035', '08013', '08020', '08037', '19411', '01012', '01015', '21379', '21140', '15128', '18301', '05103',
  '18001', '19120', '16139', '14639', '12118',
];

// When USDA has no such drink, show nothing rather than something that merely shares both words.
const PLANT_MILK = /^(oat|hemp|pea|cashew|almond|rice|soy|soya|coconut)$/;
export const NO_MATCH = 'Nothing in the USDA list matches that. Try fewer words, scan the label, or type it in.';

export function stem(w) {
  if (/^(cookie|brownie|smoothie|veggie|gummie)s$/.test(w)) return w.slice(0, -1);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('oes')) return w.slice(0, -2);
  if (w.length > 4 && /(ch|sh|ss|x)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 2 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
export const tokens = s => s.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

// "eggs" and "egg" are one phrase.
export const phraseKey = text => tokens(text).map(stem).join(' ');
const BY_PHRASE = new Map(), BY_ID = new Map();
for (const entry of COMMON) {
  for (const phrase of entry.phrases) BY_PHRASE.set(phraseKey(phrase), entry);
  if (!BY_ID.has(entry.id)) BY_ID.set(entry.id, entry);
}
export const commonFor = text => BY_PHRASE.get(phraseKey(text)) || null;

export function buildIndex(data) {
  const boostRank = new Map(BOOST.map((id, i) => [id, BOOST.length - i]));
  return data.foods.map(row => {
    const [id, name, common, g, kcal, p, f, c, portions] = row;
    const words = tokens(name + ' ' + common);
    if (words.includes('soymilk')) words.push('soy', 'milk');
    const group = data.groups[g];
    let score = -name.length / 8;
    if (/\b(?:Mc)?[A-Z][A-Z'&]{2,}/.test(name.replace(/\b(USDA|NFS|UHT)\b/g, ''))) score -= 40; // brand names are written in capitals
    if (group === 'Baby Foods') score -= 40;
    if (group === 'Restaurant Foods') score -= 10;
    if (group === 'American Indian/Alaska Native Foods') score -= 30;
    return {
      food: { id, name, group, kcal, p, f, c, portions },
      words, stems: words.map(stem), score, boost: boostRank.get(id) || 0,
    };
  });
}

// 2: the word itself, 1: the start of a word, 0: no match.
function matchWord(item, w) {
  let best = 0;
  for (let i = 0; i < item.words.length; i++) {
    if (item.stems[i] === w || item.words[i] === w) return 2;
    if (item.words[i].startsWith(w)) best = 1;
  }
  return best;
}

export function search(index, query, limit = 30) {
  const q = tokens(query).map(raw => ({ raw, alts: SYNONYMS[stem(raw)] || [[stem(raw)], [raw]] }));
  if (!q.length) return [];
  // "oat milk" means that drink, so the two words have to sit together.
  const at = q.findIndex((x, i) => x.raw === 'milk' && i > 0 && PLANT_MILK.test(q[i - 1].raw));
  const plant = at > 0 ? q[at - 1].raw.replace('soya', 'soy') : null;
  const drink = plant && new RegExp(`\\b${plant} ?milk\\b`);
  const hits = [];
  for (const item of index) {
    if (drink && !drink.test(item.words.join(' '))) continue;
    let exact = true, score = item.score, ok = true;
    for (const { alts } of q) {
      let best = 0, first = false;
      for (const alt of alts) {
        const m = Math.min(...alt.map(w => matchWord(item, w)));
        if (m > best) best = m;
        if (m && alt.includes(item.stems[0])) first = true;
      }
      if (!best) { ok = false; break; }
      if (best < 2) exact = false;
      score += best * 10 + (first ? 20 : 0);
    }
    // Baby food and candy never come before the plain food, unless picked out above.
    // A plain search for "salad" is not asking for dressing.
    const junk = (!item.boost && (item.food.group === 'Baby Foods' || /^candies\b/i.test(item.food.name)))
      || (q.length === 1 && q[0].raw.startsWith('salad') && /^salad dressing/i.test(item.food.name));
    if (ok) hits.push({ item, exact, score, junk });
  }
  hits.sort((a, b) => (a.junk - b.junk) || (b.exact - a.exact) || (b.item.boost > 0) - (a.item.boost > 0) || (b.score - a.score) || (b.item.boost - a.item.boost) || a.item.food.id.localeCompare(b.item.food.id));
  const found = hits.map(h => h.item.food);
  // The food most people mean by exactly these words comes first.
  const known = commonFor(query);
  if (known) {
    const food = foodById(index, known.id);
    if (food) return [food, ...found.filter(f => f !== food)].slice(0, limit);
  }
  return found.slice(0, limit);
}

const ids = new WeakMap();
export function foodById(index, id) {
  if (!ids.has(index)) ids.set(index, new Map(index.map(item => [item.food.id, item.food])));
  return ids.get(index).get(id) || null;
}

// ---------- portions ----------
// One portion as { label, grams }: "1 large", "2 tbsp", "1 slice". Words and weights are USDA's.
const tidy = desc => desc.replace(/\s*\([^()]*(?:"|\bdia\b|\blong\b)[^()]*(?:\([^()]*\))?[^()]*\)/g, '').replace(/, bone and skin removed/, '').replace(/\s*\((yield|approx|NLEA)[^)]*\)?/gi, '').replace(/,?\s*NLEA serving/i, ' serving').trim() || desc;
export const asPortion = ([amount, desc, grams]) => ({ label: `${amount} ${tidy(desc)}`, grams });
export function findPortion(food, start) {
  const want = start.toLowerCase();
  const exact = food.portions.find(([a, d]) => d.toLowerCase() === want || `${a} ${d}`.toLowerCase() === want);
  return exact || food.portions.find(([a, d]) => d.toLowerCase().startsWith(want) || `${a} ${d}`.toLowerCase().startsWith(want)) || null;
}
// One of what a portion counts: "6 pieces" (96 g) gives "1 piece" (16 g).
export function onePiece([amount, desc, grams]) {
  if (amount === 1 && !/^\d/.test(desc)) return asPortion([1, desc, grams]);
  const n = /^\d+(\.\d+)?/.exec(desc)?.[0];
  const count = amount === 1 && n ? Number(n) : amount;
  const word = desc.replace(/^\d+(\.\d+)?\s*/, '').replace(/ies\b/, 'y').replace(/s\b/, '');
  return { label: `1 ${tidy(word)}`, grams: Math.round(grams / count * 10) / 10 };
}

const HUNDRED = Object.freeze({ label: '100 g', grams: 100 });
const NEVER = /package|\bloaf\b|\bhead\b|bunch|quart|\blb\b|\bpint\b|gallon|whole|recipe|yields?\b|\bpizza\b|\bpie\b|\bcake,/i;

/** The portion most people mean, else 100 g. Never a weight USDA doesn't give. */
export function normalPortion(food) {
  if (!food?.portions?.length) return { ...HUNDRED };
  const known = BY_ID.get(food.id);
  if (known) {
    if (known.normal === '100') return { ...HUNDRED };
    const many = /^(\d+(?:\.\d+)?)\*(.+)$/.exec(known.normal);
    const p = findPortion(food, many ? many[2] : known.normal);
    if (p && many) {
      const one = onePiece(p), n = Number(many[1]), name = one.label.replace(/^1 /, '');
      return { label: `${n} ${name}${n > 1 && name === 'piece' ? 's' : ''}`, grams: Math.round(one.grams * n * 10) / 10 };
    }
    if (p) return asPortion(p);
  }
  const usable = food.portions.filter(([, d]) => !NEVER.test(d));
  const first = (...res) => {
    for (const re of res) { const p = usable.find(([, d]) => re.test(d)); if (p) return asPortion(p); }
    return null;
  };
  const g = food.group;
  const eggs = /^Egg,/.test(food.name) ? first(/^large/) : null;
  const slices = /^(Bread|Pizza)\b|luncheon|, sliced/i.test(food.name) || g === 'Sausages and Luncheon Meats' ? first(/^slice(?!, (thin|very))/) : null;
  const one = eggs || slices || first(/^medium/, /^serving medium/, /^(sandwich|item|burrito|each|taco|bar|cookie|bagel|muffin|piece|patty|link|fillet|frankfurter|croissant, medium|pancake|waffle|tortilla|roll|doughnut)\b/);
  if (one) return one;
  const sub = usable.find(([a, d]) => `${a} ${d}`.toLowerCase().startsWith('6 inch sub'));
  if (sub) return asPortion(sub);
  const glass = g === 'Beverages' && usable.find(([a, d]) => a >= 8 && a <= 16 && /^fl oz/i.test(d));
  if (glass) return asPortion(glass);
  if (g === 'Beverages') return first(/^can\b|^can or bottle \(12/, /^cup/, /^serving 12/) || first(/fl oz/) && { label: '8 fl oz', grams: Math.round(first(/fl oz/).grams / Number(first(/fl oz/).label.split(' ')[0]) * 80) / 10 } || { ...HUNDRED };
  if (/^(Fats and Oils|Sweets|Spices and Herbs|Soups, Sauces, and Gravies)$/.test(g)) return first(/^serving/, /^tbsp|^tablespoon/, /^cup/) || { ...HUNDRED };
  if (/^(Snacks|Nut and Seed Products)$/.test(g) || /^Cheese/.test(food.name)) return first(/^slice/, /^oz\b/, /^serving/, /^cup/) || { ...HUNDRED };
  return first(/^serving(?! packet)/, /^slice/, /^cup(?!, (dry|pureed|melted|crumbs))/) || first(/^oz\b/) && /Products$/.test(g) && asPortion([3, 'oz', 85]) || { ...HUNDRED };
}

export const isOldBrandFood = food => food.group === 'Restaurant Foods' || food.group === 'Fast Foods' || /\b[A-Z][A-Z'&]{2,}/.test(food.name.replace(/\b(USDA|NFS|UHT)\b/g, ''));

// Nutrients for a number of grams, from the per-100 g figures.
export const forGrams = (food, grams) => ({
  kcal: food.kcal * grams / 100, p: food.p * grams / 100, c: food.c * grams / 100, f: food.f * grams / 100,
});
export function portionLabel([amount, desc, grams]) {
  return `${amount} ${desc} (${grams} g)`;
}
