// Turning a picture file into the flat black-on-white images the reader works with.
export const CANNOT_OPEN = "This browser can't open that image. Try a screenshot, or save it as JPEG or PNG.";

export async function decodeImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty');
    return img;
  } catch {
    const e = new Error(CANNOT_OPEN);
    e.userMessage = CANNOT_OPEN;
    throw e;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const sizeOf = img => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

// Working scale: at most about 4 megapixels, and small pictures are enlarged (up to 3x).
export function baseScale(w, h) {
  let s = w < 700 ? Math.min(3, 1100 / w) : 1;
  const cap = Math.sqrt(4e6 / (w * h));
  return Math.min(s, cap);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Distance of each pixel from its local background colour, normalised, so light, dark and
// gradient screens all become dark text on white.
export function prep(img, scale) {
  const size = sizeOf(img);
  const W = Math.max(1, Math.round(size.w * scale)), H = Math.max(1, Math.round(size.h * scale));
  const c = makeCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, W, H);
  const id = g.getImageData(0, 0, W, H), p = id.data;
  const B = Math.max(16, Math.round(W / 36)), gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const bg = [0, 1, 2].map(() => new Float32Array(gw * gh));
  const step = Math.max(1, Math.floor(B / 12));
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      const v = [[], [], []];
      for (let y = by * B; y < Math.min(H, (by + 1) * B); y += step) {
        for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x += step) {
          const i = (y * W + x) * 4;
          v[0].push(p[i]); v[1].push(p[i + 1]); v[2].push(p[i + 2]);
        }
      }
      for (let k = 0; k < 3; k++) { v[k].sort((a, b) => a - b); bg[k][by * gw + bx] = v[k][v[k].length >> 1]; }
    }
  }
  // Median over the neighbourhood so large numerals don't count as "background".
  const R = 3;
  const src = bg.map(a => {
    const o = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const v = [];
        for (let yy = Math.max(0, y - R); yy <= Math.min(gh - 1, y + R); yy++) {
          for (let xx = Math.max(0, x - R); xx <= Math.min(gw - 1, x + R); xx++) v.push(a[yy * gw + xx]);
        }
        v.sort((q, w) => q - w);
        o[y * gw + x] = v[v.length >> 1];
      }
    }
    return o;
  });
  const lerp = (a, x, y) => {
    const fx = Math.min(gw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(gh - 1, Math.max(0, y / B - 0.5));
    const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    return (a[y0 * gw + x0] * (1 - tx) + a[y0 * gw + x1] * tx) * (1 - ty) + (a[y1 * gw + x0] * (1 - tx) + a[y1 * gw + x1] * tx) * ty;
  };
  const D = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      D[y * W + x] = Math.max(Math.abs(p[i] - lerp(src[0], x, y)), Math.abs(p[i + 1] - lerp(src[1], x, y)), Math.abs(p[i + 2] - lerp(src[2], x, y)));
    }
  }
  const mx = new Float32Array(gw * gh);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      let m = 0;
      for (let y = by * B; y < Math.min(H, (by + 1) * B); y++) for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x++) if (D[y * W + x] > m) m = D[y * W + x];
      mx[by * gw + bx] = m;
    }
  }
  const mx2 = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let m = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) m = Math.max(m, mx[yy * gw + xx]);
      mx2[y * gw + x] = m;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const m = Math.max(70, lerp(mx2, x, y));
      const v = 255 - Math.min(255, D[y * W + x] * 255 / m);
      const i = (y * W + x) * 4;
      p[i] = p[i + 1] = p[i + 2] = v;
      p[i + 3] = 255;
    }
  }
  g.putImageData(id, 0, 0);
  return c;
}

// A piece of a canvas, rescaled so its text is about `height` pixels tall, on a white border.
export function zoomCrop(src, box, height, textHeight, padLeft, padRight) {
  const k = height / Math.max(1, textHeight);
  const padY = textHeight * 0.1; // more than this picks up the line below
  const x = Math.max(0, box.x0 - padLeft), y = Math.max(0, box.y0 - padY);
  const w = Math.max(1, Math.min(src.width, box.x1 + padRight) - x), h = Math.max(1, Math.min(src.height, box.y1 + padY) - y);
  const margin = Math.round(height * 0.4);
  const q = makeCanvas(w * k + margin * 2, h * k + margin * 2), g = q.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, q.width, q.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, x, y, w, h, margin, margin, w * k, h * k);
  return q;
}

// A margin round the box whose edges fall on plain background, so that no letter is cut through.
function cleanEdges(img, box, size) {
  const bh = box.y1 - box.y0;
  const line = Math.max(1, Math.min(bh, 40));
  const pad = Math.max(3, line * 0.3), reach = line * 1.6;
  const x = Math.max(0, Math.floor(box.x0 - reach)), y = Math.max(0, Math.floor(box.y0 - reach));
  const w = Math.max(1, Math.min(size.w, Math.ceil(box.x1 + reach)) - x), h = Math.max(1, Math.min(size.h, Math.ceil(box.y1 + reach)) - y);
  const c = makeCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, x, y, w, h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const clamp = (v, hi) => Math.max(0, Math.min(hi, Math.round(v)));
  const left = clamp(box.x0 - x, w - 1), right = clamp(box.x1 - x, w - 1), top = clamp(box.y0 - y, h - 1), bottom = clamp(box.y1 - y, h - 1);
  const plain = (from, to, at) => {
    let lo = 255, hi = 0;
    for (let i = from; i <= to; i++) { const p = at(i), v = d[p] * 0.3 + d[p + 1] * 0.6 + d[p + 2] * 0.1; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return hi - lo < 48;
  };
  // Walk outwards from the wanted margin until a whole line is plain.
  const find = (start, step, limit, test) => {
    for (let at = start; at >= 0 && at < limit; at += step) if (test(at)) return at;
    return step < 0 ? 0 : limit - 1;
  };
  const column = cx => plain(top, bottom, row => (row * w + cx) * 4);
  const x0 = find(clamp(left - pad, w - 1), -1, w, column), x1 = find(clamp(right + pad, w - 1), 1, w, column);
  const across = cy => plain(x0, x1, col => (cy * w + col) * 4);
  // Up and down: stop in the first gap between lines, so the line above or below stays out.
  const gap = (from, step) => {
    let at = find(from, step, h, across);
    for (let n = 0; n < pad * 0.6 && at + step >= 0 && at + step < h && across(at + step); n++) at += step;
    return at;
  };
  const y0 = gap(top, -1), y1 = gap(bottom, 1);
  return { x0: x + x0, y0: y + y0, x1: x + x1 + 1, y1: y + y1 + 1 };
}

// The piece of the original picture shown to the user as evidence. Box is in original pixels.
export function evidenceCrop(img, box, maxW = 420) {
  const size = sizeOf(img);
  const h = Math.max(1, box.y1 - box.y0);
  const r = cleanEdges(img, box, size);
  const x = r.x0, y = r.y0, w = r.x1 - r.x0, hh = r.y1 - r.y0;
  const k = Math.min(maxW / w, 110 / hh, 3);
  const c = makeCanvas(w * k, hh * k), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, x, y, w, hh, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
