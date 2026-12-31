// How much was eaten: one model for every kind of food, and the screen that shows it.
// A model is { name, units: [...], unit, amount, src, note[] }. A unit is either a countable
// portion { label, serving, per } (nutrition of one) or grams { grams: true, per100 }.
import { h, fmt, fmtG, fmtValue, sign, icon } from './dom.js';
import { bigKey } from './parts.js';
import { setNumber, loadFace } from '../number.js';
import { parseAmount, lineKcal } from '../calc.js';
import { MEALS } from '../store.js';
import { isOldBrandFood, tokens, stem } from '../foods.js';
import { normalPortion } from './logic.js';

const cut = v => (v === null || v === undefined ? null : Math.round(v * 100) / 100);
const scale = (n, k) => ({ kcal: cut(n.kcal * k), p: n.p === null ? null : cut(n.p * k), c: n.c === null ? null : cut(n.c * k), f: n.f === null ? null : cut(n.f * k) });
const portionText = (amount, desc, grams) => `${amount === 1 ? '' : fmtValue(amount) + ' '}${desc}, ${fmtValue(grams)} g`;
const gramsUnit = per100 => ({ grams: true, label: 'grams', per100 });

export function usdaModel(food) {
  const units = food.portions.map(([amount, desc, grams]) => {
    const label = portionText(amount, desc, grams);
    return { label, serving: label, per: scale(food, grams / 100), weight: grams };
  });
  units.push(gramsUnit(scale(food, 1)));
  const normal = normalPortion(food);
  const at = units.findIndex(u => u.weight === normal.grams);
  const model = {
    name: food.name, units, unit: at >= 0 ? at : units.length - 1, amount: at >= 0 ? 1 : 100,
    src: { type: 'usda', ref: food.id },
    notes: [`USDA food ${food.id}, Standard Reference 28`],
  };
  if (isOldBrandFood(food)) model.notes.push('USDA figure from 2015 or earlier. The recipe may have changed.');
  return model;
}

const SOURCE = {
  usda: ref => `USDA food ${ref}, Standard Reference 28`,
  off: () => 'From Open Food Facts, entered by volunteers. Check it against the package.',
  label: () => 'Read from a label',
  typed: () => 'Typed by you',
};

// A food that was logged before, or one that is already in the log.
export function loggedModel(food) {
  const grams = food.qty === 1 && /^(\d+(?:\.\d+)?) g$/.exec(food.serving);
  const per = { kcal: food.kcal, p: food.p, c: food.c, f: food.f };
  const units = grams && Number(grams[1]) > 0
    ? [gramsUnit(scale(per, 1 / Number(grams[1])))]
    : [{ label: food.serving || 'serving', serving: food.serving, per, weight: null }];
  return {
    name: food.name, units, unit: 0, amount: grams ? Number(grams[1]) : food.qty, src: { ...food.src },
    notes: [SOURCE[food.src.type](food.src.ref)],
  };
}

// An item from Open Food Facts: its figures are for `grams` grams.
export function brandModel(item) {
  const per = { kcal: item.kcal, p: item.p ?? null, c: item.c ?? null, f: item.f ?? null };
  const units = [];
  const label = item.grams && item.serving !== '100 g' ? `${item.serving}${/\d\s*g\b/.test(item.serving) ? '' : `, ${fmtValue(item.grams)} g`}` : null;
  if (label) units.push({ label, serving: label, per, weight: item.grams });
  if (item.grams) units.push(gramsUnit(scale(per, 1 / item.grams)));
  else units.push({ label: item.serving || 'serving', serving: item.serving || 'serving', per, weight: null });
  const model = {
    name: [item.name, item.brand].filter(Boolean).join(', '), units, unit: 0, amount: units[0].grams ? item.grams : 1,
    src: { type: 'off', ref: item.code }, notes: [SOURCE.off()],
  };
  if (item.kcal * 100 / (item.grams || 100) > 900) model.notes.unshift('Check this: more than 900 calories per 100 g is not possible.');
  return model;
}

// The entry to log, or null while the amount isn't a usable number.
export function toEntry(model) {
  const n = model.amount;
  if (n === null || !Number.isFinite(n) || n <= 0 || n > 10000) return null;
  const u = model.units[model.unit];
  const base = { name: model.name, src: { ...model.src } };
  if (u.grams) return { ...base, serving: `${fmtValue(n)} g`, qty: 1, ...scale(u.per100, n) };
  return { ...base, serving: u.serving, qty: n, ...u.per };
}
export const kcalOf = model => { const e = toEntry(model); return e ? lineKcal(e) : null; };

export function macroLine(entry) {
  if (!entry) return '';
  const part = (name, v) => `${name} ${v === null ? 'unknown' : fmtG(v * entry.qty) + ' g'}`;
  const text = `${part('protein', entry.p)}, ${part('carbs', entry.c)}, ${part('fat', entry.f)}`;
  return text[0].toUpperCase() + text.slice(1);
}

export const amountText = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000));

// minus, the amount, plus, and the unit.
export function stepper(model, onchange) {
  const input = h('input', { class: 'amount', type: 'text', inputmode: 'decimal', enterkeyhint: 'done', 'aria-label': 'Amount', value: amountText(model.amount), autocomplete: 'off' });
  const step = dir => {
    const grams = !!model.units[model.unit].grams;
    const size = grams ? 10 : 0.5;
    const now = Number.isFinite(model.amount) && model.amount > 0 ? model.amount : 0;
    const next = dir > 0 ? Math.min(10000, now + size) : now - size > 0 ? now - size : now || size;
    model.amount = Math.round(next * 1000) / 1000;
    input.value = amountText(model.amount);
    onchange();
  };
  input.addEventListener('input', () => { model.amount = parseAmount(input.value); onchange(); });
  input.addEventListener('focus', () => setTimeout(() => input.select(), 0));
  const select = h('select', { 'aria-label': 'Unit' }, model.units.map((u, i) => h('option', { value: String(i) }, u.label)));
  select.value = String(model.unit);
  select.addEventListener('change', () => {
    const old = model.units[model.unit];
    model.unit = Number(select.value);
    const next = model.units[model.unit];
    // Going to grams keeps the same food on the plate; going back starts at one.
    if (next.grams && old.weight && Number.isFinite(model.amount)) model.amount = Math.round(model.amount * old.weight * 10) / 10;
    else model.amount = next.grams ? 100 : 1;
    input.value = amountText(model.amount);
    onchange();
  });
  const button = (dir, label) => h('button', { class: 'step', type: 'button', 'aria-label': label, onclick: () => step(dir) }, sign(dir > 0 ? '+' : '-'));
  return h('div', { class: 'stepper' }, button(-1, 'Less'), input, button(1, 'More'),
    h('span', { class: 'selectbox unit' }, select, icon('down')));
}

// The big calories figure that follows the amount.
export function bigFigure(ctx, unit = 'calories') {
  const num = h('div', { class: 'num', 'aria-hidden': 'true' });
  const said = h('p', { class: 'sr', 'aria-live': 'polite' });
  const label = h('p', { class: 'left' }, unit);
  const el = h('div', { class: 'figure' }, num, label, said);
  let value;
  const draw = () => { if (value !== undefined && num.isConnected) setNumber(num, value, 0, { height: Math.min(118, Math.max(52, innerHeight * 0.14)) }); };
  return {
    el,
    set(v) {
      value = v === null ? '' : v;
      num.hidden = v === null;
      said.textContent = v === null ? '' : `${fmt(v)} ${unit}`;
      label.textContent = v === null ? 'Enter an amount.' : unit;
      draw();
      loadFace().then(draw);
    },
  };
}

// Name, calories, amount, macros, source, and the key that adds it.
export function amountPage({ model, meal, onAdd, extra, keyText, sign: mark = '+' }) {
  return ctx => {
    ctx.plain(model.name);
    const figure = bigFigure(ctx);
    const macros = h('p', { class: 'note' });
    const mealName = () => MEALS.find(m => m[0] === meal())[1];
    const words = keyText || (kcal => (kcal === null ? `Add to ${mealName()}` : `Add ${fmt(kcal)} to ${mealName()}`));
    const key = bigKey(mark, '', () => { const e = toEntry(model); if (e) onAdd(e); });
    const update = () => {
      const e = toEntry(model);
      const kcal = e ? lineKcal(e) : null;
      figure.set(kcal);
      macros.textContent = macroLine(e);
      key.set(words(kcal), !e);
    };
    ctx.body.append(h('h2', { class: 'food-name' }, model.name), figure.el, stepper(model, update), macros,
      ...model.notes.map(n => h('p', { class: 'note' }, n)), extra || '');
    ctx.foot.append(key);
    update();
  };
}

// Matched words in ink, the rest quieter. A comma goes with the word before it.
export function marked(name, query) {
  const wanted = tokens(query).map(stem);
  if (!wanted.length) return name;
  const parts = name.match(/[A-Za-z0-9'\u2019]+[^A-Za-z0-9'\u2019]*|[^A-Za-z0-9'\u2019]+/g) || [name];
  const hit = w => { const s = stem(w.toLowerCase().replace(/[^a-z0-9]/g, '')); return !!s && wanted.some(q => s.startsWith(q)); };
  const found = parts.map(part => hit(part));
  if (!found.some(Boolean)) return name;
  return h('span', null, parts.map((part, i) => h('span', { class: found[i] ? 'hit-word' : 'rest' }, part)));
}
