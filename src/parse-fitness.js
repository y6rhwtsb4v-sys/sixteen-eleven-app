// Turns the words found in a fitness screenshot into calorie readings. Pure: words in, readings out.
// Nothing here makes up a number: every value is a number that was read off the image.
import { findDate } from './dates.js';
import { kjToKcal } from './calc.js';

const MONTH = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?,?$/i;
const MAX_CALORIES = 20000;

// ---------- units ----------
export function unitOf(text) {
  const raw = text.toLowerCase().trim();
  if (raw === '%') return '%';
  const t = raw.replace(/^[^a-z«<‹{(\[|\/]+|[^a-z|\/\]\)]+$/g, '');
  if (/^\/(mi|km|hr|h)$/.test(t)) return 'per';
  const letters = t.replace(/[^a-z«<‹|]/g, '');
  if (/^[«<‹i|kc]{0,2}ca{1,2}[l1i|]s?$/.test(letters) || /^(kal|keal|kea[1i|])$/.test(letters)) return 'kcal';
  if (/^(kilo)?calor(ie|ies|y)$/.test(letters)) return 'kcal';
  if (letters === 'kj') return 'kj';
  if (letters === 'k|') return 'kj?';
  if (/^(mi|miles?|km|kilometers?|m|meters?|ft|feet|bpm|spm|rpm|min|mins|minutes?|h|hr|hrs|hours?|steps?|floors?|lbs?|ib|kg|mph|kmh|watts?|w|am|pm|m+in|sec|secs|kudos|comments|days?|ms|bmi)$/.test(letters)) return 'other';
  return null;
}

// ---------- labels ----------
const VOCAB = ['calories', 'calorie', 'burned', 'resting', 'active', 'activity', 'total', 'energy', 'exercise', 'consumed', 'remaining',
  'average', 'target', 'budget', 'intake', 'eaten', 'steps', 'floors', 'minutes', 'distance', 'elevation', 'duration', 'cadence', 'heart',
  'weekly', 'monthly', 'summary', 'workout', 'moving', 'output', 'strength', 'kilocalories'];

function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
// Lower case, punctuation dropped, and one wrong letter forgiven in words of five letters or more.
export function normalizeText(s) {
  return s.toLowerCase().replace(/[^a-z\/ ]+/g, ' ').split(/\s+/).filter(Boolean)
    .map(w => (w.length >= 5 && !VOCAB.includes(w) ? VOCAB.find(v => oneEditApart(w, v)) || w : w)).join(' ');
}

const CAL = '(calories|calorie|cals|cal|kcal|energy|kilocalories)';
// Returns { kind, needs } or null when the words say nothing about what a number is.
export function classifyLabel(label) {
  const t = normalizeText(label);
  if (!t) return null;
  if (/\b(heart|bpm|pace|distance|elevation|cadence|watts|steps?|floors?|zone|sleep|duration|time|mph|speed|weight|fat|bmi|muscle|age|pulse|readiness|score|days?|sleep)\b/.test(t)) return { kind: 'other' };
  if (/\boutput\b/.test(t)) return { kind: 'other' };
  if (/\b(consumed|eaten|food|intake|goal|target|remaining|left|budget|net|average|avg|deficit|surplus)\b|\bper (hour|hr)\b|\/hr\b|\bcalories in\b(?! ?\/)/.test(t)) return { kind: 'never' };
  if (/\b(resting|bmr|basal)\b/.test(t)) return { kind: 'resting' };
  if (new RegExp(`\\b(active|activity) ${CAL}\\b|\\b(activity|active) burn\\b|\\bactive ${CAL} burn|\\bexercise ${CAL}\\b`).test(t)) return { kind: 'active' };
  if (/\bmove\b/.test(t)) return { kind: 'active', needs: 'unit' };
  if (/\bexercise\b/.test(t)) return { kind: 'active', needs: 'mention' };
  if (new RegExp(`\\btotal ${CAL}\\b|\\btotal burn(ed)?\\b|\\btotal ${CAL} burned\\b`).test(t)) return { kind: 'total' };
  if (/\btotal\b/.test(t)) return { kind: 'total', needs: 'mention' };
  if (/\bactive\b/.test(t)) return { kind: 'active', needs: 'mention' };
  if (new RegExp(`\\b${CAL} burned\\b|\\benergy expended\\b`).test(t)) return { kind: 'burned' };
  if (/\b(calories|calorie|cals|cal|kcal|kilocalories)\b/.test(t)) return { kind: 'plain' };
  return null;
}

// ---------- words to tokens ----------
const box = o => ({ x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1 });
export const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const hOf = b => Math.max(1, b.y1 - b.y0);

// Where each character of a word sits. Falls back to an even split when the engine gives no symbols.
function charBoxes(word) {
  const chars = [];
  for (const s of word.symbols || []) for (const ch of s.text) chars.push({ ch, ...box(s) });
  if (chars.map(c => c.ch).join('') === word.text) return chars;
  const w = (word.x1 - word.x0) / Math.max(1, word.text.length);
  return [...word.text].map((ch, i) => ({ ch, x0: word.x0 + i * w, x1: word.x0 + (i + 1) * w, y0: word.y0, y1: word.y1 }));
}

function symbolConf(word, at) {
  let i = 0;
  for (const s of word.symbols) { i += s.text.length; if (at < i) return s.conf; }
  return null;
}

const NUMBER = /\d(?:[\d.,:]*\d)?/g;
function tokensOfWord(word) {
  let text = word.text;
  let suspect = false;
  // Digits mixed with letters that look like digits: read them as digits, but never trust them.
  if (/\d/.test(text) && /^[\dOoIl|.,]+[^\dOoIl|.,]{0,6}$/.test(text) && /[OoIl|]/.test(text.replace(/[^\dOoIl|.,]+$/, ''))) {
    const head = text.match(/^[\dOoIl|.,]+/)[0];
    text = head.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1') + text.slice(head.length);
    suspect = true;
  }
  const chars = charBoxes(word);
  const cover = (a, b) => chars.slice(a, b).reduce((acc, c) => (acc ? union(acc, c) : box(c)), null);
  const tokens = [];
  const pushText = (a, b) => {
    const s = text.slice(a, b);
    if (!s.trim()) return;
    tokens.push({ type: s === '/' ? 'slash' : 'text', text: s, conf: word.conf, glued: /\d/.test(text), ...(cover(a, b) || box(word)) });
  };
  let at = 0, m;
  NUMBER.lastIndex = 0;
  while ((m = NUMBER.exec(text))) {
    pushText(at, m.index);
    const b = cover(m.index, m.index + m[0].length) || box(word);
    // Symbol boxes are approximate, so only cut inside the word where something else is attached.
    if (m.index === 0) b.x0 = word.x0;
    if (m.index + m[0].length === text.length) b.x1 = word.x1;
    // Cut out of a longer word ("ya34", "(434"): only a calorie unit, another unit or a goal may follow.
    const rest = text.slice(m.index + m[0].length);
    const fragLeft = m.index > 0, fragRight = !!rest && !unitOf(rest) && !/^\/\d/.test(rest)
      && !/^(k?(ca|cl)|\.)$/i.test(rest); // a small "cal" often loses its last letter; a full stop hides no digit
    // With a unit attached, the word's confidence also covers the unit, so judge the digits by their own.
    let dconf = word.conf;
    const own = chars.slice(m.index, m.index + m[0].length).map((c, i) => word.symbols?.length ? symbolConf(word, m.index + i) : null).filter(x => x !== null);
    if (rest && unitOf(rest) && own.length) dconf = own.reduce((a, x) => a + x, 0) / own.length;
    // The word box gives a steadier height than symbol boxes.
    tokens.push({ type: 'num', text: m[0], conf: word.conf, dconf, fragLeft, fragRight, x0: b.x0, x1: b.x1, y0: word.y0, y1: word.y1, suspect });
    at = m.index + m[0].length;
  }
  pushText(at, text.length);
  return tokens;
}

// Group words into rows by vertical overlap, each row sorted left to right.
function rowsOf(tokens) {
  const rows = [];
  for (const t of [...tokens].sort((a, b) => hOf(b) - hOf(a))) {
    const row = rows.find(r => {
      const small = Math.min(hOf(r), hOf(t));
      return Math.min(r.y1, t.y1) - Math.max(r.y0, t.y0) > 0.5 * small && Math.abs(r.y0 + r.y1 - t.y0 - t.y1) / 2 < 0.6 * small && hOf(r) < 3.5 * small && hOf(t) < 3.5 * small;
    });
    if (row) row.tokens.push(t);
    else rows.push({ y0: t.y0, y1: t.y1, tokens: [t] });
  }
  for (const r of rows) r.tokens.sort((a, b) => a.x0 - b.x0);
  return rows.sort((a, b) => a.y0 - b.y0);
}

// Digits set wide apart ("1 42 1" for 1,421, or "1 402") are pieces of one number: same line, similar
// height, a gap no wider than a narrow digit leaves. Anything joined this way is read again as a whole.
const PIECE = /^\d{1,3}(,?\d+)*,?$/;
function joinPieces(row) {
  const out = [];
  for (let i = 0; i < row.length; i++) {
    const t = row[i];
    let prev = out[out.length - 1], comma = null;
    if (prev?.type === 'text' && prev.text === ',' && out[out.length - 2]?.type === 'num') { comma = prev; prev = out[out.length - 2]; }
    if (t.type === 'num' && prev?.type === 'num' && PIECE.test(prev.text) && !/:/.test(t.text) && !(t.text.includes('.') && !/^\d{3}\.\d+$/.test(t.text))) {
      const h = Math.max(hOf(prev), hOf(t));
      const similar = Math.min(hOf(prev), hOf(t)) > 0.7 * h;
      const gap = comma ? Math.max(comma.x0 - prev.x1, t.x0 - comma.x1) : t.x0 - prev.x1;
      const hasComma = !!comma || /,$/.test(prev.text);
      const narrow = /1$/.test(prev.text.replace(/,$/, '')) || /^1/.test(t.text); // a "1" leaves wide space around it
      const text = prev.text.replace(/,$/, '') + (hasComma ? ',' : '') + t.text;
      const before = out[out.indexOf(prev) - 1];
      const isDate = before?.type === 'text' && MONTH.test(before.text.trim());
      if (similar && !isDate && gap < (narrow || hasComma ? 0.6 : 0.45) * h && Number(text.replace(/,/g, '')) <= MAX_CALORIES * 4.184) {
        if (comma) out.pop();
        out[out.length - 1] = { ...prev, ...union(prev, t), text, joined: true, broken: prev.broken || t.broken, // a thousands comma stuck to either half is explained once the halves are together
          fragLeft: prev.fragLeft || (t.fragLeft && !comma), fragRight: t.fragRight || (prev.fragRight && !comma), dconf: Math.min(prev.dconf, t.dconf), conf: Math.min(prev.conf, t.conf), suspect: prev.suspect || t.suspect || (!narrow && !hasComma && gap > 0.3 * h) };
        continue;
      }
    }
    out.push(t);
  }
  return out;
}

// A second number right beside one, not joined to it, means we may be holding only part of something.
// A "/" is a goal ("512/600") only when a round goal follows it: in thin fonts a 1 or 7 is often read as a slash.
const isGoalNumber = text => { const n = parseNumber(text)?.value; return n >= 100 && n % 10 === 0; };
function crowded(ts, i) {
  const t = ts[i], h = hOf(t);
  return [-1, 1].some(d => {
    const s = ts[i + d];
    if (s && s.type !== 'num' && /^[\/|\\!\[\]lI]+$/.test(s.text) && (d < 0 ? t.x0 - s.x1 : s.x0 - t.x1) < 0.8 * h) {
      const other = ts[i + 2 * d];
      const goal = s.text === '/' && other?.type === 'num' && isGoalNumber(d > 0 ? other.text : t.text);
      if (!goal) return true;
    }
    let o = ts[i + d], reach = 0.8 * h;
    if (o?.type === 'text' && /^[.,'’]$/.test(o.text)) o = ts[i + 2 * d];
    if (o?.type !== 'num') return false;
    return (d < 0 ? t.x0 - o.x1 : o.x0 - t.x1) < reach;
  });
}

// Digits mixed with unreadable marks, running up to a calorie unit, are one number that was not read:
// "1 ya34 cal" is neither 1 nor 34. The whole stretch is read again up close.
const calorieUnit = t => t?.type === 'text' && ['kcal', 'kj', 'kj?'].includes(unitOf(t.text) || '');
const unreadable = t => t.type !== 'num' && !/^[.,]$/.test(t.text) && !unitOf(t.text) && !classifyLabel(t.text)
  && (t.glued || t.conf < 40 || /^[lI|!\\\[\]()]+$/.test(t.text));
function joinBroken(row) {
  const out = [];
  for (let i = 0; i < row.length; i++) {
    let j = i;
    const near = (a, b) => {
      const h = Math.max(hOf(a), hOf(b));
      return b.x0 - a.x1 < 0.6 * h && Math.min(hOf(a), hOf(b)) > 0.45 * h;
    };
    const part = t => t.type === 'num' ? !/:/.test(t.text) : (unreadable(t) || /^[.,]$/.test(t.text));
    // a "/" before a round goal ("512/600") is a goal, not an unreadable mark
    const goalSlash = k => row[k].type === 'slash' && row[k + 1]?.type === 'num' && isGoalNumber(row[k + 1].text);
    if (part(row[i]) && !goalSlash(i)) while (row[j + 1] && part(row[j + 1]) && !goalSlash(j + 1) && near(row[j], row[j + 1])) j++;
    let run = row.slice(i, j + 1);
    // A loose mark at either end counts only if it is stuck to the digits or looks like a 1; specks of
    // noise beside a number are left to the check for ink beside it.
    const belongs = t => t.type === 'num' || t.glued || /^[lI|!\\\[\]()]+$/.test(t.text);
    while (run.length && !belongs(run[run.length - 1])) run = run.slice(0, -1);
    while (run.length && !belongs(run[0])) run = run.slice(1);
    const nums = run.filter(t => t.type === 'num');
    const unit = row[j + 1];
    if (nums.length && !goalSlash(i) && run.some(t => t.type !== 'num' && unreadable(t)) && calorieUnit(unit) && unit.x0 - row[j].x1 < hOf(row[j])) {
      out.push(...row.slice(i, row.indexOf(run[0])));
      out.push({
        type: 'num', text: nums.map(t => t.text).join(''), broken: true, joined: true, suspect: true,
        conf: Math.min(...nums.map(t => t.conf)), dconf: Math.min(...nums.map(t => t.dconf)), ...run.reduce(union, box(run[0])),
      });
      i = j;
    } else out.push(row[i]);
  }
  return out;
}

function phrasesOf(row) {
  const phrases = [];
  for (const t of row) {
    const p = phrases[phrases.length - 1];
    const last = p && p.tokens[p.tokens.length - 1];
    // Words of one label may sit further apart (wide fonts) than a number and its neighbour.
    const reach = last && last.type === 'text' && t.type === 'text' ? 1.3 : 0.9;
    if (last && t.x0 - last.x1 < reach * (hOf(last) + hOf(t)) / 2) { p.tokens.push(t); Object.assign(p, union(p, t)); }
    else phrases.push({ tokens: [t], ...box(t) });
  }
  return phrases;
}

export function parseNumber(text) {
  let t = text.replace(/^[.,\/]+|[.,\/]+$/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  let suspect = false;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  // "1.234": no tracker counts thousandths of a calorie, so this is most likely 1,234. Never trusted.
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) return { value: Number(t.replace(/\./g, '')), suspect: true, dotted: Number(t.replace('.', '')) === Number(t.replace(/\./g, '')) ? t : null };
  // "3,12" or "1,42": a digit is missing. Never to be offered as a whole number.
  else if (/,/.test(t)) return { value: Number(t.replace(/[,.]/g, '')), suspect: true, malformed: true };
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  if (t.includes('.')) suspect = true; // calories are whole numbers; "2.134" may also mean 2,134
  return { value: Number(t), suspect };
}

// ---------- one pass ----------
// Shift each word so that a slightly tilted photo has level lines.
const level = (o, slope) => { const dy = slope * (o.x0 + o.x1) / 2; return { ...o, y0: o.y0 - dy, y1: o.y1 - dy }; };
const untilt = (b, slope) => level(b, -slope);

function analyzePass(words, slope = 0, two = false) {
  const usable = words.filter(w => w.text.trim() && (/\d/.test(w.text) || w.conf >= 25))
    .map(w => level({ ...w, symbols: (w.symbols || []).map(s => level(s, slope)) }, slope));
  const tokens = usable.flatMap(tokensOfWord);
  // Words too doubtful to use as text still show that something stands between two digits.
  const doubtful = words.filter(w => w.text.trim() && !/\d/.test(w.text) && w.conf < 25).map(w => level(w, slope));
  const rows = rowsOf(tokens).map(r => {
    const h = hOf(r);
    const extra = doubtful.filter(d => Math.min(d.y1, r.y1) - Math.max(d.y0, r.y0) > 0.6 * Math.min(h, hOf(d)) && hOf(d) > 0.5 * h && hOf(d) < 1.5 * h)
      .map(d => ({ type: 'text', text: d.text, conf: d.conf, glued: false, doubtful: true, ...box(d) }));
    const all = [...r.tokens, ...extra].sort((a, b) => a.x0 - b.x0);
    return { ...r, tokens: joinPieces(joinBroken(all).filter(t => !t.doubtful)) };
  });
  const lines = rowsOf(usable).map(r => r.tokens.map(w => w.text).join(' '));
  const phrases = rows.flatMap((r, ri) => phrasesOf(r.tokens).map(p => ({ ...p, row: ri })));

  const numbers = [];
  for (const p of phrases) {
    const ts = p.tokens;
    const nums = [];
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.type !== 'num') continue;
      const next = ts[i + 1], prev = ts[i - 1];
      const n = { token: t, phrase: p, index: i, box: box(t), group: box(t) };
      const parsed = parseNumber(t.text);
      // clocks, dates, ranges
      const nextWord = next?.type === 'text' ? next.text : '';
      const prevWord = prev?.type === 'text' ? prev.text : '';
      const after = ts[i + 2];
      if (t.text.includes(':')) n.skip = 'clock';
      else if (/^['’′"]/.test(nextWord.trim()) || /['’′"]$/.test(prevWord.trim())) n.skip = 'clock'; // pace such as 5'41"
      else if (MONTH.test(prevWord.trim()) || MONTH.test(nextWord.trim())) n.skip = 'date';
      else if (/^20\d\d$/.test(t.text) && ts.some(x => x.type === 'text' && MONTH.test(x.text))) n.skip = 'date';
      else if (prev?.type === 'slash' && ts[i - 2]?.type === 'num' && ts[i + 1]?.type === 'slash') n.skip = 'date';
      else if (next?.type === 'slash' && after?.type === 'num' && ts[i + 3]?.type === 'slash') n.skip = 'date';
      else if (/^[-–~—]+$/.test(nextWord.trim()) && after?.type === 'num') n.skip = 'range';
      else if (/^[-–~—]+$/.test(prevWord.trim()) && ts[i - 2]?.type === 'num') n.skip = 'range';
      else if (!parsed) n.skip = 'unreadable';
      if (parsed) { n.value = parsed.value; n.suspect = parsed.suspect || !!t.suspect; n.dotted = parsed.dotted; n.malformed = parsed.malformed; }
      n.joined = !!t.joined;
      n.broken = !!t.broken;
      n.fragment = !!(t.fragLeft || t.fragRight);
      if (t.broken && n.value === undefined) { n.value = 0; n.skip = undefined; }
      // the row, not the phrase: a neighbour just outside the phrase still counts
      const row = rows[p.row].tokens;
      n.crowded = crowded(row, row.indexOf(t));
      // "512/600" is progress towards a goal
      if (prev?.type === 'slash' && ts[i - 2]?.type === 'num' && !n.skip) n.isGoal = true;
      // unit: the text right after the number (after the goal in "512/600 CAL")
      let j = i + 1;
      if (ts[j]?.type === 'slash' && ts[j + 1]?.type === 'num') { n.goal = parseNumber(ts[j + 1].text)?.value ?? null; j += 2; }
      const u = ts[j];
      if (u?.type === 'text') {
        const unit = unitOf(u.text);
        if (unit) { n.unit = unit; n.unitToken = u; n.group = union(n.group, u); }
        else if (u.x0 - ts[j - 1].x1 < 0.1 * hOf(n.box) && /[a-z]/i.test(u.text) && !classifyLabel(u.text)) n.stray = true; // glued on: some other unit, misread
      }
      nums.push(n);
    }
    // Words in the same phrase that are not this number's neighbours' are its label.
    nums.forEach((n, k) => {
      const textAt = (a, b) => ts.slice(a, b).filter(x => x.type === 'text').map(x => x.text).join(' ');
      const live = nums.filter(x => !x.isGoal);
      if (n.isGoal) return;
      let label;
      if (live.length <= 1) label = textAt(0, ts.length);
      else {
        const li = live.indexOf(n);
        const labelFirst = ts[0].type === 'text' && unitOf(ts[0].text) === null;
        const from = labelFirst ? (li === 0 ? 0 : live[li - 1].index + 1) : n.index + 1;
        const to = labelFirst ? n.index : (li === live.length - 1 ? ts.length : live[li + 1].index);
        label = textAt(from, to) + (n.unitToken && labelFirst ? ' ' + n.unitToken.text : '');
      }
      n.ownLabel = label;
      const c = classifyLabel(label);
      // A bare unit ("412 Cal") is a unit, not a label: a label elsewhere may say more.
      if (c && !(c.kind === 'plain' && n.unitToken && unitOf(label.replace(/[^\p{L}«<|]/gu, '')) === 'kcal')) n.label = { ...c, text: label, how: 'phrase', box: box(p), score: 100 };
    });
    numbers.push(...nums);
  }

  wrappedUnits(numbers, phrases);
  for (const n of numbers) {
    if (!isSentence(n.phrase)) continue;
    n.sentence = true;
    const said = inSentence(n);
    n.label = said || { kind: 'never', text: '', how: 'phrase', box: box(n.phrase), score: 100 };
  }
  const titles = pairLabels(numbers, phrases, two);

  const text = lines.join('\n');
  const mentions = tokens.some(t => t.type === 'text' && /^(kcal|kj)$/.test(unitOf(t.text) || ''));
  for (const n of numbers) {
    n.box = untilt(n.box, slope);
    n.group = untilt(n.group, slope);
    if (n.label) n.label.box = untilt(n.label.box, slope);
  }
  return { numbers, lines, text, mentions, titles, tokens: tokens.map(t => untilt(t, slope)) };
}

// Match each still unlabelled number with at most one label phrase, best overall fit first.
// "Total calories" with "burned" on the line under it is one label.
const LABEL_TAIL = /^(burned|burnt|burn|calories|energy|expended)$/;
function joinTwoLineLabels(phrases) {
  const words = p => p.tokens.map(t => t.text).join(' ');
  const textOnly = p => !p.tokens.some(t => t.type === 'num');
  const out = [...phrases];
  for (const low of phrases) {
    if (!textOnly(low) || !LABEL_TAIL.test(normalizeText(words(low)))) continue;
    const h = hOf(low);
    const top = out.find(p => p !== low && textOnly(p) && classifyLabel(words(p)) && low.y0 - p.y1 < 0.8 * h && low.y0 - p.y0 > 0.5 * h
      && Math.min(Math.abs(p.x0 - low.x0), Math.abs(p.x0 + p.x1 - low.x0 - low.x1) / 2) < h && hOf(p) < 1.4 * h && h < 1.4 * hOf(p));
    if (!top) continue;
    out.splice(out.indexOf(low), 1);
    out[out.indexOf(top)] = { ...top, ...union(top, low), tokens: [...top.tokens, ...low.tokens] };
  }
  return out;
}

// Label and number on one row: their middles level, however far apart they sit.
const level1 = (a, b) => Math.abs(a.y0 + a.y1 - b.y0 - b.y1) / 2 < 0.45 * Math.max(hOf(a), hOf(b));

function pairLabels(numbers, found, two = false) {
  const phrases = two ? joinTwoLineLabels(found) : found;
  const labels = phrases.filter(p => !p.tokens.some(t => t.type === 'num'))
    .map(p => {
      const text = p.tokens.map(t => t.text).join(' ');
      const unit = p.tokens.length === 1 && ['kcal', 'kj'].includes(unitOf(text)) && !/^calorie/i.test(text) ? unitOf(text) : null;
      return { phrase: p, text, unit, c: unit ? { kind: 'plain' } : classifyLabel(text) };
    })
    .filter(l => l.c);
  // A number with another unit (155 BPM) still takes its own non-calorie label ("Avg Heart Rate"), so that
  // label is not left over to push a neighbouring calorie number onto the wrong name.
  const otherUnit = n => n.unit === 'other' || n.unit === '%' || n.unit === 'per';
  const open = numbers.filter(n => !n.label && !n.skip && !n.isGoal);
  const edges = [];
  for (const n of open) {
    const np = n.phrase;
    for (const l of labels) {
      if (otherUnit(n) && !['other', 'never'].includes(l.c.kind)) continue;
      const L = l.phrase;
      let score = null;
      const lh = hOf(L), nh = hOf(n.box);
      const sameRow = L.row === np.row || (two && level1(L, n.box));
      if (sameRow && L.x1 <= np.x0) {
        const between = phrases.some(p => p !== L && p !== np && p !== found[found.indexOf(np)] && (p.row === np.row || (two && level1(p, n.box))) && p.x0 >= L.x1 && p.x1 <= np.x0 && !(two && p.tokens === np.tokens));
        if (!between) score = 70 - Math.min(20, (np.x0 - L.x1) / 200);
      } else if (!sameRow) {
        const tol = 1.0 * Math.max(lh, Math.min(nh, 2 * lh));
        const g = n.group;
        const aligned = Math.min(Math.abs(L.x0 - g.x0), Math.abs((L.x0 + L.x1) / 2 - (g.x0 + g.x1) / 2), Math.abs(L.x1 - g.x1));
        const above = L.y1 <= g.y0 + nh * 0.35;
        const gap = above ? g.y0 - L.y1 : L.y0 - g.y1;
        if (aligned < tol && gap > -nh * 0.35 && gap < 2.2 * Math.max(lh, Math.min(nh, 2 * lh))) {
          const top = above ? L.y1 : g.y1, bottom = above ? g.y0 : L.y0;
          const blocked = phrases.some(p => p !== L && p !== np && p.y0 >= top - 2 && p.y1 <= bottom + 2 && p.x0 < Math.max(L.x1, g.x1) && p.x1 > Math.min(L.x0, g.x0));
          if (!blocked) score = 50 - Math.max(0, gap) / lh * 8 - aligned / lh * 3;
        }
      }
      // A unit on its own ("CAL", "kJ") belongs to the number before it: to its left or above it.
      if (l.unit && !((L.row === np.row && L.x0 >= np.x1) || L.y0 >= n.box.y0 + nh * 0.6)) score = null;
      if (l.unit && L.row === np.row && L.x0 >= np.x1 && L.x0 - np.x1 < 1.5 * nh) score = 75;
      if (score !== null) edges.push({ n, l, w: 100 + score });
    }
  }
  const matched = maxMatching(edges);
  for (const { n, l, w } of matched) {
    n.label = { ...l.c, text: l.text, how: 'near', box: box(l.phrase), score: w - 100 };
    if (l.unit && !n.unit) n.unit = l.unit;
  }
  // A calorie label left without a number, though it sits by one that took a different kind: not certain.
  const DAY_KINDS = ['active', 'total', 'resting'];
  for (const { n, l } of edges) {
    if (matched.some(m => m.l === l) || !DAY_KINDS.includes(l.c.kind)) continue;
    const mine = matched.find(m => m.n === n);
    if (mine && DAY_KINDS.includes(mine.l.c.kind) && mine.l.c.kind !== l.c.kind) n.ambiguous = true;
  }
  // Labels left over with no number of their own: possible page titles.
  return labels.filter(l => !matched.some(m => m.l === l)).map(l => l.text);
}

// Best total score with one label per number and one number per label.
function maxMatching(edges) {
  let best = [...edges].sort((a, b) => b.w - a.w).reduce((set, e) => (set.some(x => x.n === e.n || x.l === e.l) ? set : [...set, e]), []);
  const total = s => s.reduce((a, e) => a + e.w, 0);
  // Improve on the greedy answer by trying each edge forced in, then refilling.
  const sorted = [...edges].sort((a, b) => b.w - a.w);
  for (let round = 0; round < 3; round++) {
    let improved = false;
    for (const e of sorted) {
      if (best.includes(e)) continue;
      const set = [e, ...best.filter(x => x.n !== e.n && x.l !== e.l)];
      for (const f of sorted) if (!set.some(x => x.n === f.n || x.l === f.l)) set.push(f);
      if (total(set) > total(best) + 0.001) { best = set; improved = true; }
    }
    if (!improved) break;
  }
  return best;
}

// ---------- running text ----------
const FILLER = /^(you|your|youve|a|an|the|on|of|in|to|and|with|for|this|that|is|was|were|i|we|my|have|had|has|so|far|about)$/;
// A sentence or a chat message, as opposed to a label on a screen.
function isSentence(phrase) {
  const words = phrase.tokens.filter(t => t.type === 'text').map(t => t.text.toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean);
  return words.length >= 6 || (words.length >= 3 && words.filter(w => FILLER.test(w)).length >= 1);
}
// In a sentence only a number standing right next to a calorie word counts.
function inSentence(n) {
  const ts = n.phrase.tokens;
  const word = i => (ts[i]?.type === 'text' ? ts[i].text.toLowerCase().replace(/[^a-z|«<]/g, '') : '');
  const isCal = i => ['kcal', 'kj', 'kj?'].includes(unitOf(word(i)) || '');
  const kindWord = i => ({ active: 'active', total: 'total', resting: 'resting' })[word(i)];
  const i = n.index;
  let kind = null;
  if (isCal(i + 1)) kind = kindWord(i - 1) || null;
  else if (kindWord(i + 1) && isCal(i + 2)) kind = kindWord(i + 1);
  else if (!isCal(i - 1) && !n.wrappedUnit) return null;
  const said = normalizeText(ts.filter(t => t.type === 'text').map(t => t.text).join(' '));
  if (/\b(left|remaining|consumed|eaten|ate|goal|target|budget|average|food|intake)\b/.test(said)) return { kind: 'never', text: said, how: 'phrase', box: box(n.phrase), score: 100 };
  return { kind: kind || 'plain', text: said, how: 'phrase', box: box(n.phrase), score: 100 };
}
// The line below a sentence may carry the unit of the number that ends this one ("... your 45" / "minute walk").
function wrappedUnits(numbers, phrases) {
  for (const n of numbers) {
    if (n.unit || n.index !== n.phrase.tokens.length - 1 || !isSentence(n.phrase)) continue;
    const h = hOf(n.phrase);
    const below = phrases.filter(p => p.row > n.phrase.row && p.y0 - n.phrase.y1 < 1.2 * h && p.x0 < n.phrase.x1 && p.x1 > n.phrase.x0 - 2 * h)
      .sort((a, b) => a.row - b.row || a.x0 - b.x0)[0];
    const first = below?.tokens[0];
    const unit = first?.type === 'text' ? unitOf(first.text) : null;
    if (unit === 'kcal' || unit === 'kj') { n.unit = unit; n.wrappedUnit = true; }
    else if (unit) n.unit = unit;
  }
}

// ---------- the whole image ----------
const DAY_WORDS = [/\bday strain\b/, /\bmove\b/, /\bstand\b/, /\bsteps?\b/, /\bfloors\b/, /\bzone minutes\b/, /\bresting (calories|energy)\b|\bbmr\b|\bresting\b(?! heart)/,
  /\btoday\b/, /\byesterday\b/, /\bsummary\b/, /\bdaily activity\b/, /\btotal calories burned\b|\btotal burned\b|\btotal burn\b/, /\brings?\b/, /\bremaining\b/];
const WORKOUT_WORDS = [/\bworkout\b/, /\brun\b/, /\bride\b/, /\bcycling\b/, /\bwalk\b/, /\bhiit\b/, /\byoga\b/, /\bswim\b/, /\bstrength\b/,
  /\bfull body\b/, /\bavg pace\b/, /\bmoving time\b/, /\bduration\b/, /\belevation gain\b/, /\bcadence\b/, /\boutput\b/, /\bavg (heart rate|hr|bpm)\b/, /\bmax (hr|bpm)\b/, /\blaps\b/];
const NICE = { 'resting': 'resting calories', 'bmr': 'BMR', 'avg hr': 'Avg HR', 'avg heart rate': 'Avg Heart Rate', 'avg pace': 'Avg Pace', 'hiit': 'HIIT' };

export function scopeOf(text) {
  const t = normalizeText(text.replace(/\n/g, ' '));
  const hits = list => list.map(re => t.match(re)?.[0]).filter(Boolean);
  const day = hits(DAY_WORDS), workout = hits(WORKOUT_WORDS);
  if (/\bspeed\b/.test(t) && /\bdistance\b/.test(t) && /\btime\b/.test(t)) workout.push('speed, distance and time');
  const say = list => 'because it says ' + list.slice(0, 2).map(w => NICE[w] || w.replace(/^./, c => c.toUpperCase())).join(' and ');
  if (day.includes('day strain')) workout.length = 0;
  if (day.length && (!workout.length || day.length - workout.length >= 2)) return { scope: 'day', scopeWhy: say(day) };
  if (workout.length && (!day.length || workout.length - day.length >= 2)) return { scope: 'workout', scopeWhy: say(workout) };
  return { scope: null, scopeWhy: null };
}

export function isRange(text) {
  const t = text.toLowerCase();
  if (/\b(daily|weekly|monthly) (average|avg)\b|\bthis (week|month)\b|\b(last|past) (7|seven|30) days\b|\bweekly\b|\bmonthly\b/.test(t)) return true;
  const m = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.? ?';
  return new RegExp(`\\b${m}\\d{1,2} ?[-–—~] ?(${m})?\\d{1,2}\\b`).test(t);
}

const area = b => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
const overlap = (a, b) => area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) }) / Math.max(1, Math.min(area(a), area(b)));

// What one pass thinks a number is.
function judge(n, pass, scope) {
  if (n.skip) return { use: 'skip' };
  if (n.isGoal) return { use: 'no', why: 'goal' };
  if (n.unit === 'other' || n.unit === '%' || n.unit === 'per') return { use: 'no', why: 'unit' };
  const calUnit = n.unit === 'kcal' || n.unit === 'kj' || n.unit === 'kj?';
  let kind = n.label?.kind ?? null;
  if (kind === 'other' || kind === 'never') return { use: 'no', why: kind };
  if (n.label?.needs === 'unit' && !calUnit) kind = null;
  if (n.label?.needs === 'mention' && !calUnit && (!pass.mentions || n.stray)) kind = null;
  if (kind === 'burned') kind = scope === 'day' ? 'total' : 'plain';
  if (!kind && calUnit) kind = 'plain';
  if (!kind) return { use: 'none' };
  if (n.value === undefined || n.value > MAX_CALORIES * (n.unit === 'kj' ? 4.184 : 1)) return { use: 'none' };
  return { use: 'yes', kind, score: n.label ? n.label.score : 1 };
}

function cropInfo(n, pass) {
  const digits = n.box;
  const h = hOf(digits);
  const row = pass.tokens;
  let roomLeft = Infinity, roomRight = Infinity;
  for (const t of row) {
    if (Math.min(t.y1, digits.y1) - Math.max(t.y0, digits.y0) < 0.3 * h) continue;
    const cx = (t.x0 + t.x1) / 2;
    if (cx > digits.x0 && cx < digits.x1) continue;
    if (cx <= digits.x0) roomLeft = Math.min(roomLeft, Math.max(0, digits.x0 - t.x1));
    else roomRight = Math.min(roomRight, Math.max(0, t.x0 - digits.x1));
  }
  return { ...digits, roomLeft: Math.min(roomLeft, h), roomRight: Math.min(roomRight, h), gapLeft: roomLeft, gapRight: roomRight };
}

// Chart axis labels: three or more evenly spaced values lined up in a column or a row.
export function withoutAxes(list) {
  const axis = new Set();
  const centre = (b, k) => (b[k + '0'] + b[k + '1']) / 2;
  for (const [along, across] of [['y', 'x'], ['x', 'y']]) {
    for (const a of list) {
      const h = hOf(a.box);
      const line = list.filter(b => Math.abs((across === 'x' ? b.box.x1 - a.box.x1 : centre(b.box, 'y') - centre(a.box, 'y'))) < h)
        .sort((p, q) => centre(p.box, along) - centre(q.box, along));
      for (let i = 0; i + 2 < line.length; i++) {
        const [p, q, r] = line.slice(i, i + 3);
        const step = q.value - p.value;
        if (step !== 0 && r.value - q.value === step) for (const x of [p, q, r]) axis.add(x);
      }
    }
  }
  return list.filter(x => !axis.has(x));
}

// Two numbers never come from the same stretch of the picture: keep the longer one, and doubt it.
function oneReadingPerStretch(readings, others) {
  const all = [...readings, ...others].sort((a, b) => (readings.includes(b) - readings.includes(a)) || area(b.digits) - area(a.digits));
  const kept = [];
  for (const item of all) {
    const same = kept.find(k => overlap(k.digits, item.digits) > 0.15);
    if (!same) { kept.push(item); continue; }
    same.crowded = true;
    const list = readings.includes(item) ? readings : others;
    list.splice(list.indexOf(item), 1);
  }
}

export function parseFitness(passes, { now = new Date() } = {}) {
  const two = passes.some(p => p.two);
  const done = passes.map(p => analyzePass(p.words, p.slope || 0, two));
  const allLines = done.flatMap(p => p.lines);
  const allText = allLines.join('\n');
  const mentions = done.some(p => p.mentions) || /calor/i.test(allText);
  done.forEach(p => { p.mentions = mentions; });
  const { scope, scopeWhy } = scopeOf(allText);
  const { date, why: dateWhy, unsure: dateUnsure = false } = findDate(allLines, now);
  let range = done.some(p => isRange(p.text))
    || done.some(p => p.numbers.some(n => n.label && /\baverage\b/i.test(n.label.text) && !/heart|pace|bpm/i.test(n.label.text) && (n.unit === 'kcal' || n.unit === 'kj')));

  // Group what the passes saw at the same place.
  const groups = [];
  done.forEach((pass, pi) => {
    for (const n of pass.numbers) {
      let g = groups.find(x => overlap(x.box, n.box) > 0.5);
      if (!g) { g = { box: n.box, group: n.group, seen: passes.map(() => null) }; groups.push(g); }
      else { g.box = union(g.box, n.box); g.group = union(g.group, n.group); }
      if (!g.seen[pi] || area(n.box) > area(g.seen[pi].n.box)) g.seen[pi] = { n, pass };
    }
  });

  const readings = [], others = [];
  for (const g of groups) {
    const seen = g.seen.filter(Boolean);
    const judged = seen.map(s => ({ ...s, j: judge(s.n, s.pass, scope) }));
    if (judged.some(x => x.j.use === 'skip')) continue;
    const excluded = judged.some(x => x.j.use === 'no');
    const yes = judged.filter(x => x.j.use === 'yes').sort((a, b) => b.j.score - a.j.score);
    const units = new Set(seen.map(s => s.n.unit).filter(u => u === 'kcal' || u === 'kj'));
    let unit = units.size === 1 ? [...units][0] : null;
    const unsureUnit = units.size > 1 || (!unit && seen.some(s => s.n.unit === 'kj?'));
    // "Energy" can be in kilojoules, so with no unit read the person has to say which.
    const energyOnly = !unit && seen.some(s => /energy/i.test(s.n.label?.text || '') && !/calor|\bk?cals?\b/i.test(s.n.label.text));
    if (!unit && !unsureUnit && !energyOnly) unit = 'kcal';
    const chosen = !excluded && yes[0];
    const lead = chosen || judged.find(x => x.n.value !== undefined) || judged[0];
    if (lead.n.value === undefined) continue;
    // crop from the pass whose number is widest, so no digit is left out
    const widest = judged.reduce((a, b) => (area(b.n.box) > area(a.n.box) ? b : a));
    // Noise: doubtful in every pass, with nothing to say it is a calorie figure.
    const faint = seen.every(s => s.n.token.dconf < 50);
    if (!chosen && faint && !units.size) continue;
    const item = {
      kind: chosen ? chosen.j.kind : null,
      unit: unit === 'kj' ? 'kJ' : unit,
      goal: seen.map(s => s.n.goal).find(x => x !== undefined && x !== null) ?? null,
      box: g.group,
      labelBox: lead.n.label?.box ?? null,
      rawText: (lead.n.label?.how === 'near' ? lead.n.label.text + ' ' : '') + lead.n.phrase.tokens.map(t => t.text).join(' '),
      passValues: g.seen.map(s => (s && s.n.value !== undefined ? (s.n.malformed || s.n.broken ? NaN : s.n.value) : null)),
      broken: seen.some(s => s.n.broken),
      // never "clear": a piece of a longer word, faint digits, a doubtful kind, or a lone digit with no unit
      fragment: seen.some(s => s.n.fragment),
      faint,
      ambiguous: seen.some(s => s.n.ambiguous),
      lone: !units.size && lead.n.value < 10,
      digits: g.box,
      joined: seen.some(s => s.n.joined),
      crowded: seen.some(s => s.n.crowded),
      passConfs: g.seen.map(s => (s ? s.n.token.conf : 0)),
      suspect: seen.some(s => s.n.suspect),
      dotted: seen.map(s => s.n.dotted).find(Boolean) || null,
      crop: { ...cropInfo(widest.n, widest.pass), ...g.box },
    };
    item.value = lead.n.value;
    item.bareTotal = !!chosen && seen.every(s => !s.n.label || /^total$/.test(normalizeText((s.n.label.text || '').replace(/\b(k?cals?|kj)\b/gi, ''))));
    // Not worth offering: another unit (BPM, miles, %), or a measure that is plainly not calories.
    const ruledOut = seen.some(s => ['other', '%', 'per'].includes(s.n.unit) || s.n.stray
      || (s.n.label?.kind === 'other' && !/calor|\bk?cals?\b/i.test(s.n.label.text)));
    if (chosen) readings.push(item);
    else if (!ruledOut) others.push(item);
  }
  oneReadingPerStretch(readings, others);
  // Parts of a date or a time of day are never offered, however they were split into words.
  if (two) {
    const when = passes.flatMap(p => p.when || []);
    const dated = item => when.some(w => overlap(w, item.digits) > 0.3)
      || (when.length && item.value >= 2015 && item.value <= 2040 && !/[,.]/.test(item.rawText.match(new RegExp(`\\S*${String(item.value).slice(-3)}`))?.[0] || '') && !/k?cal/i.test(item.rawText));
    for (const list of [readings, others]) for (let i = list.length - 1; i >= 0; i--) if (dated(list[i])) list.splice(i, 1);
  }
  const byPosition = (a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0;
  readings.sort(byPosition);
  // A detail page titled "Active Energy" whose only figure says "TOTAL" means the total of that, not of the day.
  if (readings.length === 1 && readings[0].kind === 'total' && readings[0].bareTotal) {
    const titles = new Set(done.flatMap(p => p.titles).map(t => classifyLabel(t)).filter(c => c && !c.needs && (c.kind === 'active' || c.kind === 'resting')).map(c => c.kind));
    if (titles.size === 1) {
      readings[0].kind = [...titles][0];
      readings[0].kindUnsure = `the page is titled ${readings[0].kind === 'active' ? 'Active' : 'Resting'} energy and the figure only says Total`;
    }
  }
  for (const r of [...readings, ...others]) delete r.bareTotal;
  others.sort(byPosition);
  const offered = withoutAxes(others).slice(0, 20);
  // A week or month has no single date; its first day must not be mistaken for one.
  const when = range ? { date: null, dateWhy: null, dateUnsure: false } : { date, dateWhy, dateUnsure };
  return askAboutBigWorkout({ readings, others: offered, scope, scopeWhy, ...when, range });
}

// ---------- checking against the close-up reads ----------
export function zoomValue(text) {
  // A close-up may include the goal ("512/600"); the number asked for is the first part.
  const t = text.replace(/\s+/g, '').replace(/^[.,\/]+|[.,\/]+$/g, '').split('/')[0];
  if (!t) return null;
  const p = parseNumber(t);
  return p && !p.malformed ? p.value : NaN; // NaN: something was read, but it is not a number
}

export function decide(passValues, zoomReads, passConfs = [], { suspect = false, inkBeside = false, joined = false, crowded = false } = {}) {
  const fromPasses = passValues.map((v, i) => ({ v, conf: passConfs[i] || 0, from: 'pass' })).filter(r => r.v !== null);
  const fromZoom = zoomReads.map(r => ({ v: zoomValue(r.text), conf: r.conf, from: 'zoom', text: r.text })).filter(r => r.v !== null);
  const all = [...fromPasses, ...fromZoom];
  const tally = new Map();
  for (const r of all) {
    const key = Number.isNaN(r.v) ? 'x' + r.text : String(r.v);
    const t = tally.get(key) || { v: r.v, n: 0, conf: 0, pass: false, zoom: false };
    t.n++;
    t.conf = Math.max(t.conf, r.conf);
    t[r.from] = true;
    tally.set(key, t);
  }
  const ranked = [...tally.values()].filter(t => !Number.isNaN(t.v)).sort((a, b) => b.n - a.n || b.conf - a.conf);
  if (!ranked.length) return { value: null, status: 'check', alternatives: [], agree: 0, reads: all.length };
  const top = ranked[0];
  let agreed = (top.n >= 4 || (top.n === all.length && all.length >= 3)) && top.pass && top.zoom;
  // A number put together from pieces needs every close-up read of the whole to say the same.
  if (joined) agreed = agreed && zoomReads.length > 0 && zoomReads.every(r => zoomValue(r.text) === top.v);
  return {
    value: top.v,
    status: agreed && !suspect && !inkBeside && !crowded ? 'clear' : 'check',
    alternatives: ranked.slice(1).map(t => t.v),
    agree: top.n,
    reads: all.length,
  };
}

// Two different readers: `value` is the phone's own reading, zoomReads are the second reader's close-ups.
// Agreement means every close-up that read anything read the same figure, and at least two did.
export function decideTwo(value, zoomReads) {
  const seen = zoomReads.map(r => zoomValue(r.text)).filter(v => v !== null);
  const known = value !== null && value !== undefined && !Number.isNaN(value);
  const agree = known ? seen.filter(v => v === value).length : 0;
  const tally = new Map();
  for (const v of seen) if (!Number.isNaN(v) && v !== value) tally.set(v, (tally.get(v) || 0) + 1);
  const others = [...tally].sort((a, b) => b[1] - a[1]).map(([v]) => v);
  const same = known && agree >= 2 && agree === seen.length;
  return {
    value: known ? value : (others[0] ?? null),
    status: same && known ? 'clear' : 'check',
    alternatives: known ? others : others.slice(1),
    agree: known ? agree : (tally.get(others[0]) || 0),
    reads: seen.length,
  };
}

// The last look, at the whole stretch of ink the number stands in. It must show this figure and no longer
// one. reads.unit: the phone's reader saw a "g" on it, which the close reader may take for a digit.
export function wholeAgrees(reads, value) {
  if (!reads) return true;
  const want = String(value);
  let yes = false;
  for (const r of reads) {
    const found = String(r.text).replace(/\s+/g, '').replace(want === '0' ? /^[Oo]/ : /(?!)/, '0').match(/\d(?:[\d.,]*\d)?/);
    if (!found) continue;
    const got = String(parseNumber(found[0])?.value ?? found[0].replace(/[.,]/g, ''));
    if (got === want || (reads.unit && !reads.extra && got.startsWith(want) && /^[0289]$/.test(got.slice(want.length)))) yes = true;
    else if (got.replace('.', '').length > want.replace('.', '').length && got.replace('.', '').includes(want.replace('.', ''))) return false;
    else if (got.includes('.') !== want.includes('.') && got.replace('.', '') === want.replace('.', '')) return false;
  }
  return yes;
}

const withKcal = r => ({ ...r, kcal: r.value === null || !r.unit ? null : r.unit === 'kJ' ? kjToKcal(r.value) : Math.round(r.value) });

// Active + resting should equal total.
export function applySumRule(readings, { confirm = true } = {}) {
  const one = kind => {
    const list = readings.filter(r => r.kind === kind);
    return list.length === 1 ? list[0] : null;
  };
  const a = one('active'), r = one('resting'), t = one('total');
  if (!a || !r || !t || a.unit !== r.unit || r.unit !== t.unit || [a, r, t].some(x => x.value === null)) return readings;
  const diff = Math.abs(a.value + r.value - t.value);
  // Exactly equal confirms all three. Off by 1 or 2 is rounding, but confirms nothing by itself.
  const tolerance = a.unit === 'kJ' ? 8 : 2;
  if (confirm && diff === 0 && ![a, r, t].some(x => x.suspect)) for (const x of [a, r, t]) { x.status = 'clear'; x.why = 'active plus resting equals total'; }
  else if (diff > tolerance) for (const x of [a, r, t]) { x.status = 'check'; x.why = "active plus resting doesn't equal total"; }
  return readings;
}

export const BIG_WORKOUT = 1500;
export const BIG_WORKOUT_QUESTION = "That's a lot for one workout. Is it your whole day?";
// Some apps print a whole day's figure, resting included, as plain "Calories". Never assume it was one workout.
export function askAboutBigWorkout(result) {
  if (result.scope !== 'day' && result.readings.some(r => r.kind === 'plain' && (r.kcal ?? (r.unit === 'kJ' ? kjToKcal(r.value) : r.value)) >= BIG_WORKOUT)) {
    return { ...result, scope: null, scopeWhy: BIG_WORKOUT_QUESTION };
  }
  return result;
}

// two: the parsed values came from the phone's reader alone, and the close-ups are the second opinion.
export function verifyReadings(parsed, zooms, { two = false } = {}) {
  const targets = [...parsed.readings, ...parsed.others];
  const checked = targets.map((item, i) => {
    const { passValues, passConfs, crop, dotted, joined, crowded, broken, fragment, faint, ambiguous, lone, digits, ...rest } = item;
    const d = two ? decideTwo(passValues[0], zooms[i].reads)
      : decide(passValues, zooms[i].reads, passConfs, { suspect: item.suspect, inkBeside: zooms[i].inkBeside, joined, crowded });
    if (two && d.status === 'clear') {
      const doubt = item.suspect ? 'it is not written like a whole number of calories' : broken ? 'part of this number was hard to read'
        : zooms[i].inkBeside ? 'there is something right beside it that was not read' : crowded ? 'another number sits right beside it'
          : zooms[i].gap ? 'there is a space in the middle of it'
            : !wholeAgrees(zooms[i].whole, d.value) ? 'the second reader sees more here than this number' : null;
      if (doubt) { d.status = 'check'; rest.why = doubt; }
    }
    if (d.status === 'clear' && (fragment || faint || ambiguous || lone)) {
      d.status = 'check';
      rest.why = fragment ? 'it was stuck to other marks in the picture' : faint ? 'these digits were hard to make out'
        : ambiguous ? 'it is not certain which name belongs to this number' : 'a single digit with no unit is easy to get wrong';
    }
    // No full pass read the whole stretch: offer what two close-ups agree on, or nothing.
    if (broken && !passValues.some(v => v !== null && !Number.isNaN(v))) {
      if (d.value === null || d.agree < 2) return { ...rest, ...d, value: null, alternatives: [], incomplete: true, why: 'part of this number could not be read, so type what you see' };
      return { ...rest, ...d, status: 'check', why: 'part of this number was hard to read' };
    }
    // More separate shapes in the picture than digits in the number: one was probably lost (119 read as 19).
    const lost = d.value !== null && zooms[i].glyphs > String(d.value).replace(/\D/g, '').length;
    if (lost && d.status === 'clear') { d.status = 'check'; rest.why = 'the picture seems to hold more digits than were read'; }
    // Nothing but broken digits was ever read: show the picture, leave the box empty.
    if (d.value === null && passValues.some(Number.isNaN)) return { ...rest, ...d, incomplete: true, why: 'part of this number seems to be missing, so type what you see' };
    if (crowded && d.status === 'check') rest.why = 'another number sits right beside it';
    if (dotted && d.value !== null) return { ...rest, ...d, alternatives: [...new Set([...d.alternatives, Number(dotted)])], why: `the image shows ${dotted}; the dot may mark thousands` };
    return { ...rest, ...d };
  });
  let readings = checked.slice(0, parsed.readings.length).filter(r => r.value !== null || r.incomplete).map(withKcal);
  const others = checked.slice(parsed.readings.length).filter(r => r.value !== null).map(withKcal);

  // The same figure shown twice is one reading; two different figures for one day-long thing are not to be trusted.
  readings = readings.filter((r, i) => r.value === null || !readings.some((o, j) => o.kind === r.kind && o.value === r.value && o.unit === r.unit
    && ((o.status === 'clear' && r.status !== 'clear') || (o.status === r.status && j < i))));
  for (const kind of ['active', 'resting', 'total']) {
    const same = readings.filter(r => r.kind === kind);
    if (same.length > 1) for (const r of same) { r.status = 'check'; r.alternatives = [...new Set([...r.alternatives, ...same.filter(o => o !== r).map(o => o.value)])]; }
  }
  applySumRule(readings, { confirm: !two });
  // Two unnamed figures may be two views of one thing and would be counted twice: the person has to say.
  if (two && readings.filter(r => r.kind === 'plain').length > 1) {
    for (const r of readings) if (r.kind === 'plain') { r.status = 'check'; r.why = 'there is more than one calorie figure without a name. Say what each one is'; }
  }
  if (readings.some(r => !r.unit)) for (const r of readings) if (!r.unit) r.status = 'check';
  return askAboutBigWorkout({ ...parsed, readings, others });
}
