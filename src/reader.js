// Reading text in a picture, on this device. Two full passes, then every number is read again up close.
import { getAsset, base64FromBytes } from './assets.js';
import { prep, baseScale, sizeOf, zoomCrop } from './image.js';
import { parseFitness, verifyReadings, classifyLabel, zoomValue } from './parse-fitness.js';
import { kjToKcal } from './calc.js';
import { hasVision, visionPass, gapInside, inkTarget, wholeWord } from './vision.js';
import { parseLabel } from './parse-label.js';

export const TOO_OLD = 'This browser is too old to read images. Update it, or type the numbers in.';
const DIGITS = '0123456789.,/';
export const CROP_HEIGHTS = [32, 44, 60];

// A tiny module using a SIMD instruction.
export function hasSimd() {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch { return false; }
}

const aborted = () => new DOMException('cancelled', 'AbortError');

export function createReader() {
  let workerPromise = null, worker = null, closed = false, params = '';

  async function start() {
    if (!hasSimd()) { const e = new Error(TOO_OLD); e.userMessage = TOO_OLD; throw e; }
    const [core, workerJs, lang] = await Promise.all([
      getAsset('tesseract-core.wasm.js'), getAsset('tesseract-worker.min.js'), getAsset('eng.traineddata.gz', 'bytes'),
    ]);
    // The worker gets everything in one piece; its only "fetch" is the bundled language data.
    const shim = `const __b64=${JSON.stringify(base64FromBytes(lang))};self.fetch=(u)=>{if(String(u).includes('traineddata')){const s=atob(__b64),n=s.length,a=new Uint8Array(n);for(let i=0;i<n;i++)a[i]=s.charCodeAt(i);return Promise.resolve(new Response(a));}return Promise.reject(new Error('network blocked'));};\n`;
    const url = URL.createObjectURL(new Blob([shim, core, '\n;', workerJs], { type: 'application/javascript' }));
    const w = await globalThis.Tesseract.createWorker('eng', 1, {
      workerPath: url, workerBlobURL: false, corePath: 'blob-core.js', langPath: 'x', cacheMethod: 'none', gzip: true,
    });
    URL.revokeObjectURL(url);
    if (closed) { w.terminate(); throw aborted(); }
    worker = w;
    return w;
  }
  const ready = () => (workerPromise ||= start());

  function guard(promise, signal) {
    if (!signal) return promise;
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(aborted()); return; }
      const stop = () => { close(); reject(aborted()); };
      signal.addEventListener('abort', stop, { once: true });
      promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
    });
  }

  async function recognize(canvas, psm, whitelist, signal) {
    if (closed || signal?.aborted) throw aborted();
    const w = await guard(ready(), signal);
    const wanted = psm + '|' + whitelist;
    if (wanted !== params) {
      await guard(w.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: whitelist, user_defined_dpi: '220' }), signal);
      params = wanted;
    }
    const r = await guard(w.recognize(canvas, {}, { blocks: true, text: true }), signal);
    return r.data;
  }

  // Words with their symbols, in the original picture's pixels.
  async function fullPass(img, scale, psm, signal) {
    const canvas = prep(img, scale);
    const data = await recognize(canvas, psm, '', signal);
    const size = sizeOf(img);
    const fx = size.w / canvas.width, fy = size.h / canvas.height;
    const box = b => ({ x0: b.x0 * fx, y0: b.y0 * fy, x1: b.x1 * fx, y1: b.y1 * fy });
    const words = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
      words.push({ text: w.text, conf: w.confidence, ...box(w.bbox), symbols: (w.symbols || []).map(s => ({ text: s.text, conf: s.confidence, ...box(s.bbox) })) });
    }
    // How far the lines of text lean, from their baselines (0 for a screenshot).
    const slopes = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
      const base = l.baseline, h = l.bbox.y1 - l.bbox.y0;
      if (base && base.x1 - base.x0 > 3 * h) slopes.push((base.y1 - base.y0) * fy / ((base.x1 - base.x0) * fx));
    }
    slopes.sort((a, b) => a - b);
    const mid = slopes.length ? slopes[slopes.length >> 1] : 0;
    const slope = Math.abs(mid) > 0.005 && Math.abs(mid) < 0.15 ? mid : 0;
    return { words, canvas, fx, fy, psm, scale, slope };
  }

  // Read only the digits of one number at three sizes. `target.crop` is in original pixels.
  async function zoomRead(pass, target, signal, whitelist = DIGITS, heights = CROP_HEIGHTS) {
    const c = target.crop;
    const box = { x0: c.x0 / pass.fx, y0: c.y0 / pass.fy, x1: c.x1 / pass.fx, y1: c.y1 / pass.fy };
    const textHeight = box.y1 - box.y0;
    const pad = textHeight * 0.3;
    const padLeft = Math.min(pad, c.roomLeft / pass.fx), padRight = Math.min(pad, c.roomRight / pass.fx);
    const out = [];
    for (const height of heights) {
      const data = await recognize(zoomCrop(pass.canvas, box, height, textHeight, padLeft, padRight), 7, whitelist, signal);
      out.push({ text: (data.text || '').trim(), conf: data.confidence });
    }
    return out;
  }

  // Is there unexplained ink right beside a number? (A leading "1" the passes missed, for example.)
  function inkBeside(pass, target) {
    const c = target.crop, canvas = pass.canvas;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const h = (c.y1 - c.y0) / pass.fy;
    const y = Math.max(0, Math.round(c.y0 / pass.fy + h * 0.15)), hh = Math.max(1, Math.round(h * 0.75));
    const strip = (from, to) => {
      const x = Math.max(0, Math.round(from)), w = Math.min(canvas.width, Math.round(to)) - x;
      if (w < 2) return false;
      const d = g.getImageData(x, y, w, hh).data;
      // Count the columns that look like part of a character. Borders (full height) and rules (very thin) don't.
      let columns = 0;
      for (let cx = 0; cx < w; cx++) {
        let dark = 0;
        for (let cy = 0; cy < hh; cy++) if (d[(cy * w + cx) * 4] < 110) dark++;
        if (dark >= Math.max(2, hh * 0.12) && dark <= hh * 0.92) columns++;
      }
      return columns >= Math.max(3, h * 0.12);
    };
    const near = h * 0.08;
    const left = c.x0 / pass.fx, right = c.x1 / pass.fx;
    // Look as far as the nearest recognised thing: a little way left (a lost digit), further right (a lost unit).
    const farLeft = Math.min(h * 0.42, c.gapLeft / pass.fx - near), farRight = Math.min(h * 1.2, c.gapRight / pass.fx - near);
    return (farLeft > near && strip(left - farLeft, left - near)) || (farRight > near && strip(right + near, right + farRight));
  }

  // How many separate digit-sized shapes stand where a number is (commas and dots are too short to count).
  function glyphCount(pass, target) {
    const c = target.crop;
    const x = Math.max(0, Math.round(c.x0 / pass.fx)), y = Math.max(0, Math.round(c.y0 / pass.fy));
    const w = Math.min(pass.canvas.width, Math.round(c.x1 / pass.fx)) - x, h = Math.min(pass.canvas.height, Math.round(c.y1 / pass.fy)) - y;
    if (w < 2 || h < 2) return 0;
    const d = pass.canvas.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h).data;
    const ink = new Uint8Array(w * h);
    for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4] < 128 ? 1 : 0;
    let count = 0;
    for (let start = 0; start < ink.length; start++) {
      if (!ink[start]) continue;
      ink[start] = 0;
      const stack = [start];
      let top = h, bottom = 0;
      while (stack.length) {
        const at = stack.pop(), px = at % w, py = (at - px) / w;
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx, ny = py + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h && ink[ny * w + nx]) { ink[ny * w + nx] = 0; stack.push(ny * w + nx); }
        }
      }
      if (bottom - top + 1 >= h * 0.55) count++;
    }
    return count;
  }

  // The whole stretch of ink around a number, so that a part of it left out by both boxes shows up.
  async function wholeRead(pass, digits, signal) {
    const box = wholeWord(pass, digits);
    return zoomRead(pass, { crop: { ...box, roomLeft: 0, roomRight: 0 } }, signal, '', CROP_HEIGHTS.slice(1));
  }

  // Do all the close-ups that read anything give one and the same figure? Only then is the whole look needed.
  const oneFigure = reads => new Set(reads.map(r => zoomValue(r.text)).filter(v => v !== null)).size === 1;

  // A calorie name with no number read beside it: look at the places a number would be. What turns up has
  // only been seen by one reader, so it is offered to be checked.
  async function lookBeside(pass, parsed, signal) {
    const found = [];
    const taken = [...parsed.readings, ...parsed.others];
    const meets = (a, b) => Math.min(a.x1, b.x1) > Math.max(a.x0, b.x0) && Math.min(a.y1, b.y1) > Math.max(a.y0, b.y0);
    let looked = 0;
    for (const line of pass.lines) {
      const c = classifyLabel(line.text);
      if (!c || ['other', 'never'].includes(c.kind) || c.needs || looked >= 3) continue;
      if (!/calor|energy|burn/i.test(line.text) || line.text.split(' ').length > 4 || /\d{2}/.test(line.text)) continue;
      const kind = c.kind === 'burned' ? (parsed.scope === 'day' ? 'total' : 'plain') : c.kind;
      if (parsed.readings.some(r => r.kind === kind || (r.labelBox && meets(r.labelBox, line)))) continue;
      looked++;
      const h = line.y1 - line.y0, W = pass.size.w, H = pass.size.h;
      const beside = { x0: line.x1 + h * 0.3, y0: line.y0 - h * 0.8, x1: W, y1: line.y1 + h * 0.8 };
      const under = { x0: line.x0 - h, y0: line.y1, x1: line.x0 + Math.max(8 * h, line.x1 - line.x0), y1: line.y1 + h * 4 };
      const over = { ...under, y0: line.y0 - h * 4, y1: line.y0 };
      for (const region of [beside, under, over]) {
        const x0 = Math.max(0, region.x0) / pass.fx, y0 = Math.max(0, region.y0) / pass.fy;
        const w = Math.min(W, region.x1) / pass.fx - x0, hh = Math.min(H, region.y1) / pass.fy - y0;
        if (w < 8 || hh < 8) continue;
        const cut = document.createElement('canvas');
        cut.width = Math.round(w);
        cut.height = Math.round(hh);
        cut.getContext('2d').drawImage(pass.canvas, x0, y0, w, hh, 0, 0, cut.width, cut.height);
        const data = await recognize(cut, 11, '', signal);
        const words = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words);
        const hit = words.map(word => {
          const m = word.text.match(/^(\d{1,2},\d{3}|\d{2,5})(k?cal|kj)?$/i);
          const b = word.bbox;
          return m && { value: Number(m[1].replace(',', '')), unit: /kj/i.test(m[2] || '') ? 'kJ' : 'kcal', box: { x0: (x0 + b.x0) * pass.fx, y0: (y0 + b.y0) * pass.fy, x1: (x0 + b.x1) * pass.fx, y1: (y0 + b.y1) * pass.fy } };
        }).find(n => n && n.value <= 20000 && !(n.value >= 2015 && n.value <= 2040) && ![...taken, ...found].some(t => meets(t.box, n.box)) && !pass.when.some(d => meets(d, n.box)));
        if (!hit) continue;
        found.push({
          kind, unit: hit.unit, goal: null, box: hit.box, labelBox: { x0: line.x0, y0: line.y0, x1: line.x1, y1: line.y1 }, rawText: `${line.text} ${hit.value}`,
          value: hit.value, kcal: hit.unit === 'kJ' ? kjToKcal(hit.value) : hit.value, status: 'check', alternatives: [], agree: 0, reads: 1,
          why: 'only the second reader found this number, so check it against the picture',
        });
        break;
      }
    }
    return found;
  }

  // The phone's reader found the words; this reader looks again at each calorie number, up close.
  async function checkNumbers(pass, parsed, { signal, onProgress, from }) {
    const zooms = [];
    for (let i = 0; i < parsed.readings.length; i++) {
      onProgress(from + (0.98 - from) * (i / parsed.readings.length), 'Checking each number');
      const t = inkTarget(pass, parsed.readings[i]);
      const reads = await zoomRead(pass, t, signal);
      const whole = oneFigure(reads) ? await wholeRead(pass, t.digits, signal) : null;
      zooms.push({ reads, whole, inkBeside: inkBeside(pass, t), glyphs: glyphCount(pass, t), gap: gapInside(pass, t.digits) });
    }
    // Other numbers are only offered for the person to pick, and are never marked certain.
    for (let i = 0; i < parsed.others.length; i++) zooms.push({ reads: [], inkBeside: false, glyphs: 0 });
    return zooms;
  }

  async function readFitness(img, { vision = null, signal, onProgress = () => {}, now = new Date() } = {}) {
    const size = sizeOf(img);
    const s = baseScale(size.w, size.h);
    onProgress(0.05, 'Getting ready');
    await guard(ready(), signal);
    let apple = null;
    if (hasVision(vision)) {
      onProgress(0.2, 'Reading the image');
      apple = visionPass(vision, prep(img, s), size, s);
      const parsed = parseFitness([apple], { now });
      if (parsed.readings.length) {
        const zooms = await checkNumbers(apple, parsed, { signal, onProgress, from: 0.4 });
        const result = verifyReadings(parsed, zooms, { two: true });
        result.readings.push(...await lookBeside(apple, result, signal));
        // Where the screen names active, resting or total, a figure whose own name was lost may be any of them.
        const day = k => k === 'active' || k === 'resting' || k === 'total';
        const named = result.readings.some(r => day(r.kind)) || apple.lines.some(l => { const c = classifyLabel(l.text); return c && !c.needs && day(c.kind); });
        if (named) {
          for (const r of result.readings) {
            if (r.kind !== 'plain' || r.status !== 'clear') continue;
            r.status = 'check';
            r.why = 'the name beside this number was not read. Say what it is';
          }
        }
        onProgress(1, 'Done');
        return result;
      }
    }
    onProgress(0.2, 'Reading the image');
    const a = await fullPass(img, s, 11, signal);
    onProgress(0.45, 'Reading the image again');
    const b = await fullPass(img, s * 0.6, 11, signal);
    const parsed = parseFitness([a, b], { now });
    const targets = [...parsed.readings, ...parsed.others];
    const zooms = [];
    for (let i = 0; i < targets.length; i++) {
      onProgress(0.65 + 0.33 * (i / Math.max(1, targets.length)), 'Checking each number');
      zooms.push({ reads: await zoomRead(a, targets[i], signal), inkBeside: inkBeside(a, targets[i]), glyphs: glyphCount(a, targets[i]) });
    }
    onProgress(1, 'Done');
    const result = verifyReadings(parsed, zooms);
    // The phone's reader saw no calorie number here, so nothing can have two readers behind it.
    if (apple) {
      for (const r of [...result.readings, ...result.others]) {
        if (r.status !== 'clear') continue;
        r.status = 'check';
        r.why = 'only one of the two readers found this number';
      }
    }
    return result;
  }

  async function labelPasses(img, { signal, onProgress = () => {} } = {}) {
    const s = baseScale(sizeOf(img).w, sizeOf(img).h);
    onProgress(0.05, 'Getting ready');
    await guard(ready(), signal);
    const plan = [[1, 6], [0.6, 6], [0.6, 11]];
    const passes = [];
    for (let i = 0; i < plan.length; i++) {
      onProgress(0.2 + 0.25 * i, i ? 'Reading the label again' : 'Reading the label');
      passes.push(await fullPass(img, s * plan[i][0], plan[i][1], signal));
    }
    onProgress(1, 'Done');
    return passes;
  }

  // Close-up reads of each place parseLabel points at.
  async function labelZooms(pass, targets, { signal, onProgress, from, two }) {
    const zooms = {};
    for (let i = 0; i < targets.length; i++) {
      onProgress(from + (0.99 - from) * (i / targets.length), 'Checking each number');
      const { key, box, anyText, word } = targets[i];
      const h = box.y1 - box.y0;
      let crop = { ...box, roomLeft: h * 0.15, roomRight: h * (anyText ? 0.2 : word ? 0.05 : 0.05) };
      if (two) crop = inkTarget(pass, { digits: box, crop }).crop;
      zooms[key] = await zoomRead(pass, { crop }, signal, anyText || word ? '' : DIGITS);
      if (word) {
        zooms[key].unit = /g$/i.test(word);
        zooms[key].extra = glyphCount(pass, { crop }) > word.replace(/[.,'\u2019]/g, '').length;
      }
      if (two && !anyText) {
        const at = targets[i].digits || box;
        zooms[key].whole = Object.assign(await wholeRead(pass, inkTarget(pass, { digits: at, crop: at }).digits, signal), { unit: zooms[key].unit, extra: zooms[key].extra });
      }
    }
    return zooms;
  }

  async function readLabel(img, { vision = null, signal, onProgress = () => {} } = {}) {
    const size = sizeOf(img);
    onProgress(0.05, 'Getting ready');
    await guard(ready(), signal);
    let apple = null;
    if (hasVision(vision)) {
      onProgress(0.2, 'Reading the label');
      const s = baseScale(size.w, size.h);
      apple = visionPass(vision, prep(img, s), size, s);
      const draft = parseLabel([apple], { two: true });
      if (draft.columns.some(c => c.kcal.value !== null)) {
        const zooms = await labelZooms(apple, draft.targets, { signal, onProgress, from: 0.4, two: true });
        onProgress(1, 'Done');
        return parseLabel([apple], { two: true, zooms });
      }
    }
    const passes = await labelPasses(img, { signal, onProgress: (f, t) => onProgress(f * 0.7, t) });
    const draft = parseLabel(passes);
    const zooms = await labelZooms(passes[0], draft.targets, { signal, onProgress, from: 0.7, two: false });
    onProgress(1, 'Done');
    const result = parseLabel(passes, { zooms });
    // The phone's reader saw no calories here, so nothing can have two readers behind it.
    if (apple) {
      for (const c of result.columns) for (const f of ['kcal', 'fat', 'carbs', 'protein']) if (c[f].status === 'clear') c[f].status = 'check';
      if (result.serving) result.serving.status = 'check';
    }
    return result;
  }

  function close() {
    closed = true;
    worker?.terminate();
    worker = null;
    workerPromise = null;
  }

  return { readFitness, readLabel, labelPasses, fullPass, ready, close };
}
