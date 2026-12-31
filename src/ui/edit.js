// Changing what is already in the log: a food, a burned figure, a workout, or a whole meal.
import { h, fmt, fmtValue, typedNumber, plural } from './dom.js';
import { row, field, numberField, textButton, tabs, bigKey, choices } from './parts.js';
import { openSheet } from './sheet.js';
import { loggedModel, toEntry, stepper, bigFigure, macroLine } from './amount.js';
import * as calc from '../calc.js';
import { MEALS, newId } from '../store.js';
import { shortDate, todayKey, isKey } from '../dates.js';
import { toast } from './toast.js';

export const badNumber = (n, max = 100000) => n !== null && (Number.isNaN(n) || n > max);
export const mealName = id => MEALS.find(m => m[0] === id)[1];
export const dayName = key => (key === todayKey() ? 'Today' : shortDate(key));

export function createEditors(app) {
  function editFood(key, id) {
    const old = app.day(key).foods.find(f => f.id === id);
    if (!old) return;
    const model = loggedModel(old);
    const start = { amount: model.amount };
    let meal = old.meal;
    const sheet = openSheet(ctx => {
      ctx.title('Edit');
      const figure = bigFigure(ctx);
      const macros = h('p', { class: 'note' });
      const name = field('Food', { type: 'text', maxlength: 200, value: old.name, enterkeyhint: 'done' });
      const serving = field('Serving', { type: 'text', maxlength: 100, value: old.serving, enterkeyhint: 'done' });
      const grams = !!model.units[0].grams;
      const kcal = numberField('Calories for one serving', { value: fmtValue(old.kcal) });
      const p = numberField('Protein, g', { value: fmtValue(old.p), placeholder: 'Unknown' });
      const c = numberField('Carbs, g', { value: fmtValue(old.c), placeholder: 'Unknown' });
      const f = numberField('Fat, g', { value: fmtValue(old.f), placeholder: 'Unknown' });
      const figures = h('div', { hidden: true }, serving.el, kcal.el, h('div', { class: 'pair' }, p.el, c.el, f.el));
      const more = textButton('Change the figures', () => { figures.hidden = !figures.hidden; more.textContent = figures.hidden ? 'Change the figures' : 'Hide the figures'; }, { class: 'txt block-link' });
      const saveKey = bigKey(null, 'Save', save);
      let touched = false;
      // The entry as it would be saved. Fields left alone keep their exact stored value.
      function entry() {
        if (!touched) {
          if (model.amount === start.amount) return { ...old, meal };
          const e = toEntry(model);
          return e ? { ...old, ...e, src: old.src, meal } : null;
        }
        const keep = (input, was) => (input.value === fmtValue(was) ? was : typedNumber(input.value));
        const k = keep(kcal.input, old.kcal), m = [keep(p.input, old.p), keep(c.input, old.c), keep(f.input, old.f)];
        const q = model.amount === start.amount ? old.qty : grams ? model.amount / start.amount : model.amount;
        if (k === null || badNumber(k) || m.some(x => badNumber(x)) || !(q > 0 && q <= 10000)) return null;
        return { ...old, meal, serving: serving.input.value.trim(), kcal: k, p: m[0], c: m[1], f: m[2], qty: q };
      }
      function update() {
        const e = entry();
        figure.set(e ? calc.lineKcal(e) : null);
        macros.textContent = macroLine(e);
        saveKey.set('Save', !e);
      }
      function save() {
        const e = entry();
        if (!e) return;
        e.name = name.input.value.trim() || old.name;
        app.update(key, day => { const at = day.foods.findIndex(x => x.id === id); if (at >= 0) day.foods[at] = e; });
        sheet.close();
      }
      figures.addEventListener('input', () => { touched = true; update(); });
      ctx.body.append(name.el, figure.el, stepper(model, update), macros,
        tabs('Meal', MEALS, meal, v => { meal = v; }), more, figures,
        textButton('Delete', () => { sheet.close(); app.remove(key, 'foods', id, old.name); }, { class: 'txt block-link', 'aria-label': `Delete ${old.name}` }));
      ctx.foot.append(saveKey);
      update();
    }, { name: 'edit' });
  }

  function editNumber(heading, fields, read, remove) {
    const sheet = openSheet(ctx => {
      ctx.title(heading);
      const error = h('p', { class: 'err', role: 'alert' });
      const save = () => { const problem = read(); if (problem) error.textContent = problem; else sheet.close(); };
      const form = h('form', { novalidate: true }, fields, error);
      form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
      ctx.body.append(form, textButton('Delete', () => { sheet.close(); remove(); }, { class: 'txt block-link' }));
      ctx.foot.append(bigKey(null, 'Save', save));
    }, { name: 'edit' });
  }

  return {
    editFood,
    editBurn(key, kind) {
      const old = app.day(key).burn?.[kind];
      if (!old) return;
      const value = numberField('Calories', { value: fmtValue(old.v) });
      const names = { active: 'Active, whole day', total: 'Total, whole day', resting: 'Resting, whole day' };
      editNumber(names[kind], [value.el], () => {
        const n = typedNumber(value.input.value);
        if (n === null || badNumber(n)) return 'Type the calories, digits only.';
        if (Math.round(n) !== old.v) app.update(key, day => { day.burn[kind] = { ...old, v: Math.round(n), edited: true, t: Date.now() }; });
        return null;
      }, () => {
        const before = app.day(key).burn;
        app.update(key, day => {
          day.burn = { ...day.burn, [kind]: null };
          if (!day.burn.active && !day.burn.total && !day.burn.resting) day.burn = null;
          if (old.src === 'health') day.skip = [...(day.skip || []), kind];
        });
        toast('Deleted', { undo: () => app.update(key, day => { day.burn = before; if (day.skip) day.skip = day.skip.filter(x => x !== kind); }) });
      });
    },
    editWorkout(key, id) {
      const old = app.day(key).workouts.find(w => w.id === id);
      if (!old) return;
      const name = field('Workout', { type: 'text', maxlength: 80, value: old.name, enterkeyhint: 'done' });
      const value = numberField('Calories', { value: fmtValue(old.v) });
      let extra = old.extra;
      const inside = calc.dayActive(app.day(key).burn) !== null;
      editNumber('Workout', [name.el, value.el, inside ? [h('p', { class: 'note' }, "A whole-day number usually includes workouts. Count this one as well only if it isn't in it."),
        choices('Counting', [[false, 'Already included'], [true, 'Count it as well']], extra, v => { extra = v; })] : null], () => {
        const n = typedNumber(value.input.value);
        if (n === null || badNumber(n)) return 'Type the calories, digits only.';
        app.update(key, day => {
          const w = day.workouts.find(x => x.id === id);
          w.name = name.input.value.trim() || w.name;
          w.extra = extra;
          if (Math.round(n) !== w.v) Object.assign(w, { v: Math.round(n), edited: true, t: Date.now() });
        });
        return null;
      }, () => app.remove(key, 'workouts', id, old.name));
    },

    mealActions(key, meal) {
      const foods = () => app.day(key).foods.filter(f => f.meal === meal);
      const usual = `Usual ${mealName(meal).toLowerCase()}`;
      const sheet = openSheet(ctx => {
        ctx.title(`${mealName(meal)}, ${dayName(key)}`, { done: 'Done' });
        ctx.body.append(
          row({ title: 'Save as a meal', sub: 'Then add it all with one tap', onclick: () => sheet.push(savePage), chevron: true, cls: 'action' }),
          row({ title: 'Copy to another day', onclick: () => sheet.push(copyPage), chevron: true, cls: 'action' }),
          ...foods().map(f => row({ title: f.name, value: fmt(calc.lineKcal(f)) })));
      }, { name: 'meal-actions' });
      function savePage(ctx) {
        ctx.title('Save as a meal');
        const name = field('Name', { type: 'text', maxlength: 80, value: usual, enterkeyhint: 'done' });
        const save = () => {
          const saved = { id: newId(), name: name.input.value.trim() || usual, foods: calc.copyFoods(foods(), meal, newId).map(({ id, meal: m, t, ...rest }) => rest) };
          app.state.meals.push(saved);
          app.commit();
          sheet.close();
          toast(`Saved ${saved.name}`, { undo: () => { app.state.meals = app.state.meals.filter(m => m !== saved); app.commit(); } });
        };
        ctx.body.append(name.el, h('p', { class: 'note' }, `${plural(foods().length, 'food')}, ${fmt(calc.eatenOf(foods()))} calories. Saved meals are listed when you add food.`));
        ctx.foot.append(bigKey(null, 'Save meal', save));
      }
      function copyPage(ctx) {
        ctx.title('Copy to another day');
        let target = meal;
        const date = field('Day', { type: 'date', value: key === todayKey() ? '' : todayKey(), max: todayKey() });
        const valid = () => isKey(date.input.value) && date.input.value <= todayKey();
        const k = bigKey('+', '', () => {
          if (!valid()) return;
          const to = date.input.value;
          const list = calc.copyFoods(foods(), target, newId).map(({ id, meal: m, t, ...rest }) => rest);
          sheet.close();
          app.addFoods(target, list, { key: to, message: `Copied to ${mealName(target)}, ${dayName(to)}` });
          app.go(to);
        });
        const update = () => k.set(valid() ? `Copy to ${dayName(date.input.value)}` : 'Choose a day', !valid());
        date.input.addEventListener('input', update);
        date.input.addEventListener('change', update);
        ctx.body.append(date.el, tabs('Meal', MEALS, target, v => { target = v; }));
        ctx.foot.append(k);
        update();
      }
    },
  };
}
