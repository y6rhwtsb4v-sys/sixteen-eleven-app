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
  const words = [], slopes = [];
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
    words.push(...made);
    const a = made[0], z = made[made.length - 1];
    if (a && z && z.x1 - a.x0 > 4 * (a.y1 - a.y0)) slopes.push(((z.y0 + z.y1) - (a.y0 + a.y1)) / ((z.x0 + z.x1) - (a.x0 + a.x1)));
  }
  slopes.sort((a, b) => a - b);
  const mid = slopes.length ? slopes[slopes.length >> 1] : 0;
  return { words, canvas, fx, fy, psm: 0, scale, slope: Math.abs(mid) > 0.012 && Math.abs(mid) < 0.15 ? mid : 0 };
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
