// The phone's own text recognition (readText) turned into the word lists the parsers read.
// Its boxes are tightened to the ink, and each character is placed by looking at the picture, so that the
// close-up reads of the second reader look at exactly the right spot.

// Black-on-white canvas from prep() -> a quick ink test.
function inkMap(canvas) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  return { w, h, at: (x, y) => d[(y * w + x) * 4] < 128 };
}

const clampBox = (ink, b) => ({
  x0: Math.max(0, Math.floor(b.x0)), y0: Math.max(0, Math.floor(b.y0)),
  x1: Math.min(ink.w, Math.ceil(b.x1)), y1: Math.min(ink.h, Math.ceil(b.y1)),
});

function columnInk(ink, b) {
  const cols = new Array(Math.max(0, b.x1 - b.x0)).fill(0);
  for (let x = b.x0; x < b.x1; x++) for (let y = b.y0; y < b.y1; y++) if (ink.at(x, y)) cols[x - b.x0]++;
  return cols;
}

// Shrink a box (canvas pixels) to the ink inside it. A box with almost no ink is left alone.
function tighten(ink, box) {
  const b = clampBox(ink, box);
  const cols = columnInk(ink, b);
  let x0 = cols.findIndex(n => n > 0), x1 = cols.length - 1;
  while (x1 >= 0 && !cols[x1]) x1--;
  // Rows of ink in bands: the box can take in the tops of the line below, so only the heaviest band counts.
  const bands = [], near = Math.max(1, Math.round((b.y1 - b.y0) * 0.04));
  for (let y = b.y0; y < b.y1; y++) {
    let n = 0;
    for (let x = b.x0; x < b.x1; x++) if (ink.at(x, y)) n++;
    // a full-width line is a rule or a card edge, not a character
    if (!n || n >= (b.x1 - b.x0) * 0.95) continue;
    const last = bands[bands.length - 1];
    if (last && y - last.y1 <= near) { last.y1 = y + 1; last.ink += n; }
    else bands.push({ y0: y, y1: y + 1, ink: n });
  }
  const main = bands.sort((p, q) => q.ink - p.ink)[0];
  const y0 = main ? main.y0 : null, y1 = main?.y1;
  if (x0 < 0 || y0 === null || y1 - y0 < (b.y1 - b.y0) * 0.35) return b;
  return { x0: b.x0 + x0, x1: b.x0 + x1 + 1, y0, y1 };
}

const WIDTH = ch => (/[.,:'|!il1]/.test(ch) ? 0.5 : /[\/()\[\]tfrj]/.test(ch) ? 0.65 : /[mwMW%]/.test(ch) ? 1.2 : /[a-z]/.test(ch) ? 0.8 : 1);

// Cuts a stretch of ink into characters: each about its usual width, cut where there is least ink.
function split(cols, chars, height) {
  const n = chars.length, W = cols.length;
  const unit = W / chars.reduce((s, c) => s + WIDTH(c), 0);
  let cost = new Float64Array(W + 1).fill(Infinity);
  cost[0] = 0;
  const from = [];
  for (let i = 0; i < n; i++) {
    const want = WIDTH(chars[i]) * unit, next = new Float64Array(W + 1).fill(Infinity), back = new Int32Array(W + 1);
    for (let end = 1; end <= W; end++) {
      const at = end === W ? 0 : 3 * cols[end] / Math.max(1, height);
      for (let start = Math.max(0, Math.round(end - 2.2 * want)); start < end; start++) {
        const off = (end - start - want) / unit;
        const c = cost[start] + off * off + at;
        if (c < next[end]) { next[end] = c; back[end] = start; }
      }
    }
    cost = next;
    from.push(back);
  }
  const spans = new Array(n);
  for (let i = n - 1, end = W; i >= 0; i--) {
    const start = from[i][end] || 0;
    spans[i] = [start, end];
    end = start;
  }
  return spans;
}

// Where each character sits. Runs of ink are used when there is one per character; otherwise the box is
// shared out by typical widths and each cut moved to the emptiest column nearby.
function placeChars(ink, box, text) {
  const chars = [...text];
  const b = clampBox(ink, box);
  const cols = columnInk(ink, b);
  const runs = [];
  for (let i = 0; i < cols.length; i++) {
    if (!cols[i]) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else runs.push([i, i + 1]);
  }
  const spans = runs.length === chars.length ? runs : split(cols, chars, b.y1 - b.y0);
  return chars.map((ch, i) => ({ text: ch, x0: b.x0 + spans[i][0], x1: b.x0 + spans[i][1], y0: b.y0, y1: b.y1 }));
}

const MONTHS = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const WHEN = new RegExp([
  `\\b${MONTHS} ?\\d{1,2}(?:st|nd|rd|th)?\\b(?!,\\d{3})(?:,? ?20\\d\\d\\b)?`, // Dec 30, 2026
  `\\b\\d{1,2}(?:st|nd|rd|th)? ${MONTHS}(?![a-z])(?:,? ?20\\d\\d\\b)?`, // 30 December 2026
  `\\b${MONTHS},? ?20\\d\\d\\b`, // December 2026
  '\\b\\d{1,4}([/.-])\\d{1,2}\\1\\d{2,4}\\b', // 12/30/2026
  '\\b\\d{1,2}(?::\\d\\d)? ?(?:[ap]\\.?m\\.?)? ?[-–—] ?\\d{1,2}(?::\\d\\d)? ?[ap]\\.?m\\b', // 7 - 9 PM
  '\\b\\d{1,2}:\\d\\d(?::\\d\\d)?', // 8:12
].join('|'), 'gi');

// The words of a line that belong to a date or a time.
function datedWords(texts) {
  const line = texts.join(' ');
  const spans = [...line.matchAll(WHEN)].map(m => [m.index, m.index + m[0].length]);
  let at = 0;
  return texts.map(t => {
    const from = at, to = at + t.length;
    at = to + 1;
    return spans.some(([a, b]) => from < b && to > a) && !/k?cal|kj/i.test(t);
  });
}

// How far the picture leans. Apple's words carry no slope, so it is taken from the lean that puts the most
// words that are far apart (a label and its number) level with each other.
function leanOf(words) {
  const list = words.map(w => ({ x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2, h: w.y1 - w.y0, x0: w.x0, x1: w.x1 }));
  const score = s => {
    let total = 0;
    for (let i = 0; i < list.length; i++) {
      for (let j = 0; j < list.length; j++) {
        const a = list[i], b = list[j], h = Math.min(a.h, b.h);
        if (b.x0 - a.x1 < h) continue;
        const off = Math.abs(b.y - a.y - s * (b.x - a.x)) / h;
        if (off < 0.3) total += 1 - off / 0.3;
      }
    }
    return total;
  };
  const flat = score(0);
  let best = 0, top = flat;
  for (let s = 0.005; s <= 0.0901; s += 0.0025) {
    for (const v of [s, -s]) { const got = score(v); if (got > top + 0.05) { top = got; best = v; } }
  }
  return Math.abs(best) > 0.012 && top > flat * 1.15 + 0.3 ? best : 0;
}

export const hasVision = v => !!v && Array.isArray(v.lines) && v.lines.length > 0;

/**
 * pass: { words, canvas, fx, fy, psm, scale, slope } as fullPass() returns, words in original pixels.
 * canvas is prep() of the picture; size is the picture's own size.
 */
export function visionPass(vision, canvas, size, scale) {
  const fx = size.w / canvas.width, fy = size.h / canvas.height;
  // readText gives pixels of the file it read; the picture here is the same file
  const kx = size.w / (vision.w || size.w), ky = size.h / (vision.h || size.h);
  const ink = inkMap(canvas);
  const toCanvas = ([x, y, w, h]) => ({ x0: x * kx / fx, y0: y * ky / fy, x1: (x + w) * kx / fx, y1: (y + h) * ky / fy });
  const toImage = b => ({ x0: b.x0 * fx, y0: b.y0 * fy, x1: b.x1 * fx, y1: b.y1 * fy });
  const words = [], when = [], lines = [];
  for (const line of vision.lines) {
    const list = Array.isArray(line.w) && line.w.length ? line.w : [{ t: line.t, b: line.b }];
    const conf = Math.round((Number(line.c) || 0) * 100);
    const made = [];
    for (const word of list) {
      // (the arrow drawn after "Move" is often read as a letter stuck to the word)
      const text = String(word.t ?? '').trim().replace(/^(move)[rx>\u203a]$/i, '$1');
      if (!text || !Array.isArray(word.b) || !word.b.every(Number.isFinite)) continue;
      // the width of the ink, the height the reader gave (spacing is judged against it)
      const whole = toCanvas(word.b), box = { ...tighten(ink, whole), y0: whole.y0, y1: whole.y1 };
      const symbols = /\d/.test(text) ? placeChars(ink, box, text).map(s => ({ text: s.text, conf, ...toImage(s) })) : [];
      made.push({ text, conf, ...toImage(box), symbols });
    }
    datedWords(made.map(w => w.text)).forEach((is, i) => { if (is) when.push(made[i]); });
    words.push(...made);
    if (made.length) {
      lines.push({
        text: made.map(w => w.text).join(' '),
        x0: Math.min(...made.map(w => w.x0)), y0: Math.min(...made.map(w => w.y0)),
        x1: Math.max(...made.map(w => w.x1)), y1: Math.max(...made.map(w => w.y1)),
      });
    }
  }
  return { words, when, lines, size, canvas, fx, fy, psm: 0, scale, slope: leanOf(words), two: true };
}

// The stretch of ink a number stands in: everything on either side of it up to a real space. "51" read
// where "512/600" is printed gives back the whole "512/600". Boxes in original pixels.
export function wholeWord(pass, digits) {
  const ink = inkMap(pass.canvas);
  const b = clampBox(ink, { x0: digits.x0 / pass.fx, y0: digits.y0 / pass.fy, x1: digits.x1 / pass.fx, y1: digits.y1 / pass.fy });
  const h = b.y1 - b.y0, gap = Math.max(2, h * 0.45), reach = h * 6;
  const inked = x => {
    let n = 0;
    for (let y = b.y0; y < b.y1; y++) if (ink.at(x, y)) n++;
    // a card edge or table rule carries on past the line, unlike the stem of a "1"
    const past = y => y >= 0 && y < ink.h && ink.at(x, y);
    const rule = n >= h * 0.95 && past(b.y0 - Math.ceil(h * 0.3)) && past(b.y1 + Math.ceil(h * 0.3));
    return n > 0 && !rule;
  };
  let x0 = b.x0, x1 = b.x1;
  for (let x = b.x0 - 1, empty = 0; x >= 0 && b.x0 - x < reach && empty < gap; x--) if (inked(x)) { x0 = x; empty = 0; } else empty++;
  for (let x = b.x1, empty = 0; x < ink.w && x - b.x1 < reach && empty < gap; x++) if (inked(x)) { x1 = x + 1; empty = 0; } else empty++;
  return { x0: x0 * pass.fx, y0: digits.y0, x1: x1 * pass.fx, y1: digits.y1 };
}

// Is there a space inside what was taken for one number? (Two numbers run together.) Box in original pixels.
export function gapInside(pass, box) {
  const ink = inkMap(pass.canvas);
  const b = clampBox(ink, { x0: box.x0 / pass.fx, y0: box.y0 / pass.fy, x1: box.x1 / pass.fx, y1: box.y1 / pass.fy });
  const h = b.y1 - b.y0;
  let run = 0, started = false;
  for (const n of columnInk(ink, b)) {
    if (n) { if (started && run > h * 0.55) return true; started = true; run = 0; } else run++;
  }
  return false;
}

// The same target with its boxes cut to the height of the ink, for the close-up reads. Boxes in original pixels.
export function inkTarget(pass, target) {
  const ink = inkMap(pass.canvas);
  const cut = o => {
    const t = tighten(ink, { x0: o.x0 / pass.fx, y0: o.y0 / pass.fy, x1: o.x1 / pass.fx, y1: o.y1 / pass.fy });
    return { ...o, y0: t.y0 * pass.fy, y1: t.y1 * pass.fy };
  };
  return { ...target, digits: cut(target.digits), crop: cut(target.crop) };
}
