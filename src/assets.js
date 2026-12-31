// One place that returns a bundled file: from the page itself (single-file build) or from assets/ (hosted build).
const inline = name => (typeof document === 'undefined' ? null : document.getElementById('asset-' + name));

export function bytesFromBase64(b64) {
  const s = atob(b64.trim());
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function base64FromBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// type: 'text' or 'bytes'
export async function getAsset(name, type = 'text') {
  const el = inline(name);
  if (el) return type === 'text' ? el.textContent : bytesFromBase64(el.textContent);
  const res = await fetch('assets/' + name);
  if (!res.ok) throw new Error('missing file ' + name);
  return type === 'text' ? res.text() : new Uint8Array(await res.arrayBuffer());
}
