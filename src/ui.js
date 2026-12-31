// Small DOM helpers. All text goes in as text, never as markup.
export const $ = (s, root = document) => root.querySelector(s);

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'hidden') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}
export const clear = (e, ...kids) => { e.textContent = ''; e.append(...kids.flat(Infinity).filter(Boolean)); return e; };

const trueMinus = t => t.replace(/^-/, '\u2212');
export const fmt = n => trueMinus(Math.round(n).toLocaleString('en-US'));
export const fmtG = n => (Math.round(n * 10) / 10).toLocaleString('en-US');
export const fmtValue = n => (n === null || n === undefined ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 3 }));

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

// A labelled input.
export function field(label, attrs = {}, ...after) {
  const id = attrs.id || nextId('f');
  const input = h(attrs.options ? 'select' : 'input', { ...attrs, id, options: null, value: null, autocomplete: 'off' });
  if (attrs.options) for (const [value, text] of attrs.options) input.append(h('option', { value }, text));
  if (attrs.value !== undefined && attrs.value !== null) input.value = attrs.value;
  return { input, el: h('div', { class: 'field' }, h('label', { for: id }, label), input, after) };
}
export const numberField = (label, attrs = {}, ...after) => field(label, { type: 'text', inputmode: 'decimal', ...attrs }, ...after);

// A file chooser dressed as a drop area.
export function picker(title, hint, onFiles, { multiple = false } = {}) {
  const id = nextId('file');
  const input = h('input', { type: 'file', id, class: 'visually-hidden', accept: 'image/*', multiple });
  input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; if (files.length) onFiles(files); });
  const zone = h('label', { class: 'drop', for: id }, h('strong', null, title), h('span', { class: 'hint' }, hint), input);
  zone.addEventListener('dragover', ev => { ev.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', ev => {
    ev.preventDefault();
    ev.stopPropagation();
    zone.classList.remove('over');
    const files = [...(ev.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  });
  return zone;
}

export function openDialog(dialog) { if (!dialog.open) dialog.showModal(); }

let toastTimer = null;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}
export const status = (ok, extra) => h('span', { class: 'badge ' + (ok ? 'good' : 'warn') }, extra || (ok ? 'Reads clearly' : 'Double-check'));
