// A barcode, a nutrition label or a photo of a meal.
import { h, fmt, fmtValue, typedNumber } from './dom.js';
import { row, bigKey, field, numberField, textButton, choices } from './parts.js';
import { readPicture } from './work.js';
import { amountPage, brandModel, usdaModel, stepper, marked } from './amount.js';
import { lookupBarcode, suggestFoods } from './logic.js';
import { foodIndex } from './foodlist.js';
import { native, barcodes, fileUrl } from '../native.js';
import { readBarcodes } from '../barcode.js';
import { evidenceCrop } from '../image.js';
import { lineKcal } from '../calc.js';
import { MEALS } from '../store.js';
import { setNumber, loadFace } from '../number.js';
import { badNumber } from './edit.js';

const mealName = id => MEALS.find(m => m[0] === id)[1];

export function createScan(app) {
  // Where a logged food goes, and the way back out.
  const logger = (sheet, mealOf) => entry => { app.addFoods(mealOf(), [entry]); sheet.close(); };

  function start(sheet, mealOf) {
    return native.scan().then(got => {
      if (sheet.closed || !got || got.cancelled) return;
      if (got.unavailable) sheet.push(noCamera(mealOf, got.unavailable));
      else if (got.barcode) sheet.push(lookup(String(got.barcode), mealOf));
      else if (got.path) read(sheet, got.path, mealOf);
    }).catch(() => { if (!sheet.closed) sheet.push(noCamera(mealOf, 'camera')); });
  }

  function read(sheet, path, mealOf) {
    readPicture(sheet, path, {
      title: 'Reading the picture',
      work: async (img, reader, options) => {
        let codes = [];
        try { codes = await barcodes(path, () => readBarcodes(img)); } catch { /* no barcode reader: it may still be a label */ }
        if (codes.length) return lookup(codes[0], mealOf);
        const result = await reader.readLabel(img, options);
        return result.columns.length ? labelPage(img, result, mealOf)
          : problem(mealOf, "No barcode and no nutrition table could be read. Try again closer, straight on and well lit.");
      },
      failed: message => problem(mealOf, message),
    });
  }

  const typeRow = (sheet, mealOf) => row({ lead: 'number', title: 'Type the barcode number', cls: 'action', onclick: () => sheet.push(typeCode(mealOf)) });

  function problem(mealOf, message) {
    return ctx => {
      ctx.title('Scan');
      ctx.body.append(h('p', { role: 'alert' }, message), typeRow(ctx.sheet, mealOf));
      ctx.foot.append(bigKey(null, 'Scan again', () => { ctx.sheet.pop(); start(ctx.sheet, mealOf); }));
    };
  }

  function noCamera(mealOf, why) {
    return ctx => {
      ctx.title('Scan');
      const choose = async () => {
        const got = await native.pickImage({ screenshots: false });
        if (!ctx.sheet.closed && got?.path) read(ctx.sheet, got.path, mealOf);
      };
      ctx.body.append(
        h('p', null, why === 'denied' ? 'The camera is off for this app. You can turn it on in Settings on your iPhone.' : "The camera isn't available."),
        typeRow(ctx.sheet, mealOf));
      ctx.foot.append(bigKey(null, 'Choose a photo', choose));
    };
  }

  function typeCode(mealOf) {
    return ctx => {
      ctx.title('Barcode number');
      const input = field('The digits under the bars', { type: 'text', inputmode: 'numeric', maxlength: 14, enterkeyhint: 'search' });
      const go = () => { const code = input.input.value.replace(/\D/g, ''); if (code) ctx.sheet.push(lookup(code, mealOf)); };
      const form = h('form', { novalidate: true }, input.el);
      form.addEventListener('submit', ev => { ev.preventDefault(); go(); });
      ctx.body.append(form, h('p', { class: 'note' }, 'Only this number is sent to Open Food Facts, a free public food database.'));
      ctx.foot.append(bigKey(null, 'Look it up', go));
    };
  }

  // Ask Open Food Facts once; the page then turns into the portion, or says why not.
  function lookup(code, mealOf) {
    let reply = null, asked = false;
    return ctx => {
      if (reply?.ok) {
        amountPage({ model: reply.model, meal: mealOf, onAdd: logger(ctx.sheet, mealOf), extra: h('p', { class: 'note' }, `Barcode ${code}`) })(ctx);
        return;
      }
      ctx.title('Barcode');
      if (reply) {
        ctx.body.append(h('p', { role: 'alert' }, reply.message), h('p', { class: 'note' }, `Barcode ${code}`), typeRow(ctx.sheet, mealOf),
          textButton('Try again', () => { reply = null; asked = false; ctx.sheet.refresh(); }, { class: 'txt block-link' }));
        ctx.foot.append(bigKey(null, 'Scan the label', () => { ctx.sheet.pop(); start(ctx.sheet, mealOf); }));
        return;
      }
      ctx.body.append(h('p', { class: 'note', role: 'status' }, `Looking up ${code} in Open Food Facts.`));
      if (asked) return;
      asked = true;
      const sheet = ctx.sheet;
      lookupBarcode(code, { getJson: native.getJson }).then(r => {
        reply = r.ok ? { ok: true, model: brandModel(r.items[0]) } : r;
        // Only redraw if this page is still the one showing.
        if (!sheet.closed && sheet.body.querySelector('[role="status"]')?.textContent.includes(code)) sheet.refresh();
      });
    };
  }

  // ---------- a nutrition label ----------
  function labelPage(img, result, mealOf) {
    let column = Math.max(0, result.columns.findIndex(c => c.per === 'serving'));
    const s = result.serving;
    let name = '', serving = s?.text || '';
    const read = {}, model = { units: [], unit: 0, amount: 1 };
    const NAMES = [['kcal', 'Calories', ''], ['protein', 'Protein', 'g'], ['carbs', 'Carbs', 'g'], ['fat', 'Fat', 'g']];
    function load() {
      const col = result.columns[column];
      for (const [k] of NAMES) {
        const v = col[k];
        read[k] = { v, text: fmtValue(v.value), confirmed: false, open: false };
      }
      model.units = [col.per === 'serving' ? { label: 'servings', serving: '', per: {} } : { grams: true, label: col.per === '100ml' ? 'milliliters' : 'grams', per100: {} }];
      model.amount = col.per === 'serving' ? 1 : null;
    }
    load();
    const changed = r => r.text !== fmtValue(r.v.value);
    const sure = r => r.confirmed || changed(r) || r.v.value === null || r.v.status === 'clear';

    return ctx => {
      ctx.title('Is this right?');
      const col = result.columns[column];
      const perServing = col.per === 'serving';
      const redraw = () => ctx.sheet.refresh();
      const key = bigKey('+', '', add);
      const hint = h('p', { class: 'sum-line', 'aria-live': 'polite' });
      const num = k => { const n = typedNumber(read[k].text); return n === null ? null : n; };
      function entry() {
        const values = NAMES.map(([k]) => num(k));
        const [kcal, p, c, f] = values;
        const n = model.amount;
        if (kcal === null || values.some(v => badNumber(v)) || !(n > 0 && n <= 10000)) return null;
        const scale = v => (v === null ? null : perServing ? v : Math.round(v * n) / 100);
        return {
          name: name.trim() || 'Food from a label', serving: perServing ? serving.trim() : `${fmtValue(n)} ${col.per === '100ml' ? 'ml' : 'g'}`,
          qty: perServing ? n : 1, kcal: scale(kcal), p: scale(p), c: scale(c), f: scale(f), src: { type: 'label', ref: col.per },
        };
      }
      function update() {
        const e = entry();
        const unsure = NAMES.filter(([k]) => !sure(read[k])).length;
        const kcal = e ? lineKcal(e) : null;
        key.set(e ? `Add ${fmt(kcal)} to ${mealName(mealOf())}` : `Add to ${mealName(mealOf())}`, !e || !!unsure);
        hint.textContent = num('kcal') === null ? 'Type the calories from the label.' : !(model.amount > 0) ? 'Type how much you had.' : unsure ? `${unsure === 1 ? 'One number needs' : `${unsure} numbers need`} checking against the picture.` : '';
      }
      function add() { const e = entry(); if (e && NAMES.every(([k]) => sure(read[k]))) logger(ctx.sheet, mealOf)(e); }

      function value([k, label, unit]) {
        const r = read[k];
        const crop = r.v.box ? h('img', { class: k === 'kcal' ? 'crop big' : 'crop macro', src: evidenceCrop(img, r.v.context || r.v.box), alt: `${label} as it looks on the label` }) : null;
        const shown = r.text === '' ? 'not read' : `${r.text}${unit ? ' ' + unit : ''}`;
        let big = null;
        if (k === 'kcal' && r.text) {
          big = h('div', { class: 'num', 'aria-hidden': 'true' });
          const draw = () => { if (big.isConnected) setNumber(big, r.text, 0, { height: 60 }); };
          queueMicrotask(draw);
          loadFace().then(draw);
        }
        const head = h('div', { class: 'ends' },
          h('span', { class: k === 'kcal' ? 'caption' : 't' }, k === 'kcal' ? (r.text ? `calories${perServing ? ' a serving' : ` per 100 ${col.per === '100ml' ? 'ml' : 'g'}`}` : 'Calories: not read') : `${label}: ${shown}`),
          textButton('Change', () => { r.open = !r.open; redraw(); }, { 'aria-label': `Change ${label.toLowerCase()}, ${shown}`, 'aria-expanded': String(r.open) }));
        let ask = null;
        if (!sure(r)) {
          ask = h('div', { class: 'ask' }, h('p', null, 'Check this against the picture.'), r.v.why ? h('small', null, `${r.v.why.replace(/^./, c => c.toUpperCase())}.`) : null,
            h('button', { class: 'chip solid', type: 'button', onclick: () => { r.confirmed = true; redraw(); } }, "It's right"));
        }
        let editor = null;
        if (r.open || (k === 'kcal' && r.v.value === null)) {
          const input = numberField(label + (unit ? `, ${unit}` : ''), { value: r.text, placeholder: 'Unknown' });
          input.input.addEventListener('input', () => { r.text = input.input.value; update(); });
          const alts = r.v.status !== 'clear' ? r.v.alternatives.slice(0, 4) : [];
          editor = h('div', null, input.el, alts.length ? h('div', { class: 'chips' }, h('span', null, 'It could also be'),
            alts.map(a => h('button', { class: 'chip', type: 'button', onclick: () => { r.text = fmtValue(a); r.confirmed = true; redraw(); } }, fmtValue(a)))) : null);
        }
        return h('section', { class: 'reading', 'aria-label': label }, crop, big, head, ask, editor);
      }

      const nameField = field('What is it? You can leave this empty', { type: 'text', maxlength: 200, value: name, enterkeyhint: 'done' });
      nameField.input.addEventListener('input', () => { name = nameField.input.value; });
      let servingBlock = null;
      if (perServing) {
        const input = field('Serving size', { type: 'text', maxlength: 100, value: serving, enterkeyhint: 'done' });
        input.input.addEventListener('input', () => { serving = input.input.value; });
        servingBlock = h('section', { class: 'reading' }, s?.box ? h('img', { class: 'crop macro', src: evidenceCrop(img, s.box, 300), alt: 'Serving size as it looks on the label' }) : null,
          s && s.status !== 'clear' ? h('p', { class: 'note' }, `Check the serving size against the picture.${s.alternatives?.length ? ` The weight could also be ${s.alternatives.map(fmtValue).join(' or ')}.` : ''}`) : null, input.el);
      }
      const columns = result.columns.length > 1
        ? choices('Which column', result.columns.map((c, i) => [i, c.per === 'serving' ? 'Per serving' : `Per 100 ${c.per === '100ml' ? 'ml' : 'g'}`]), column, i => { column = i; load(); redraw(); }, { inline: true })
        : null;
      ctx.body.append(...[
        columns, ...NAMES.map(value), servingBlock,
        h('h3', { class: 'from' }, perServing ? 'How many servings?' : `How many ${col.per === '100ml' ? 'milliliters' : 'grams'} did you have?`),
        stepper(Object.assign(model, { plain: true }), update), nameField.el,
      ].filter(Boolean));
      ctx.foot.append(hint, key);
      update();
    };
  }

  // ---------- a photo of a meal ----------
  function photo(sheet, mealOf) {
    sheet.push(ctx => {
      ctx.title('Photo of a meal');
      const get = take => async () => {
        const got = await (take ? native.takePhoto() : native.pickImage({ screenshots: false }));
        if (!sheet.closed && got?.path) sheet.push(named(got.path, mealOf));
        else if (!sheet.closed && got?.unavailable) sheet.push(noCamera(mealOf, got.unavailable));
      };
      ctx.body.append(
        row({ lead: 'camera', title: 'Take a photo', cls: 'action', onclick: get(true) }),
        row({ lead: 'shot', title: 'Choose a photo', cls: 'action', onclick: get(false) }),
        h('p', { class: 'note' }, 'This iPhone suggests what the food is. You pick the food and the portion; calories never come from the photo.'));
    });
  }
  function named(path, mealOf) {
    let found = null;
    return ctx => {
      ctx.title('What is it?');
      ctx.body.append(h('img', { class: 'crop whole', src: fileUrl(path), alt: 'Your photo' }));
      if (!found) {
        ctx.body.append(h('p', { class: 'note', role: 'status' }, 'Looking at the photo.'));
        const sheet = ctx.sheet;
        Promise.all([native.classify({ path }), foodIndex()]).then(([r, index]) => { found = suggestFoods(r.labels, index); if (!sheet.closed) sheet.refresh(); })
          .catch(() => { found = []; if (!sheet.closed) sheet.refresh(); });
        return;
      }
      if (!found.length) {
        ctx.body.append(h('p', null, "Nothing in this photo could be named. Type the food instead."));
        ctx.foot.append(bigKey(null, 'Type it', () => ctx.sheet.pop(2)));
        return;
      }
      for (const group of found) {
        ctx.body.append(h('h3', { class: 'from' }, group.name), ...group.foods.slice(0, 4).map(f => row({
          title: marked(f.name, group.name), chevron: true, onclick: () => ctx.sheet.push(amountPage({ model: usdaModel(f), meal: mealOf, onAdd: logger(ctx.sheet, mealOf) })),
        })));
      }
    };
  }

  return { scan: start, photo };
}
