// "Add food": search the USDA list, scan a label, look up a barcode, or type it in.
import { $, h, clear, fmt, fmtG, fmtValue, typedNumber, numberField, field, picker, openDialog, toast, status } from './ui.js';
import { getAsset } from './assets.js';
import * as foods from './foods.js';
import { createReader, hasSimd, TOO_OLD } from './reader.js';
import { decodeImage, evidenceCrop } from './image.js';
import { readBarcodes, lookupBarcode, checkDigitOk, OFF_MESSAGES, OFF_CREDIT } from './barcode.js';
import { lineKcal } from './calc.js';
import { MEALS, newId } from './store.js';
import { shortDate } from './dates.js';

const TABS = [['search', 'Search'], ['label', 'Scan label'], ['barcode', 'Barcode'], ['typed', 'Type it in']];
const mealForNow = (d = new Date()) => {
  const t = d.getHours() + d.getMinutes() / 60;
  return t < 10.5 ? 'breakfast' : t < 15 ? 'lunch' : t >= 17 && t < 21.5 ? 'dinner' : 'snacks';
};
const perOne = (per100, grams) => (per100 === null ? null : Math.round(per100 * grams) / 100);
const macroText = (p, c, f, qty = 1) => [['protein', p], ['carbs', c], ['fat', f]].map(([n, v]) => `${n} ${v === null ? 'unknown' : fmtG(v * qty) + ' g'}`).join(' · ');

export function createFoodDialog(app) {
  const dialog = $('#dlg-food'), body = $('#food-body'), tabs = $('#food-tabs');
  const meal = $('#food-meal');
  for (const [v, t] of MEALS) meal.append(h('option', { value: v }, t));
  let tab = 'search', reader = null, abort = null, index = null, run = 0, takeImage = null;

  function stop() {
    run++;
    abort?.abort();
    reader?.close();
    reader = null;
    abort = null;
  }
  dialog.addEventListener('close', () => { if (!dialog.open) { stop(); clear(body); } });
  $('#food-close').addEventListener('click', () => dialog.close());

  function add(food) {
    const entry = { id: newId(), meal: meal.value, t: Date.now(), ...food };
    app.update(app.sel, day => day.foods.push(entry));
    dialog.close();
    toast(`Added ${entry.name} to ${shortDate(app.sel)}`);
  }

  // Shows "N calories" for the amount, and keeps the Add button in step.
  function addBar(getFood, problemText) {
    const live = h('p', { class: 'live num', 'aria-live': 'polite' });
    const button = h('button', { class: 'btn primary', type: 'submit' }, 'Add');
    const update = () => {
      const f = getFood();
      button.disabled = !f;
      clear(live, f ? [`${fmt(lineKcal(f))} calories`, h('small', null, macroText(f.p, f.c, f.f, f.qty))] : h('small', null, problemText));
    };
    return { el: [live, h('div', { class: 'actions end' }, button)], update };
  }
  function form(getFood, ...children) {
    const f = h('form', { novalidate: true }, children);
    f.addEventListener('submit', ev => { ev.preventDefault(); const food = getFood(); if (food) add(food); });
    return f;
  }
  const positive = input => { const n = typedNumber(input.value); return n !== null && !Number.isNaN(n) && n > 0 && n <= 10000 ? n : null; };
  const optional = input => { const n = typedNumber(input.value); return n === null ? null : Number.isNaN(n) || n > 100000 ? NaN : n; };

  // ---------- search ----------
  async function loadIndex() {
    index ||= foods.buildIndex(JSON.parse(await getAsset('foods.json')));
    return index;
  }
  function recentFoods() {
    const all = Object.values(app.state.days).flatMap(d => d.foods).sort((a, b) => b.t - a.t);
    const seen = new Set(), out = [];
    for (const f of all) {
      const key = `${f.name}|${f.serving}|${f.kcal}`;
      if (!seen.has(key)) { seen.add(key); out.push(f); }
      if (out.length === 12) break;
    }
    return out;
  }
  function searchTab() {
    const q = field('Food', { type: 'search', placeholder: 'For example: banana', maxlength: 80 });
    const results = h('div', { class: 'results', role: 'list' });
    const note = h('p', { class: 'hint', role: 'status' });
    const item = (title, sub, right, onclick) => h('div', { role: 'listitem' }, h('button', { class: 'row', type: 'button', onclick },
      h('span', { class: 'what' }, h('span', { class: 'name' }, title), h('span', { class: 'sub' }, sub)), h('span', { class: 'kcal num' }, right)));
    async function show() {
      const text = q.input.value.trim();
      if (!text) {
        const recent = recentFoods();
        note.textContent = recent.length ? 'Recent foods' : 'Type a food to search the USDA list.';
        clear(results, recent.map(f => item(f.name, f.serving, `${fmt(f.kcal)} cal`, () => recentDetail(f))));
        return;
      }
      if (!index) note.textContent = 'Loading the food list';
      try { await loadIndex(); } catch { note.textContent = "The food list couldn't be loaded. You can still type the food in."; return; }
      if (q.input.value.trim() !== text) return;
      const hits = foods.search(index, text, 30);
      note.textContent = hits.length ? 'From the USDA list. Calories are per 100 g.' : foods.NO_MATCH;
      clear(results, hits.map(f => item(f.name, f.group, `${fmt(f.kcal)} cal`, () => usdaDetail(f))));
    }
    q.input.addEventListener('input', show);
    clear(body, q.el, note, results);
    show();
    q.input.focus();
  }
  const back = () => h('button', { class: 'link', type: 'button', onclick: () => render() }, '← Back to search');

  function usdaDetail(food) {
    const options = food.portions.map((p, i) => [String(i), foods.portionLabel(p)]).concat([['g', 'grams']]);
    const portion = field('Portion', { options, value: food.portions.length ? String(Math.max(0, food.portions.findIndex(p => /\bmedium\b/i.test(p[1])))) : 'g' });
    const amount = numberField('How many', {});
    const amountLabel = amount.el.querySelector('label');
    const get = () => {
      const n = positive(amount.input);
      if (n === null) return null;
      const grams = portion.input.value === 'g';
      const p = grams ? null : food.portions[Number(portion.input.value)];
      const size = grams ? n : p[2];
      return {
        name: food.name, serving: grams ? `${fmtValue(n)} g` : foods.portionLabel(p), qty: grams ? 1 : n,
        kcal: perOne(food.kcal, size), p: perOne(food.p, size), c: perOne(food.c, size), f: perOne(food.f, size), src: { type: 'usda', ref: food.id },
      };
    };
    const bar = addBar(get, 'Enter an amount.');
    const reset = () => {
      const grams = portion.input.value === 'g';
      amountLabel.textContent = grams ? 'Grams' : 'How many of these';
      amount.input.value = grams ? '' : '1';
      bar.update();
    };
    portion.input.addEventListener('change', reset);
    amount.input.addEventListener('input', bar.update);
    clear(body, form(get, back(), h('h3', null, food.name), h('p', { class: 'hint' }, `USDA food number ${food.id}, Standard Reference 28. ${fmt(food.kcal)} calories per 100 g.`),
      foods.isOldBrandFood(food) ? h('p', { class: 'note' }, 'USDA figure from 2015 or earlier. The recipe may have changed.') : null,
      portion.el, amount.el, bar.el));
    reset();
  }

  function recentDetail(old) {
    const amount = numberField('Servings', { value: fmtValue(old.qty) });
    const get = () => {
      const n = positive(amount.input);
      return n === null ? null : { name: old.name, serving: old.serving, qty: n, kcal: old.kcal, p: old.p, c: old.c, f: old.f, src: { ...old.src } };
    };
    const bar = addBar(get, 'Enter how many servings.');
    amount.input.addEventListener('input', bar.update);
    clear(body, form(get, back(), h('h3', null, old.name), h('p', { class: 'hint' }, `${old.serving || '1 serving'} · ${fmt(old.kcal)} calories each, as you logged it before.`), amount.el, bar.el));
    bar.update();
  }

  // ---------- type it in ----------
  function typedTab() {
    const name = field('Food', { type: 'text', maxlength: 200 });
    const kcal = numberField('Calories per serving');
    const qty = numberField('Servings', { value: '1' });
    const serving = field('Serving size (optional)', { type: 'text', maxlength: 100, placeholder: 'For example: 1 cup' });
    const p = numberField('Protein g (optional)'), c = numberField('Carbs g (optional)'), f = numberField('Fat g (optional)');
    const get = () => {
      const k = optional(kcal.input), n = positive(qty.input), macros = [p, c, f].map(x => optional(x.input));
      if (!name.input.value.trim() || k === null || Number.isNaN(k) || n === null || macros.some(Number.isNaN)) return null;
      return { name: name.input.value.trim(), serving: serving.input.value.trim(), qty: n, kcal: k, p: macros[0], c: macros[1], f: macros[2], src: { type: 'typed', ref: '' } };
    };
    const bar = addBar(get, 'Enter a name and calories. Use digits only in the number boxes.');
    const el = form(get, name.el, h('div', { class: 'cols' }, kcal.el, qty.el), h('div', { class: 'cols three' }, p.el, c.el, f.el), serving.el, bar.el);
    el.addEventListener('input', bar.update);
    clear(body, el);
    bar.update();
  }

  // ---------- reading a picture ----------
  async function withImage(file, work, again) {
    stop();
    const mine = ++run;
    const bar = h('progress', { max: 1, 'aria-label': 'Reading progress' });
    const what = h('p', { role: 'status' }, 'Reading the image');
    clear(body, what, bar, h('div', { class: 'actions end' }, h('button', { class: 'btn', type: 'button', onclick: () => { stop(); again(); } }, 'Cancel')));
    try {
      const img = await decodeImage(file);
      await work(img, (f, t) => { bar.value = f; if (what.textContent !== t) what.textContent = t; }, () => mine === run);
    } catch (e) {
      if (mine !== run || e?.name === 'AbortError') return;
      console.error(e);
      stop();
      again(e.userMessage || "Reading that image didn't work. Try another photo, or type it in.");
    }
  }

  // ---------- nutrition label ----------
  function labelTab(error) {
    const read = file => withImage(file, async (img, progress, live) => {
      if (!hasSimd()) throw Object.assign(new Error(TOO_OLD), { userMessage: TOO_OLD });
      reader ||= createReader();
      abort = new AbortController();
      const result = await reader.readLabel(img, { signal: abort.signal, onProgress: progress });
      if (live()) labelResult(img, result);
    }, labelTab);
    takeImage = read;
    clear(body, error ? h('p', { class: 'err', role: 'alert' }, error) : null,
      picker('Take or choose a photo of the label', 'Fill the picture with the nutrition table, flat and well lit.', files => read(files[0])),
      h('p', { class: 'hint' }, 'Read on this device. The image is never uploaded or kept.'));
  }

  function labelResult(img, result) {
    if (!result.columns.length) return labelTab("Couldn't read a nutrition table in that photo. Try again closer and straight on, or type it in.");
    let col = result.columns.find(c => c.per === 'serving') || result.columns[0];
    const name = field('Food name', { type: 'text', maxlength: 200, placeholder: 'What is it?' });
    const holder = h('div', { class: 'labelfields' });
    const inputs = {};
    const amount = numberField('How many servings', {});
    const serving = field('Serving size', { type: 'text', maxlength: 100, value: result.serving?.text || '' });
    const perGrams = () => col.per !== 'serving';
    const get = () => {
      const n = positive(amount.input);
      const k = optional(inputs.kcal), macros = ['protein', 'carbs', 'fat'].map(x => optional(inputs[x]));
      if (!name.input.value.trim() || n === null || k === null || Number.isNaN(k) || macros.some(Number.isNaN)) return null;
      const unit = col.per === '100ml' ? 'ml' : 'g';
      const scale = v => (v === null ? null : perGrams() ? perOne(v, n) : v);
      return {
        name: name.input.value.trim(), serving: perGrams() ? `${fmtValue(n)} ${unit}` : serving.input.value.trim(), qty: perGrams() ? 1 : n,
        kcal: scale(k), p: scale(macros[0]), c: scale(macros[1]), f: scale(macros[2]), src: { type: 'label', ref: col.per },
      };
    };
    const bar = addBar(get, 'Give it a name, check the numbers, and enter the amount.');
    const one = (key, title) => {
      const v = col[key];
      const unit = key === 'kcal' ? '' : ' (g)';
      const input = numberField(title + unit, { value: fmtValue(v.value), placeholder: 'Not read' });
      inputs[key] = input.input;
      input.input.addEventListener('input', bar.update);
      return h('div', { class: 'labelfield' },
        h('div', { class: 'reading-head' }, v.value === null ? h('span', { class: 'badge warn' }, 'Not read') : status(v.status === 'clear')),
        v.box ? h('img', { class: 'crop', src: evidenceCrop(img, v.context || v.box), alt: `${title} as it looks on the label` }) : null,
        input.el,
        v.status !== 'clear' && v.alternatives.length ? h('div', { class: 'alts' }, h('span', null, 'Or'), v.alternatives.slice(0, 4).map(a =>
          h('button', { class: 'btn small', type: 'button', onclick: () => { input.input.value = fmtValue(a); bar.update(); } }, fmtValue(a)))) : null,
        v.why ? h('p', { class: 'hint' }, v.why.replace(/^./, c => c.toUpperCase()) + '.') : null);
    };
    const fields = () => {
      clear(holder, one('kcal', 'Calories'), one('fat', 'Fat'), one('carbs', 'Carbs'), one('protein', 'Protein'));
      const grams = perGrams();
      amount.el.querySelector('label').textContent = grams ? `How many ${col.per === '100ml' ? 'ml' : 'grams'} did you have?` : 'How many servings';
      amount.input.value = grams ? '' : '1';
      serving.el.hidden = grams;
      bar.update();
    };
    const columnPick = result.columns.length > 1
      ? field('Which column?', { options: result.columns.map((c, i) => [String(i), c.per === 'serving' ? 'Per serving' : `Per ${c.per}`]), value: String(result.columns.indexOf(col)) })
      : null;
    columnPick?.input.addEventListener('change', () => { col = result.columns[Number(columnPick.input.value)]; fields(); });
    name.input.addEventListener('input', bar.update);
    amount.input.addEventListener('input', bar.update);
    const s = result.serving;
    clear(body, form(get,
      name.el, columnPick?.el,
      h('p', { class: 'hint' }, col.per === 'serving' ? 'Numbers are for one serving. Check each against its picture.' : 'Check each number against its picture.'),
      holder,
      s?.box ? h('div', { class: 'labelfield' }, h('div', { class: 'reading-head' }, status(s.status === 'clear')), h('img', { class: 'crop', src: evidenceCrop(img, s.box, 300), alt: 'Serving size as it looks on the label' })) : null,
      serving.el,
      s && s.status !== 'clear' && s.alternatives.length ? h('p', { class: 'hint' }, `The serving weight could also be ${s.alternatives.map(fmtValue).join(' or ')}.`) : null,
      amount.el, bar.el,
      h('button', { class: 'link', type: 'button', onclick: () => labelTab() }, 'Use another photo')));
    fields();
  }

  // ---------- barcode ----------
  function barcodeTab(error) {
    const digits = field('Barcode number', { type: 'text', inputmode: 'numeric', maxlength: 14, placeholder: 'The digits under the bars' });
    const message = h('p', { class: 'err', role: 'alert' }, typeof error === 'string' ? error : '');
    const thumb = h('div', { class: 'barthumb' });
    const out = h('div');
    let photo = null;
    const scan = file => withImage(file, async (img, progress, live) => {
      const codes = await readBarcodes(img);
      if (!live()) return;
      barcodeTab(codes.length ? '' : 'No barcode found in that photo. Try closer, or type the digits.');
      if (codes.length) body.dispatchEvent(new CustomEvent('barcode', { detail: { code: codes[0], img, more: codes.length > 1 } }));
    }, barcodeTab);
    takeImage = scan;
    const look = h('button', { class: 'btn primary', type: 'submit' }, 'Look it up');
    const el = h('form', { novalidate: true }, digits.el, h('div', { class: 'actions end' }, look));
    el.addEventListener('submit', async ev => {
      ev.preventDefault();
      const code = digits.input.value.replace(/\D/g, '');
      clear(out);
      if (!checkDigitOk(code)) { message.textContent = "That number doesn't check out. Look at the digits under the bars again."; return; }
      message.textContent = '';
      look.disabled = true;
      look.textContent = 'Looking it up';
      const mine = ++run;
      const r = await lookupBarcode(code, { storage: app.storage });
      if (mine !== run) return;
      look.disabled = false;
      look.textContent = 'Look it up';
      if (!r.ok) { message.textContent = OFF_MESSAGES[r.reason] || OFF_MESSAGES.busy; return; }
      productView(out, r.product);
    });
    clear(body, picker('Take or choose a photo of the barcode', 'The bars are read on this device.', files => scan(files[0])),
      thumb, el, message,
      h('p', { class: 'hint' }, '"Look it up" sends only this number to Open Food Facts, a free public food database.'),
      out);
    body.addEventListener('barcode', ev => {
      photo = ev.detail.img;
      digits.input.value = ev.detail.code;
      clear(thumb, h('img', { class: 'crop big', src: evidenceCrop(photo, { x0: 0, y0: 0, x1: photo.naturalWidth, y1: photo.naturalHeight }, 260), alt: 'Your barcode photo' }),
        h('p', { class: 'hint' }, ev.detail.more ? 'More than one barcode was found. Check this is the right one.' : 'Check the number matches the package.'));
    }, { once: true });
  }

  function productView(out, product) {
    const { per100 } = product;
    const name = field('Food name', { type: 'text', maxlength: 200, value: [product.name, product.brand].filter(Boolean).join(', ') });
    const options = (product.servingGrams ? [['serving', `servings of ${fmtValue(product.servingGrams)} g`]] : []).concat([['g', 'grams or ml']]);
    const unit = field('Measure in', { options });
    const amount = numberField('How much', { value: product.servingGrams ? '1' : '' });
    const get = () => {
      const n = positive(amount.input);
      if (n === null || !name.input.value.trim()) return null;
      const grams = unit.input.value === 'g';
      const size = grams ? n : product.servingGrams;
      return {
        name: name.input.value.trim(), serving: grams ? `${fmtValue(n)} g` : `${product.servingText || 'serving'} (${fmtValue(product.servingGrams)} g)`, qty: grams ? 1 : n,
        kcal: perOne(per100.kcal, size), p: perOne(per100.p, size), c: perOne(per100.c, size), f: perOne(per100.f, size), src: { type: 'off', ref: product.code },
      };
    };
    const bar = addBar(get, 'Enter how much you had.');
    unit.input.addEventListener('change', () => { amount.input.value = unit.input.value === 'g' ? '' : '1'; bar.update(); });
    name.input.addEventListener('input', bar.update);
    amount.input.addEventListener('input', bar.update);
    clear(out, form(get,
      h('h3', null, product.name || 'Unnamed product'),
      h('p', { class: 'note' }, OFF_CREDIT),
      product.doubleCheck ? h('p', { class: 'ask' }, 'Double-check: more than 900 calories per 100 g is not possible.') : null,
      h('p', { class: 'num' }, `Per 100 g: ${fmt(per100.kcal)} calories · ${macroText(per100.p, per100.c, per100.f)}`),
      product.note ? h('p', { class: 'hint' }, product.note) : null,
      name.el, h('div', { class: 'cols' }, amount.el, unit.el), bar.el));
    bar.update();
  }

  function render() {
    stop();
    takeImage = null;
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    ({ search: searchTab, label: labelTab, barcode: barcodeTab, typed: typedTab })[tab]();
  }
  clear(tabs, TABS.map(([id, text]) => h('button', { type: 'button', role: 'tab', 'data-tab': id, onclick: () => { tab = id; render(); } }, text)));

  return {
    open(mealId) {
      meal.value = mealId || mealForNow();
      tab = 'search';
      openDialog(dialog);
      render();
    },
    take(file) {
      if (!takeImage) { tab = 'label'; render(); }
      takeImage(file);
      return true;
    },
  };
}
