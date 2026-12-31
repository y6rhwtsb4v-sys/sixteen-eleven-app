// Reads a nutrition label from the words found on it. Pure: words in, values out.
// A value nobody read stays empty. The arithmetic is only ever used to choose between readings.
import { normalizeText, union, zoomValue, wholeAgrees } from './parse-fitness.js';
import { kjToKcal } from './calc.js';

export const MACROS = ['fat', 'carbs', 'protein'];
const FIELDS = ['kcal', ...MACROS];
const DAILY = { fat: [78, 65], carbs: [275, 300] };
const LIMIT = { kcal: 5000, fat: 1000, carbs: 1000, protein: 1000 };

const word = s => normalizeText(s).replace(/\//g, '');

// Rows of words, with a slightly tilted photo levelled first.
function rowsOf(words, slope) {
  const list = words.filter(w => w.text.trim() && (/\d/.test(w.text) || /[a-z]{2}/i.test(w.text)))
    .map(w => { const dy = slope * (w.x0 + w.x1) / 2; return { w, x0: w.x0, x1: w.x1, y0: w.y0 - dy, y1: w.y1 - dy }; });
  const rows = [];
  for (const t of list.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1))) {
    const c = (t.y0 + t.y1) / 2;
    const row = rows.find(r => Math.abs(r.c - c) < 0.5 * Math.min(r.h, t.y1 - t.y0));
    if (row) { row.items.push(t); }
    else rows.push({ c, h: t.y1 - t.y0, items: [t] });
  }
  for (const r of rows) r.items.sort((a, b) => a.x0 - b.x0);
  return rows.sort((a, b) => a.c - b.c);
}

// The box of just the digits, cut where a unit is attached.
function digitBox(w, figure = null) {
  const chars = [];
  for (const s of w.symbols || []) for (const ch of s.text) chars.push({ ch, s });
  const whole = { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 };
  if (chars.map(c => c.ch).join('') !== w.text) return whole;
  // with two figures in one word ("676kJ/162kcal"), the one that was taken
  const m = figure && w.text.includes(figure) ? { index: w.text.indexOf(figure), 0: figure } : w.text.match(/[\dOo][\d.,Oo]*/);
  if (!m) return whole;
  const from = m.index, to = m.index + m[0].length;
  return { x0: from === 0 ? w.x0 : chars[from].s.x0, x1: to === w.text.length ? w.x1 : chars[to - 1].s.x1, y0: w.y0, y1: w.y1 };
}

const GRAMS = /^[([|]?((?:\d+|[Oo])(?:[.,]\d+)?)[¢]?\s*(mg|g|G)?[)\]|.,*]*$/;
// Every value a printed weight could be. A "g" is often read as a trailing 9.
export function weightReadings(text) {
  const m = text.replace(/¢/g, '').match(GRAMS);
  if (!m || (m[2] || '').toLowerCase() === 'mg') return [];
  const digits = m[1].replace(/[Oo]/g, '0').replace(',', '.');
  const out = [{ value: Number(digits), asRead: true, unit: !!m[2] }];
  // Not for "30.9g": a misread "g" would not leave a unit behind a decimal place.
  if (digits.length > 1 && digits.endsWith('9') && !(m[2] && digits.includes('.'))) {
    const cut = digits.slice(0, -1).replace(/\.$/, '');
    if (/^\d+(\.\d+)?$/.test(cut) && !/^0\d/.test(cut)) out.push({ value: Number(cut), asRead: false, unit: false });
  }
  return out;
}

function columnsOf(passes) {
  for (const pass of passes) {
    for (const row of rowsOf(pass.words, pass.slope || 0)) {
      const items = row.items;
      const pers = [];
      items.forEach((t, i) => {
        if (word(t.w.text) !== 'per') return;
        const rest = items.slice(i + 1, i + 4).map(x => x.w.text.toLowerCase()).join(' ');
        pers.push({ x: t.x0, hundred: /^100 ?(g|ml)\b/.test(rest) ? (/^100 ?ml/.test(rest) ? '100ml' : '100g') : null, rest });
      });
      const hundred = pers.find(p => p.hundred);
      if (!hundred) continue;
      const other = pers.find(p => p !== hundred && !p.hundred);
      const cols = [{ per: hundred.hundred, x: hundred.x }];
      let serving = null;
      if (other) {
        cols.push({ per: 'serving', x: other.x });
        const m = other.rest.match(/^(\d+(?:\.\d+)?) ?(g|ml)\b/);
        if (m) serving = { amount: Number(m[1]), unit: m[2] === 'ml' ? 'mL' : 'g', text: `${m[1]}${m[2] === 'ml' ? 'ml' : 'g'} serving` };
      }
      cols.sort((a, b) => a.x - b.x);
      return { cols, serving };
    }
  }
  return { cols: [{ per: 'serving', x: 0 }], serving: null };
}

const columnAt = (cols, x) => {
  let at = 0;
  for (let i = 1; i < cols.length; i++) if (x >= cols[i].x - 0.2 * (cols[i].x - cols[i - 1].x)) at = i;
  return at;
};

function fieldOfRow(names) {
  const s = names.join(' ').replace(/^(\w{1,2} )+/, '');
  if (/^(total )?fat\b/.test(s)) return 'fat';
  if (/^(total )?(carbohydrate|carbohydrates|carbs|carb)\b/.test(s)) return 'carbs';
  if (/^protein\b/.test(s)) return 'protein';
  if (/^(calories|calorie|energy)\b/.test(s)) return 'kcal';
  return null;
}

// One pass: for each column and field, the word read there (and the % daily value beside it).
function readPass(pass, cols) {
  const found = cols.map(() => ({}));
  const pct = cols.map(() => ({}));
  const lines = cols.map(() => ({}));
  for (const row of rowsOf(pass.words, pass.slope || 0)) {
    const items = row.items;
    const names = items.map(t => word(t.w.text)).filter(x => /^[a-z]+( [a-z]+)*$/.test(x) && x.length > 1);
    const field = fieldOfRow(names);
    if (!field) continue;
    const start = items.findIndex(t => /^(total|fat|carbohydrate|carbohydrates|carbs|carb|protein|calories|calorie|energy)\b/.test(word(t.w.text)));
    const rest = items.slice(start + 1);
    // Per column: the row's name words plus that column's own words.
    const asBox = t => ({ x0: t.w.x0, y0: t.w.y0, x1: t.w.x1, y1: t.w.y1 });
    cols.forEach((col, ci) => {
      const firstValue = rest.findIndex(t => /\d/.test(t.w.text));
      const names = items.slice(0, start + 1 + Math.max(0, firstValue));
      const own = rest.slice(Math.max(0, firstValue)).filter(t => columnAt(cols, t.x0) === ci);
      if (own.length) lines[ci][field] ||= [...names, ...own].map(asBox).reduce(union);
    });
    if (field === 'kcal') {
      const fromFat = rest.findIndex((t, i) => /^(calories|calorie)$/.test(word(t.w.text)) && word(rest[i + 1]?.w.text || '') === 'from');
      const usable = fromFat < 0 ? rest : rest.slice(0, fromFat);
      const bare = [];
      usable.forEach((t, i) => {
        const text = t.w.text;
        const next = usable[i + 1]?.w.text || '';
        const kcal = text.match(/(\d+(?:[.,]\d+)?)[^\dA-Za-z]{0,2}k?cal/i) || (/^[^\dA-Za-z]{0,2}kcal/i.test(next) && text.match(/(\d+)$/));
        const kj = text.match(/(\d+(?:[.,]\d+)?)\s*k[J|)\]]/i) || (/^k[J|)\]]/i.test(next) && text.match(/(\d+)$/));
        const col = columnAt(cols, t.x0);
        if (kcal) found[col].kcal = { text: kcal[1], w: t.w };
        else if (kj) found[col].kj ||= { text: kj[1], w: t.w };
        else if (/^\d{1,4}$/.test(text)) bare.push({ col, w: t.w, text });
      });
      // "Calories 230" with no unit
      for (const b of bare) if (!found[b.col].kcal && !found[b.col].kj) found[b.col].kcal = { text: b.text, w: b.w };
      continue;
    }
    for (const t of rest) {
      const col = columnAt(cols, t.x0);
      const percent = t.w.text.match(/^(\d{1,3})%$/);
      if (percent) { if (pct[col][field] === undefined) pct[col][field] = Number(percent[1]); continue; }
      if (!found[col][field] && weightReadings(t.w.text).length) found[col][field] = { text: t.w.text, w: t.w };
    }
  }
  return { found, pct, lines };
}

// 100 g of food cannot hold more than about 100 g of fat, carbs and protein together.
const PER_100_MAX = 101;
// A lost decimal point ("8.1" read as "81") breaks that, or the calorie arithmetic. Offer it back; never apply it.
function flagImpossible(per, fields) {
  const k = fields.kcal.value;
  const known = MACROS.filter(f => fields[f].value !== null);
  const grams = known.reduce((s, f) => s + fields[f].value, 0);
  const energy = known.reduce((s, f) => s + fields[f].value * (f === 'fat' ? 9 : 4), 0);
  const tooHeavy = per !== 'serving' && (grams > PER_100_MAX || known.some(f => fields[f].value > 100));
  const tooMuch = k !== null && energy > k + Math.max(25, k * 0.2);
  const tooLittle = k !== null && known.length === MACROS.length && energy < k - Math.max(25, k * 0.2);
  if (!tooHeavy && !tooMuch && !tooLittle) return;
  for (const f of known) {
    const out = fields[f];
    out.status = 'check';
    if (Number.isInteger(out.value) && out.value >= 10) out.alternatives = [...new Set([...out.alternatives, out.value / 10])];
    out.why = tooHeavy ? 'more grams than 100 g of food can hold; a decimal point may be missing' : "doesn't add up with the calories; a decimal point may be missing";
  }
}

const blank = () => ({ value: null, status: 'check', alternatives: [], box: null, why: null });
const boxOf = (list, two) => list.map(x => digitBox(x.w, two ? x.text.match(/^\d+(?:[.,]\d+)?$/)?.[0] : null)).reduce((a, b) => (a && (b.x1 - b.x0) * (b.y1 - b.y0) <= (a.x1 - a.x0) * (a.y1 - a.y0) ? a : b), null);

// Candidate values for one field from all passes.
// How a weight can be printed: US labels use whole grams (fat under 5 g in half grams, 21 CFR 101.9);
// other labels have at most one decimal. "2.59" or "59.98" is a "g" read as a 9.
export function printable(field, value, us) {
  if (field === 'kcal') return true;
  if (!us) return Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;
  return field === 'fat' && value < 5 ? Number.isInteger(value * 2) : Number.isInteger(value);
}
const isUs = passes => passes.some(p => /serving size|daily value/.test(normalizeText(p.words.map(w => w.text).join(' '))));

function candidates(reads, field, us) {
  const map = new Map();
  for (const r of reads) {
    if (!r) continue;
    const values = field === 'kcal' ? [{ value: Number(r.text.replace(',', '.')), asRead: true }] : weightReadings(r.text);
    for (const v of values) {
      if (!(v.value >= 0 && v.value <= LIMIT[field]) || !printable(field, v.value, us)) continue;
      const c = map.get(v.value) || { value: v.value, passes: 0, asRead: 0, withUnit: 0 };
      c.passes++;
      if (v.asRead) c.asRead++;
      if (v.unit) c.withUnit++;
      map.set(v.value, c);
    }
  }
  // Weights are printed with a unit, so where some passes read one, a different figure without it is a misread.
  const all = [...map.values()];
  const anyUnit = all.some(c => c.withUnit);
  for (const c of all) c.stray = field !== 'kcal' && anyUnit && !c.withUnit && c.asRead === c.passes;
  return all.sort((a, b) => b.withUnit - a.withUnit || b.asRead - a.asRead || b.passes - a.passes);
}

const fitsDaily = (field, value, pct) => pct === undefined || !DAILY[field] || DAILY[field].some(dv => Math.abs((value / dv) * 100 - pct) <= 1);
const fitsEnergy = (kcal, f, c, p) => Math.abs(9 * f + 4 * c + 4 * p - kcal) <= Math.max(25, kcal * 0.2);

// Do the close-up reads of this spot back the value up?
function zoomAgrees(reads, value, field) {
  if (!reads) return false;
  let yes = 0, no = 0;
  for (const r of reads) {
    const v = zoomValue(r.text);
    if (v === null) continue;
    const s = String(v);
    const ok = v === value || (field !== 'kcal' && s.length > 1 && s.endsWith('9') && Number(s.slice(0, -1)) === value);
    if (ok) yes++; else no++;
  }
  return yes >= 2 && yes > no;
}

// With the phone's reader as the first reader, the close-ups look at the whole printed word, unit included,
// and every one of them that reads anything must read the same figure.
// The close-up reader often takes a printed "g" for a 9 or an 8. That is allowed for only when the phone's
// reader saw the "g" and the picture holds no more shapes than it read (so no digit can have been lost).
export function sameReading(reads, value, field) {
  let yes = 0;
  for (const r of reads || []) {
    let text = String(r.text).replace(/\s+/g, '').replace(/^[.,]+|[.,]+$/g, '');
    // "0g" is printed on many labels, and its zero is as often read as a letter O
    if (value === 0 && reads.unit) text = text.replace(/^[Oo](?=g?$)/, '0');
    if (!text) continue;
    const m = text.match(field === 'kcal' ? /^(\d+(?:[.,]\d+)?)$/ : /^(\d+(?:[.,]\d+)?)g?$/);
    let same = !!m && Number(m[1].replace(',', '.')) === value;
    const bare = text.replace(/g$/, '');
    if (!same && reads.unit && !reads.extra && /^\d+([.,]\d+)?[89]$/.test(bare)) {
      same = Number(bare.slice(0, -1).replace(',', '.')) === value;
    }
    if (!same) return false;
    yes++;
  }
  return yes >= 2 && !reads?.extra && wholeAgrees(reads.whole, value);
}

/**
 * passes: [{words, slope}]. zooms: {key: [{text, conf}]} of close-up reads for the targets
 * returned by an earlier call. Without close-up reads nothing is marked "clear".
 */
export function parseLabel(passes, { zooms = {}, two = false } = {}) {
  const serving = servingOf(passes, zooms.serving);
  const { cols, serving: headerServing } = columnsOf(passes);
  const reads = passes.map(p => readPass(p, cols));
  const us = isUs(passes);
  const targets = [];

  const columns = cols.map((col, ci) => {
    const fields = {};
    const seen = {};
    for (const field of FIELDS) {
      const list = reads.map(r => r.found[ci][field]).filter(Boolean);
      seen[field] = { list, cand: candidates(list, field, us), pct: reads.map(r => r.pct[ci][field]).filter(x => x !== undefined) };
      fields[field] = blank();
      if (list.length) {
        const key = col.per + ':' + field;
        fields[field].box = boxOf(list, two);
        const w = list[0].w;
        targets.push(two && field !== 'kcal' ? { key, box: { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 }, word: w.text, digits: fields[field].box } : { key, box: fields[field].box });
        // the whole line, name included, to show beside the number
        const line = reads.map(r => r.lines[ci][field]).find(Boolean);
        fields[field].context = line ? union(line, fields[field].box) : fields[field].box;
      }
    }
    // Calories shown only in kilojoules are converted, and said so.
    if (!seen.kcal.list.length) {
      const kj = reads.map(r => r.found[ci].kj).filter(Boolean);
      if (kj.length) {
        const value = Number(kj[0].text.replace(',', '.'));
        fields.kcal = { value: kjToKcal(value), status: 'check', alternatives: [], box: boxOf(kj), why: `worked out from ${value} kJ ÷ 4.184` };
      }
    }

    // A % Daily Value narrows the choices to those that match it.
    const pool = {};
    for (const field of MACROS) {
      const { cand, pct } = seen[field];
      const common = pct.length ? pct.sort((a, b) => pct.filter(x => x === b).length - pct.filter(x => x === a).length)[0] : undefined;
      const usable = cand.filter(c => !c.stray);
      const matching = usable.filter(c => fitsDaily(field, c.value, common));
      pool[field] = { list: matching.length ? matching : usable, pct: common, dailyOk: common !== undefined && matching.length > 0, dailyBad: common !== undefined && cand.length > 0 && !matching.length };
    }

    const kcals = seen.kcal.cand;
    const combos = [];
    if (MACROS.every(f => pool[f].list.length && !pool[f].dailyBad)) {
      const kcalList = kcals.length ? kcals : (fields.kcal.value !== null ? [{ value: fields.kcal.value }] : []);
      for (const k of kcalList) for (const f of pool.fat.list) for (const c of pool.carbs.list) for (const p of pool.protein.list) {
        if (fitsEnergy(k.value, f.value, c.value, p.value) && !(col.per !== 'serving' && f.value + c.value + p.value > PER_100_MAX)) combos.push({ kcal: k, fat: f, carbs: c, protein: p });
      }
    }
    const fit = combos.length === 1 ? combos[0] : null;

    for (const field of FIELDS) {
      const { cand } = seen[field];
      if (!cand.length) continue;
      // With several fitting combinations, show the best-read one of them.
      const chosen = fit ? fit[field] : (combos[0]?.[field] ?? (field === 'kcal' ? cand[0] : pool[field].list[0]));
      if (!chosen) continue;
      const out = fields[field];
      out.value = chosen.value;
      out.alternatives = cand.filter(c => c.value !== chosen.value).map(c => c.value);
      const close = zooms[col.per + ':' + field];
      const enough = two ? sameReading(close, chosen.value, field) : chosen.passes >= 2 && zoomAgrees(close, chosen.value, field);
      // Calories are the number that matters most: no pass may have read anything else.
      const sole = field !== 'kcal' || cand.length === 1;
      out.status = fit && enough && sole ? 'clear' : 'check';
      const bits = [];
      if (field !== 'kcal' && pool[field].dailyOk && fitsDaily(field, chosen.value, pool[field].pct)) bits.push(`matches ${pool[field].pct}% Daily Value`);
      if (field !== 'kcal' && pool[field].dailyBad) bits.push(`does not match ${pool[field].pct}% Daily Value`);
      if (fit) bits.push('adds up with the calories');
      out.why = bits.join(', ') || null;
    }
    // Only say what is true of the numbers actually shown.
    if (!fit && fields.kcal.value !== null && MACROS.every(f => fields[f].value !== null)) {
      const adds = fitsEnergy(fields.kcal.value, fields.fat.value, fields.carbs.value, fields.protein.value);
      if (!adds) fields.kcal.why = "fat, carbs and protein don't add up to this";
      else if (combos.length > 1) {
        for (const f of FIELDS) if (new Set(combos.map(c => c[f].value)).size > 1) fields[f].why = 'more than one reading fits. Check the picture';
      }
    }
    flagImpossible(col.per, fields);
    return { per: col.per, ...fields };
  }).filter(c => FIELDS.some(f => c[f].value !== null));

  if (serving?.zoomBox) targets.push({ key: 'serving', box: serving.zoomBox, anyText: true });
  if (two && serving) {
    const again = (zooms.serving || []).map(r => weightIn(r.text).amount).filter(a => a !== null);
    const same = serving.amount !== null && again.length >= 2 && again.every(a => a === serving.amount);
    serving.status = same ? 'clear' : 'check';
    if (same) serving.alternatives = [];
  }
  return { columns, serving: serving || (headerServing && { ...headerServing, status: 'check', alternatives: [], box: null }), targets };
}

// "Serving size 2/3 cup (55g)"
const WEIGHT = /\(\s*(\d+(?:[.,]\d+)?)\s*(g|m[lL]|oz)?\s*\)?/;
function weightIn(text) {
  const m = text.match(WEIGHT);
  if (!m) return { amount: null, unit: null, explicit: false, raw: null, match: null };
  const raw = Number(m[1].replace(',', '.'));
  if (m[2]) return { amount: raw, unit: m[2].toLowerCase() === 'ml' ? 'mL' : m[2], explicit: true, raw, match: m[0] };
  // A serving weight always has a unit, so a trailing 9 with none is a misread "g".
  const fixed = /\d9$/.test(m[1]);
  return { amount: fixed ? Number(m[1].slice(0, -1)) : null, unit: fixed ? 'g' : null, explicit: false, raw, match: m[0] };
}

function servingOf(passes, zoom = []) {
  const reads = [];
  for (const pass of passes) {
    for (const row of rowsOf(pass.words, pass.slope || 0)) {
      const at = row.items.findIndex((t, i) => word(t.w.text) === 'serving' && word(row.items[i + 1]?.w.text || '') === 'size');
      if (at < 0) continue;
      const rest = row.items.slice(at + 2);
      const text = rest.map(t => t.w.text).join(' ').trim();
      const boxes = rest.map(t => ({ x0: t.w.x0, y0: t.w.y0, x1: t.w.x1, y1: t.w.y1 }));
      const paren = rest.find(t => t.w.text.startsWith('('));
      reads.push({ text, ...weightIn(text), box: boxes.length ? boxes.reduce(union) : null, paren: paren && boxes[rest.indexOf(paren)] });
      break;
    }
  }
  if (!reads.length) return null;
  const closeUps = (zoom || []).map(r => weightIn(r.text)).filter(r => r.amount !== null);
  const all = [...reads, ...closeUps].filter(r => r.amount !== null);
  const score = v => all.filter(r => r.amount === v).reduce((n, r) => n + (r.explicit ? 2 : 1), 0);
  const values = [...new Set(all.map(r => r.amount))].sort((a, b) => score(b) - score(a));
  const amount = values[0] ?? null;
  const best = reads.find(r => r.amount === amount && r.explicit) || reads.find(r => r.amount === amount) || reads[0];
  const unit = all.find(r => r.amount === amount)?.unit ?? null;
  const fixedText = best.match && amount !== null && !(best.explicit && best.amount === amount) ? best.text.replace(best.match, `(${amount}${unit})`) : best.text;
  const agreed = values.length === 1 && reads.filter(r => r.explicit).length >= 2;
  const alternatives = [...new Set([...values, ...reads.filter(r => !r.explicit && r.raw !== null).map(r => r.raw)])].filter(v => v !== amount);
  return {
    text: fixedText, amount, unit, status: agreed ? 'clear' : 'check', alternatives: agreed ? [] : alternatives,
    box: best.box, zoomBox: reads.find(r => r.paren)?.paren || null,
  };
}
