// Add food: one field for a food or a number, the meal, and what can be logged at once.
import { h, clear, fmt, icon, plural, typedNumber } from './dom.js';
import { row, plusButton, tabs, textButton, servingText } from './parts.js';
import { openSheet } from './sheet.js';
import { amountPage, usdaModel, loggedModel, brandModel, marked } from './amount.js';
import { foodIndex, indexNow } from './foodlist.js';
import { parseEntry, normalPortion, searchBrands, PHOTO_READY, OFF_CREDIT } from './logic.js';
import * as foods from '../foods.js';
import { mealForNow, recentFoods, lineKcal, eatenOf } from '../calc.js';
import { MEALS } from '../store.js';
import { todayKey, shortDate } from '../dates.js';
import { native, canClassify } from '../native.js';

const portionSub = p => (/\d\s*g\b/.test(p.label) ? p.label : `${p.label}, ${p.grams} g`);

export function createAdd(app, screens) {
  return function open({ meal = mealForNow() } = {}) {
    const state = { meal, query: '', brand: null, run: 0 };
    let sheet = null;
    const mealOf = () => state.meal;
    const add = entry => { app.addFoods(state.meal, [entry]); sheet.close(); };
    // Added from the list: the sheet stays for the next one.
    const addHere = (list, message) => app.addFoods(state.meal, list, { message });
    const portion = model => sheet.push(amountPage({ model, meal: mealOf, onAdd: add }));

    function quick(kcal, name) {
      return { name: name || 'Quick add', serving: '', qty: 1, kcal, p: null, c: null, f: null, src: { type: 'typed', ref: '' } };
    }

    function page(ctx) {
      const input = h('input', {
        class: 'search', type: 'text', value: state.query, placeholder: 'Food, or a number', 'aria-label': 'Food, or a number',
        autocomplete: 'off', autocapitalize: 'none', enterkeyhint: 'done', maxlength: 160, spellcheck: 'false',
      });
      const erase = h('button', { class: 'ib clear', type: 'button', 'aria-label': 'Clear the field', hidden: !state.query }, icon('close'));
      const results = h('div', { class: 'results' });
      ctx.head.className = 'sheet-head searching';
      ctx.head.parentElement.parentElement.setAttribute('aria-label', 'Add food');
      clear(ctx.head,
        h('div', { class: 'search-row' }, h('div', { class: 'searchbox' }, input, erase), textButton('Cancel', () => ctx.sheet.close())),
        tabs('Meal', MEALS, state.meal, v => { state.meal = v; draw(); }),
        app.sel === todayKey() ? null : h('p', { class: 'note' }, `Adding to ${shortDate(app.sel)}.`));
      ctx.body.append(results);

      let first = () => {};
      const openMeal = text => screens.meal(ctx.sheet, mealOf, text, v => { state.meal = v; });

      function empty() {
        const out = [];
        out.push(row({ lead: 'scan', title: 'Scan a label or barcode', onclick: () => screens.scan(ctx.sheet, mealOf), cls: 'action' }));
        if (canClassify() && PHOTO_READY()) out.push(row({ lead: 'camera', title: 'Photo of a meal', onclick: () => screens.photo(ctx.sheet, mealOf), cls: 'action' }));
        for (const m of app.state.meals) {
          const kcal = eatenOf(m.foods);
          out.push(row({
            title: m.name, sub: `Saved meal, ${plural(m.foods.length, 'food')}`, value: fmt(kcal),
            onclick: () => ctx.sheet.push(savedMeal(m.id)),
            after: plusButton(`Add ${m.name}, ${fmt(kcal)} calories`, () => addHere(m.foods, `Added ${m.name}`)),
          }));
        }
        const recent = recentFoods(app.state.days);
        for (const f of recent) {
          const kcal = fmt(lineKcal(f));
          out.push(row({
            title: f.name, sub: servingText(f), value: kcal,
            onclick: () => portion(loggedModel(f)),
            after: plusButton(`Add ${f.name}, ${kcal} calories`, () => addHere([f])),
          }));
        }
        if (!recent.length) out.push(h('p', { class: 'note hint' }, 'A number on its own is enough: 320, or 320 burrito. Foods you log show up here.'));
        return out;
      }

      function foodRows(query, limit) {
        const index = indexNow();
        if (!index) {
          foodIndex().then(() => { if (input.isConnected) draw(); })
            .catch(() => { clear(results, h('p', { class: 'note' }, "The food list couldn't be loaded. A number still works: 320 burrito.")); });
          return [h('p', { class: 'note' }, 'Loading the food list.')];
        }
        const found = foods.search(index, query, limit);
        if (!found.length) return [h('p', { class: 'note' }, 'Nothing in the USDA list matches that. Try fewer words, search brands, or give it a number.'), ownNumber(query)];
        first = () => portion(usdaModel(found[0]));
        return found.map(f => {
          const p = normalPortion(f);
          return row({ title: marked(f.name, query), sub: portionSub(p), value: fmt(f.kcal * p.grams / 100), onclick: () => portion(usdaModel(f)) });
        });
      }

      function ownNumber(name) {
        const value = h('input', { class: 'kcal-in', type: 'text', inputmode: 'numeric', enterkeyhint: 'done', placeholder: 'Calories', 'aria-label': `Calories for ${name}`, autocomplete: 'off' });
        const go = () => { const n = Math.round(typedNumber(value.value) ?? 0); if (n > 0 && n <= 20000) add(quick(n, name)); else value.focus(); };
        value.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
        return row({ title: `Add \u201c${name}\u201d`, after: [value, plusButton(`Add ${name} with these calories`, go, { done: false })] });
      }

      function brandRows(query) {
        const b = state.brand;
        if (!b) return [row({ title: 'Search brands online', sub: 'Sends these words to Open Food Facts', onclick: () => brands(query), cls: 'action' })];
        if (b.loading) return [h('p', { class: 'note', role: 'status' }, 'Searching Open Food Facts.')];
        return [
          h('h3', { class: 'from' }, 'From Open Food Facts'),
          ...b.items.map(item => row({
            title: [item.name, item.brand].filter(Boolean).join(', '), sub: item.check ? `${item.serving}. Check this one` : item.serving,
            value: fmt(item.kcal), onclick: () => portion(brandModel(item)),
          })),
          b.ok ? h('p', { class: 'note' }, OFF_CREDIT) : h('p', { class: 'note', role: 'alert' }, b.message),
          b.ok || b.reason === 'nothing' ? null : textButton('Try again', () => brands(query)),
        ];
      }

      async function brands(query) {
        const mine = ++state.run;
        state.brand = { loading: true };
        draw();
        input.blur();
        const r = await searchBrands(query, { getJson: native.getJson });
        if (mine !== state.run) return;
        state.brand = { ...r, loading: false };
        if (input.isConnected) draw();
      }

      function draw() {
        const text = state.query.trim();
        erase.hidden = !state.query;
        first = () => {};
        const e = parseEntry(text);
        if (e.kind === 'empty') return clear(results, empty());
        if (e.kind === 'number' || e.kind === 'named-number') {
          const kcal = Math.round(e.kcal);
          const ok = kcal > 0 && kcal <= 20000;
          const name = e.kind === 'named-number' ? e.name : null;
          first = () => { if (ok) add(quick(kcal, name)); };
          return clear(results, ok ? row({
            title: name ? `Add \u201c${name}\u201d as ${fmt(kcal)} calories` : `Add ${fmt(kcal)} calories`,
            onclick: () => add(quick(kcal, name)), cls: 'action',
          }) : h('p', { class: 'note' }, 'That is more than one entry can hold.'),
          name ? foodRows(name, 8) : null);
        }
        if (e.kind === 'meal') {
          const n = e.parts.length;
          first = () => openMeal(text);
          const rows = foodRows(text, 8);
          first = () => openMeal(text);
          return clear(results, row({ title: `Look up ${n} foods`, sub: e.parts.map(p => p.raw).join(', '), onclick: () => openMeal(text), chevron: true, cls: 'action' }),
            rows.length > 1 ? rows : null, brandRows(text));
        }
        clear(results, foodRows(e.query || text, 30), brandRows(e.query || text));
      }

      input.addEventListener('input', () => { state.query = input.value; state.brand = null; state.run++; ctx.sheet.body.scrollTop = 0; draw(); });
      input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); first(); } });
      erase.addEventListener('click', () => { state.query = ''; input.value = ''; state.brand = null; state.run++; draw(); input.focus(); });
      draw();
      if (!state.shown) { state.shown = true; queueMicrotask(() => input.focus({ preventScroll: true })); }
    }

    function savedMeal(id) {
      return ctx => {
        const m = app.state.meals.find(x => x.id === id);
        if (!m) return ctx.sheet.pop();
        ctx.title('Saved meal');
        const name = h('input', { class: 'textin', type: 'text', value: m.name, maxlength: 80, 'aria-label': 'Name of this meal', enterkeyhint: 'done' });
        name.addEventListener('change', () => { m.name = name.value.trim() || m.name; name.value = m.name; app.commit(); });
        ctx.body.append(name,
          ...m.foods.map(f => row({ title: f.name, sub: servingText(f), value: fmt(lineKcal(f)) })),
          textButton('Delete this saved meal', () => {
            const at = app.state.meals.indexOf(m);
            app.state.meals.splice(at, 1);
            app.commit();
            ctx.sheet.pop();
            screens.toast(`Deleted ${m.name}`, { undo: () => { app.state.meals.splice(at, 0, m); app.commit(); if (!ctx.sheet.closed) ctx.sheet.refresh(); } });
          }, { class: 'txt block-link' }));
        const key = screens.bigKey('+', `Add ${fmt(eatenOf(m.foods))} to ${MEALS.find(x => x[0] === state.meal)[1]}`, () => {
          app.addFoods(state.meal, m.foods, { message: `Added ${m.name}` });
          ctx.sheet.close();
        });
        ctx.foot.append(key);
      };
    }

    sheet = openSheet(page, { name: 'add' });
    foodIndex().catch(() => {});
    return sheet;
  };
}
