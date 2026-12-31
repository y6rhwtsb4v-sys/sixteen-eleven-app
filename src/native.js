// The phone, behind one object. In the app it is the NoNonsense plugin; in a browser each call has a
// stand-in (file inputs, localStorage, fetch, downloads), so everything can be tried without a phone.
const cap = () => globalThis.Capacitor;
const plugin = () => (cap()?.isNativePlatform?.() ? cap().Plugins?.NoNonsense : null);

export const isNative = () => !!plugin();

const KEY = 'calorie-tracker-2';
const PREV = KEY + '-previous';
const DAMAGED = KEY + '-damaged';
const store = () => globalThis.localStorage;
const parses = s => { try { JSON.parse(s); return true; } catch { return false; } };

const web = {
  async loadState() {
    const raw = store().getItem(KEY);
    // Writing straight away proves saving works (some private windows read but refuse to write).
    store().setItem(KEY + '-test', '1');
    store().removeItem(KEY + '-test');
    if (!raw || parses(raw)) return { json: raw, recovered: false };
    store().setItem(DAMAGED, raw);
    const prev = store().getItem(PREV);
    return prev && parses(prev) ? { json: prev, recovered: true } : { json: raw, recovered: false };
  },
  async saveState({ json }) {
    const old = store().getItem(KEY);
    if (old && old !== json && parses(old)) { try { store().setItem(PREV, old); } catch { /* no room for a second copy */ } }
    store().setItem(KEY, json);
    return {};
  },
  pickImage: () => chooseFile(false),
  takePhoto: () => chooseFile(true),
  scan: () => chooseFile(true),
  async readText() { return null; },
  async classify() { return { labels: [] }; },
  async getJson({ url }) {
    if (!/^https:\/\/([a-z0-9-]+\.)*openfoodfacts\.org\//.test(url)) throw new Error('not allowed');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      let json = null;
      try { json = await res.json(); } catch { /* not JSON */ }
      return { status: res.status, json };
    } catch (e) {
      // The same codes the iPhone side gives.
      throw Object.assign(new Error(e.message), { code: e.name === 'AbortError' ? 'TIMEOUT' : 'OFFLINE' });
    } finally { clearTimeout(timer); }
  },
  async healthAvailable() { return { available: false }; },
  async healthRequest() { return { asked: false }; },
  async healthDay() { return { active: null, resting: null, workouts: [] }; },
  async healthWeights() { return { weights: [] }; },
  async shareFile({ name, text }) {
    const type = name.endsWith('.csv') ? 'text/csv' : name.endsWith('.json') ? 'application/json' : 'text/plain';
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
      const file = new File([text], name, { type });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return { done: true }; }
        catch (e) { if (e?.name === 'AbortError') return { done: false }; }
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return { done: true };
  },
  async haptic() { return {}; },
  // Only the App Store sells anything, so a browser has no prices to show.
  async tips() { return []; },
  async tip() { return { result: 'failed' }; },
  async info() { return { version: typeof APP_VERSION === 'string' ? APP_VERSION : '', build: 'web', args: [] }; },
};

function chooseFile(camera) {
  return new Promise(resolve => {
    document.getElementById('nnc-file')?.remove();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.id = 'nnc-file';
    input.hidden = true;
    if (camera) input.capture = 'environment';
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.remove();
      if (!file) return resolve({ cancelled: true });
      const path = URL.createObjectURL(file);
      try {
        const img = await decode(path);
        resolve({ path, w: img.naturalWidth, h: img.naturalHeight });
      } catch { resolve({ path, w: 0, h: 0 }); }
    });
    input.addEventListener('cancel', () => { input.remove(); resolve({ cancelled: true }); });
    // Inside the open sheet, so that a modal dialog does not swallow the click.
    (document.querySelector('dialog[open]') || document.body).append(input);
    input.click();
  });
}

export const fileUrl = path => (plugin() ? cap().convertFileSrc(path) : path);

async function decode(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export const CANNOT_OPEN = "That picture couldn't be opened. Choose another, or type the number.";

// A picked or scanned file as an image, with a short fingerprint of its bytes (to notice it being added twice).
export async function loadImage(path) {
  try {
    const src = fileUrl(path);
    const img = await decode(src);
    const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let a = 0x811c9dc5, b = 0x1000193;
    for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 16777619); b = Math.imul(b + bytes[i], 2246822519) ^ (b >>> 13); }
    return { img, hash: `${bytes.length}-${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}` };
  } catch {
    const e = new Error(CANNOT_OPEN);
    e.userMessage = CANNOT_OPEN;
    throw e;
  }
}

// What the phone's own text reader found, or null where there isn't one.
export async function vision(path) {
  if (!plugin()) return web.readText({ path });
  try { return await plugin().readText({ path }); } catch { return null; }
}

export async function barcodes(path, fallback) {
  if (plugin()) {
    try { return (await plugin().readBarcodes({ path })).codes.map(c => c.v); } catch { return []; }
  }
  return fallback();
}

export const canClassify = () => !!plugin() || !!globalThis.__nncClassify;

const call = name => args => {
  const p = plugin();
  if (p) return p[name](args || {});
  if (name === 'classify' && globalThis.__nncClassify) return Promise.resolve(globalThis.__nncClassify());
  // Tests put a pretend phone here.
  const fake = globalThis.__nncPhone?.[name];
  if (fake) return Promise.resolve(fake(args || {}));
  return web[name](args || {});
};

export const native = Object.fromEntries(Object.keys(web).map(name => [name, call(name)]));

// The reading code tells "no internet" by the words, so the phone's OFFLINE code is put into them.
const getJson = native.getJson;
native.getJson = args => getJson(args).catch(e => { throw e?.code === 'OFFLINE' ? Object.assign(new Error('offline'), { code: e.code }) : e; });

// A tip that was waiting for approval has gone through. Returns a way to stop listening.
export function onTipDone(fn) {
  const p = plugin();
  if (!p) return globalThis.__nncPhone?.onTipDone?.(fn) || (() => {});
  const handle = p.addListener?.('tipDone', fn);
  return () => { Promise.resolve(handle).then(h => h?.remove?.()).catch(() => {}); };
}

export const haptic = kind => { native.haptic({ kind }).catch(() => {}); };
