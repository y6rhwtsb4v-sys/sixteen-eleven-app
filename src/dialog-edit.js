// Changing or deleting a logged food or a burned figure, and typing a burned figure in.
import { $, h, clear, fmt, fmtValue, typedNumber, numberField, field, openDialog, toast } from './ui.js';
import { kjToKcal, mergeBurn } from './calc.js';
import { MEALS, newId } from './store.js';
import { shortDate } from './dates.js';

const BURN_KINDS = [['active', 'Active, whole day'], ['total', 'Total, whole day'], ['resting', 'Resting, whole day'], ['workout', 'One workout']];

export function createEditors(app) {
  const dialog = $('#dlg-edit'), title = $('#edit-title'), body = $('#edit-body');
  $('#edit-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) clear(body); });

  function show(heading, fields, save, remove, fineText) {
    title.textContent = heading;
    const error = h('p', { class: 'err', role: 'alert' });
    const form = h('form', { novalidate: true }, fields, error,
      h('div', { class: 'actions end' },
        remove ? h('button', { class: 'btn danger push', type: 'button', onclick: () => { remove(); dialog.close(); toast('Deleted'); } }, 'Delete') : null,
        h('button', { class: 'btn quiet', type: 'button', onclick: () => dialog.close() }, 'Cancel'),
        h('button', { class: 'btn primary', type: 'submit' }, 'Save')));
    form.addEventListener('submit', ev => {
      ev.preventDefault();
      const problem = save();
      if (problem) error.textContent = problem;
      else { dialog.close(); toast(fineText || 'Saved'); }
    });
    clear(body, form);
    openDialog(dialog);
  }
  const read = input => typedNumber(input.value);
  const bad = n => n !== null && (Number.isNaN(n) || n > 100000);

  return {
    food(key, id) {
      const old = app.day(key).foods.find(f => f.id === id);
      if (!old) return;
      const name = field('Food', { type: 'text', maxlength: 200, value: old.name });
      const kcal = numberField('Calories per serving', { value: fmtValue(old.kcal) });
      const qty = numberField('Servings', { value: fmtValue(old.qty) });
      const serving = field('Serving size', { type: 'text', maxlength: 100, value: old.serving });
      const p = numberField('Protein g', { value: fmtValue(old.p), placeholder: 'Unknown' });
      const c = numberField('Carbs g', { value: fmtValue(old.c), placeholder: 'Unknown' });
      const f = numberField('Fat g', { value: fmtValue(old.f), placeholder: 'Unknown' });
      const meal = field('Meal', { options: MEALS, value: old.meal });
      show('Edit food', [name.el, h('div', { class: 'cols' }, kcal.el, qty.el), h('div', { class: 'cols three' }, p.el, c.el, f.el), h('div', { class: 'cols' }, serving.el, meal.el)], () => {
        const k = read(kcal.input), n = read(qty.input), macros = [p, c, f].map(x => read(x.input));
        if (k === null || bad(k) || n === null || bad(n) || n === 0 || macros.some(bad)) return 'Use digits only, with calories and servings filled in.';
        app.update(key, day => {
          const item = day.foods.find(x => x.id === id);
          // Fields left as they were keep their exact stored value, not the rounded one on screen.
          const keep = (input, was, now) => (input.value === fmtValue(was) ? was : now);
          Object.assign(item, {
            name: name.input.value.trim() || item.name, serving: serving.input.value.trim(), meal: meal.input.value,
            kcal: keep(kcal.input, old.kcal, k), qty: keep(qty.input, old.qty, n),
            p: keep(p.input, old.p, macros[0]), c: keep(c.input, old.c, macros[1]), f: keep(f.input, old.f, macros[2]),
          });
        });
      }, () => app.update(key, day => { day.foods = day.foods.filter(x => x.id !== id); }));
    },

    newBurn(key) {
      const kind = field('What is it?', { options: [['', 'Choose'], ...BURN_KINDS] });
      const value = numberField('Calories');
      const unit = field('Unit', { options: [['kcal', 'cal'], ['kJ', 'kJ']] });
      const name = field('Workout name (optional)', { type: 'text', maxlength: 80 });
      const conversion = h('p', { class: 'hint num' });
      name.el.hidden = true;
      kind.input.addEventListener('change', () => { name.el.hidden = kind.input.value !== 'workout'; });
      const kcal = () => { const n = read(value.input); return n === null || bad(n) ? null : unit.input.value === 'kJ' ? kjToKcal(n) : Math.round(n); };
      const convert = () => { conversion.textContent = unit.input.value === 'kJ' && kcal() !== null ? `${value.input.value} kJ ÷ 4.184 = ${fmt(kcal())} cal` : ''; };
      value.input.addEventListener('input', convert);
      unit.input.addEventListener('change', convert);
      show(`Calories burned, ${shortDate(key)}`, [kind.el, h('div', { class: 'cols' }, value.el, unit.el), conversion, name.el], () => {
        if (!kind.input.value) return 'Choose what the number is.';
        if (kcal() === null) return 'Enter the calories, digits only.';
        const val = { v: kcal(), src: 'typed', edited: false, t: Date.now() };
        app.update(key, day => {
          if (kind.input.value === 'workout') day.workouts.push({ id: newId(), name: name.input.value.trim() || 'Workout', kind: 'plain', extra: false, ...val });
          else day.burn = mergeBurn(day.burn, { [kind.input.value]: val });
        });
      });
    },

    burn(key, kind) {
      const old = app.day(key).burn?.[kind];
      if (!old) return;
      const value = numberField('Calories', { value: fmtValue(old.v) });
      show(`${kind.replace(/^./, c => c.toUpperCase())}, whole day, ${shortDate(key)}`, [value.el], () => {
        const n = read(value.input);
        if (n === null || bad(n)) return 'Enter the calories, digits only.';
        if (Math.round(n) !== old.v) app.update(key, day => { day.burn[kind] = { ...old, v: Math.round(n), edited: true, t: Date.now() }; });
      }, () => app.update(key, day => { day.burn[kind] = null; if (!day.burn.active && !day.burn.total && !day.burn.resting) day.burn = null; }));
    },

    workout(key, id) {
      const old = app.day(key).workouts.find(w => w.id === id);
      if (!old) return;
      const name = field('Workout name', { type: 'text', maxlength: 80, value: old.name });
      const value = numberField('Calories', { value: fmtValue(old.v) });
      show('Edit workout', [name.el, value.el], () => {
        const n = read(value.input);
        if (n === null || bad(n)) return 'Enter the calories, digits only.';
        app.update(key, day => {
          const w = day.workouts.find(x => x.id === id);
          w.name = name.input.value.trim() || w.name;
          if (Math.round(n) !== w.v) Object.assign(w, { v: Math.round(n), edited: true, t: Date.now() });
        });
      }, () => app.update(key, day => { day.workouts = day.workouts.filter(x => x.id !== id); }));
    },
  };
}
