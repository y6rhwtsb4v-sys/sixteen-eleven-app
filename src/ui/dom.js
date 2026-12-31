// Small DOM helpers. All text goes in as text, never as markup.
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'hidden') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
function add(e, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
}
export const clear = (e, ...kids) => { e.textContent = ''; add(e, kids); return e; };

const PATHS = {
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6',
  progress: 'M5 20V10M12 20V4M19 20v-7',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.4a2.6 2.6 0 100 5.2 2.6 2.6 0 000-5.2zM8 14.4a2.6 2.6 0 100 5.2 2.6 2.6 0 000-5.2z',
  scan: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M8 8.5v7M12 8.5v7M16 8.5v7',
  camera: 'M4 8.5A1.5 1.5 0 015.500 7H8l1.500-2h5L16 7h2.500A1.500 1.500 0 0120 8.500v9a1.500 1.500 0 01-1.500 1.500h-13A1.500 1.500 0 014 17.500zM12 9.700a3.300 3.300 0 100 6.600 3.300 3.300 0 000-6.600z',
  shot: 'M8.500 3h7A2.500 2.500 0 0118 5.500v13a2.500 2.500 0 01-2.500 2.500h-7A2.500 2.500 0 016 18.500v-13A2.500 2.500 0 018.500 3zM9.500 14l1.800-3.500 2 2.600 1.200-1.600',
  heart: 'M12 20s-7.500-4.6-7.500-10A4.200 4.200 0 0112 7.400 4.200 4.200 0 0119.500 10c0 5.400-7.500 10-7.500 10z',
  number: 'M8 5v14M16 5v14M4.500 9.500h15M4.500 14.500h15',
  close: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  back: 'M9 6L3.500 12 9 18M4 12h16.500',
  erase: 'M9 5h10a1.500 1.500 0 011.500 1.500v11A1.500 1.500 0 0119 19H9l-6-7zM11 9.500l5 5M16 9.500l-5 5',
  check: 'M5 12.500l4.500 4.500L19 7.500',
};
const NS = 'http://www.w3.org/2000/svg';
function svg(box, cls) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', box);
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  return s;
}
export function icon(name) {
  const s = svg('0 0 24 24', 'icon');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  s.append(p);
  return s;
}
// The signs in keys: solid bars, drawn so that + - = carry the same weight.
const BARS = {
  '+': [[0, 7.5, 20, 5], [7.5, 0, 5, 20]],
  '-': [[0, 7.5, 20, 5]],
  '=': [[0, 3, 20, 5], [0, 12, 20, 5]],
};
export function sign(which) {
  const s = svg('0 0 20 20', 'sign');
  for (const [x, y, w, hh] of BARS[which]) {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: hh })) r.setAttribute(k, v);
    s.append(r);
  }
  return s;
}

const trueMinus = t => t.replace(/^-/, '\u2212');
export const fmt = n => trueMinus(Math.round(n).toLocaleString('en-US'));
export const fmtG = n => (Math.round(n * 10) / 10).toLocaleString('en-US');
export const fmtValue = n => (n === null || n === undefined ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 3 }));
export const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;

// What a person typed: "1,402", "8.1" or "8,1". null when empty, NaN when it isn't a number.
export function typedNumber(text) {
  let t = String(text ?? '').trim().replace(/\s/g, '');
  if (!t) return null;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}

let uid = 0;
export const nextId = prefix => `${prefix}-${++uid}`;

// The day's sum in words, in the order of the Day screen: goal, plus burned, less eaten.
export function sumText(s) {
  if (s.left === null) return `${fmt(s.eaten)} eaten \u2212 ${fmt(s.counted)} burned = ${fmt(s.net)}.`;
  const result = s.left >= 0 ? `leaves ${fmt(s.left)}.` : `leaves you ${fmt(-s.left)} over.`;
  return `${fmt(s.goal)} + ${fmt(s.counted)} burned \u2212 ${fmt(s.eaten)} eaten ${result}`;
}
