// A whole meal from one sentence: a row for each food, each open to correction.
import { h, clear, fmt, icon, plural, typedNumber } from './dom.js';
import { row, tabs, bigKey } from './parts.js';
import { amountPage, usdaModel, unitFor, toEntry, kcalOf, amountText, marked } from './amount.js';
import { foodIndex } from './foodlist.js';
import { parseMeal, matchMeal } from './logic.js';
import { MEALS } from '../store.js';

function modelFor(match) {
  const model = usdaModel(match.food);
  const weighed = match.part.grams ?? (match.portion?.grams === 1 || ['g', 'oz', 'lb', 'kg'].includes(match.portion?.label) ? match.grams : null);
  if (weighed) { model.unit = model.units.findIndex(u => u.grams); model.amount = weighed; return model; }
  if (match.portion) {
    model.unit = unitFor(model, match.food, match.portion);
    model.amount = model.units[model.unit].grams ? match.grams : match.qty;
  }
  return model;
}

export function createMeal(app) {
  return function open(sheet, mealOf, text, setMeal) {
    let rows = null;
    function page(ctx) {
      ctx.title('Whole meal');
      if (!rows) {
        ctx.body.append(h('p', { class: 'note', role: 'status' }, 'Looking up the foods.'));
        foodIndex().then(index => {
          rows = matchMeal(parseMeal(text), index).map(m => ({ match: m, name: m.part.query || m.part.raw, model: m.food ? modelFor(m) : null, typed: m.part.kcal ?? null }));
          if (!sheet.closed) sheet.refresh();
        }).catch(() => { clear(ctx.body, h('p', { class: 'note', role: 'alert' }, "The food list couldn't be loaded. Type the calories as one number instead.")); });
        return;
      }
      const k = bigKey('+', '', add);
      const entries = () => rows.map(r => {
        if (r.model) return toEntry(r.model);
        const n = typeof r.typed === 'number' ? r.typed : null;
        return n !== null && n > 0 && n <= 20000 ? { name: r.name, serving: '', qty: 1, kcal: Math.round(n), p: null, c: null, f: null, src: { type: 'typed', ref: '' } } : null;
      }).filter(Boolean);
      function add() {
        const list = entries();
        if (!list.length) return;
        app.addFoods(mealOf(), list);
        sheet.close();
      }
      function update() {
        const list = entries();
        const total = list.reduce((s, e) => s + Math.round(e.kcal * e.qty), 0);
        k.set(list.length ? `Add ${plural(list.length, 'food')}, ${fmt(total)}` : 'Nothing to add yet', !list.length);
      }
      const removeButton = (r, name) => h('button', {
        class: 'ib', type: 'button', 'aria-label': `Remove ${name}`,
        onclick: () => { rows.splice(rows.indexOf(r), 1); if (rows.length) sheet.refresh(); else sheet.pop(); },
      }, icon('close'));
      ctx.body.append(tabs('Meal', MEALS, mealOf(), v => setMeal(v)), ...rows.map(r => {
        if (r.model) {
          const unit = r.model.units[r.model.unit];
          const amount = unit.grams ? `${amountText(r.model.amount)} g` : r.model.amount === 1 ? unit.label : `${amountText(r.model.amount)} \u00d7 ${unit.label}`;
          return row({
            title: marked(r.model.name, r.match.part.query), sub: `\u201c${r.match.part.raw}\u201d: ${amount}${r.match.needsAmount ? '. Check the amount' : ''}`, value: fmt(kcalOf(r.model) ?? 0),
            onclick: () => sheet.push(change(r)), after: removeButton(r, r.model.name),
          });
        }
        const input = h('input', { class: 'kcal-in', type: 'text', inputmode: 'numeric', placeholder: 'Calories', 'aria-label': `Calories for ${r.name}`, value: r.typed ?? '', autocomplete: 'off' });
        input.addEventListener('input', () => { const n = typedNumber(input.value); r.typed = Number.isNaN(n) ? null : n; update(); });
        const can = r.match.others.length;
        return row({
          title: r.name, sub: r.typed !== null && r.match.part.kcal != null ? 'Your number' : can ? 'Not found. Type a number, or tap to choose' : 'Not found. Type a number to include it',
          onclick: can ? () => sheet.push(choose(r)) : undefined, after: [input, removeButton(r, r.name)],
        });
      }), h('p', { class: 'note' }, 'A usual portion is used where you gave no amount. Tap a food to change it.'));
      ctx.foot.append(k);
      update();
    }
    function choose(r) {
      return ctx => {
        ctx.title('Which one?');
        ctx.body.append(...r.match.others.map(f => row({ title: marked(f.name, r.match.part.query), onclick: () => { r.model = usdaModel(f); sheet.pop(); } })));
      };
    }
    function change(r) {
      return ctx => {
        const others = [r.match.food, ...r.match.others].filter(f => f && f.id !== r.model.src.ref).slice(0, 6);
        const list = others.length ? h('div', null, h('h3', { class: 'from' }, 'Something else?'),
          others.map(f => row({
            title: marked(f.name, r.match.part.query),
            onclick: () => { const m = usdaModel(f); if (!r.model.units[r.model.unit].grams) m.amount = r.model.amount; r.model = m; sheet.refresh(); },
          }))) : null;
        // Here the key puts the food back in the list; it does not log it yet.
        amountPage({ model: r.model, extra: list, keyText: kcal => (kcal === null ? 'Enter an amount' : `Use ${fmt(kcal)}`), sign: null, onAdd: () => sheet.pop() })(ctx);
      };
    }
    sheet.push(page);
  };
}
