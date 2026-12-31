// The pieces every screen is made of: keys, rows, fields, choices.
import { h, icon, sign, nextId, clear, fmtValue } from './dom.js';
import { haptic } from '../native.js';

// A full-width key at the bottom edge. `set(label, disabled)` keeps it in step.
export function bigKey(mark, label, onclick, { paper = false, type = 'button', form = null } = {}) {
  const text = h('span', null, label);
  const el = h('button', { class: 'key' + (paper ? ' paper' : ''), type, form, onclick }, mark ? sign(mark) : null, text);
  el.set = (next, disabled = false) => { text.textContent = next; el.disabled = disabled; };
  return el;
}

// A tappable line: an icon, a title with a line under it, and something at the end.
export function row({ lead, title, sub, value, onclick, label, chevron, cls = '', after }) {
  const main = [
    lead ? icon(lead) : null,
    h('span', { class: 't' }, h('span', { class: 'name' }, title), sub ? h('small', null, sub) : null),
    value !== undefined && value !== null ? h('span', { class: 'k' }, value) : null,
    chevron ? icon('right') : null,
  ];
  const hit = onclick
    ? h('button', { class: 'hit', type: 'button', onclick, 'aria-label': label }, main)
    : h('div', { class: 'hit' }, main);
  return h('div', { class: 'row ' + cls }, hit, after);
}

// The square + at the end of a row: adds at once, then shows a tick for a second so nobody taps twice.
export function plusButton(label, onclick, { done = true, ticked = false } = {}) {
  const b = h('button', { class: 'plus', type: 'button', 'aria-label': label });
  let until = 0;
  const rest = () => { b.classList.remove('done'); clear(b, sign('+')); b.setAttribute('aria-label', label); };
  const tick = () => {
    b.classList.add('done');
    clear(b, icon('check'));
    b.setAttribute('aria-label', 'Added');
    setTimeout(rest, 1100);
  };
  if (ticked) tick(); else rest();
  b.addEventListener('click', () => {
    const now = performance.now();
    if (now < until || b.classList.contains('done')) return;
    until = now + 700;
    haptic('light');
    if (done) tick();
    onclick();
  });
  return b;
}

// The line under a food's name. "1 serving" says nothing, so it is left out.
export function servingText({ serving, qty }) {
  const plain = !serving || serving === '1 serving' || serving === 'serving';
  if (qty === 1) return plain ? '' : serving;
  return plain ? `${fmtValue(qty)} servings` : `${fmtValue(qty)} \u00d7 ${serving}`;
}

export const textButton = (label, onclick, attrs = {}) => h('button', { class: 'txt', type: 'button', onclick, ...attrs }, label);

// An input with its name above it.
export function field(label, attrs = {}, ...after) {
  const id = attrs.id || nextId('f');
  const select = !!attrs.options;
  const input = h(select ? 'select' : 'input', { autocomplete: 'off', ...attrs, id, options: null, value: null });
  if (select) for (const [value, text] of attrs.options) input.append(h('option', { value }, text));
  if (attrs.value !== undefined && attrs.value !== null) input.value = attrs.value;
  const box = select ? h('span', { class: 'selectbox' }, input, icon('down')) : input;
  return { input, el: h('div', { class: 'field' }, h('label', { for: id }, label), box, after) };
}
export const numberField = (label, attrs = {}, ...after) => field(label, { type: 'text', inputmode: 'decimal', enterkeyhint: 'done', ...attrs }, ...after);

// One choice out of a few, as a row of words with a line under the chosen one.
export function tabs(label, options, value, onchange) {
  const el = h('div', { class: 'tabs', role: 'radiogroup', 'aria-label': label });
  let current = value;
  const draw = () => clear(el, options.map(([v, text]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(v === current),
    onclick: () => { if (v === current) return; current = v; draw(); el.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true }); onchange(v); },
  }, text)));
  draw();
  el.get = () => current;
  return el;
}

// One choice out of a few, as a list of full rows.
export function choices(label, options, value, onchange, { inline = false } = {}) {
  const el = h('div', { class: 'choices' + (inline ? ' inline' : ''), role: 'radiogroup', 'aria-label': label });
  let current = value;
  const draw = () => clear(el, options.map(([v, text, sub]) => h('button', {
    class: 'choice', type: 'button', role: 'radio', 'aria-checked': String(v === current),
    onclick: () => { current = v; draw(); el.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true }); onchange(v); },
  }, h('span', { class: 'mark', 'aria-hidden': 'true' }), h('span', { class: 't' }, h('span', { class: 'name' }, text), sub ? h('small', null, sub) : null))));
  draw();
  el.get = () => current;
  return el;
}
