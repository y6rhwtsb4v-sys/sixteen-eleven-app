// "What did you burn?": a screenshot, Apple Health, or a typed number.
import { h, fmt, typedNumber } from './dom.js';
import { row, bigKey, field, numberField, tabs } from './parts.js';
import { openSheet } from './sheet.js';
import { readPicture } from './work.js';
import { readingPage } from './reading.js';
import { badNumber, dayName } from './edit.js';
import { native, haptic } from '../native.js';
import { summarize, mergeBurn, kjToKcal } from '../calc.js';
import { newId, cleanDay } from '../store.js';
import { toast } from './toast.js';

const KINDS = [['', 'Choose'], ['active', 'Active, whole day'], ['workout', 'One workout'], ['total', 'Total, whole day'], ['resting', 'Resting, whole day']];

export function createBurned(app) {
  async function pick(sheet) {
    const got = await native.pickImage({ screenshots: true });
    if (sheet.closed || !got || got.cancelled) return;
    readPicture(sheet, got.path, {
      title: 'Reading the picture',
      work: async (img, reader, options, hash) => readingPage(app, img, await reader.readFitness(img, { ...options, now: new Date() }), hash),
      failed: message => ctx => {
        ctx.title('Not read');
        ctx.body.append(h('p', { role: 'alert' }, message), row({ title: 'Type a number', lead: 'number', cls: 'action', onclick: () => sheet.push(typePage) }));
        ctx.foot.append(bigKey('-', 'Pick another screenshot', () => { sheet.pop(); pick(sheet); }));
      },
    });
  }

  async function health(sheet) {
    const settings = app.state.settings;
    try { await native.healthRequest({ burn: true, weight: settings.health.weight }); }
    catch { toast("Apple Health couldn't be opened."); return; }
    settings.health.burn = true;
    app.commit();
    await app.syncHealth(app.sel);
    const day = app.day();
    const found = day.burn?.active?.src === 'health' || day.workouts.some(w => w.src === 'health');
    if (found) { haptic('success'); sheet.close(); toast('Connected to Apple Health'); return; }
    sheet.push(ctx => {
      ctx.title('Apple Health', { done: 'Done' });
      ctx.body.append(
        h('p', null, app.day().burn?.active ? `${dayName(app.sel)} already has an active figure that you added, so it was left as it is.` : `Apple Health gave no active calories for ${dayName(app.sel)}.`),
        h('p', { class: 'note' }, "The app isn't told whether you allowed it. If you expected a number, open the Health app, then your picture, Apps, and check what this app may read."));
    });
  }

  function typePage(ctx) {
    ctx.title('Type a number');
    const sheet = ctx.sheet;
    const kind = field('What it is', { options: KINDS });
    const value = numberField('Calories');
    const name = field('Workout name, if you like', { type: 'text', maxlength: 80, enterkeyhint: 'done' });
    let unit = 'kcal';
    const conversion = h('p', { class: 'note' });
    const units = tabs('Unit', [['kcal', 'cal'], ['kJ', 'kJ']], unit, v => { unit = v; update(); });
    name.el.hidden = true;
    const kcal = () => { const n = typedNumber(value.input.value); return n === null || badNumber(n) ? null : unit === 'kJ' ? kjToKcal(n) : Math.round(n); };
    const apply = day => {
      const v = { v: kcal(), src: 'typed', edited: false, t: Date.now() };
      if (kind.input.value === 'workout') day.workouts.push({ id: newId(), name: name.input.value.trim() || 'Workout', kind: 'plain', extra: false, ...v });
      else day.burn = mergeBurn(day.burn, { [kind.input.value]: v });
    };
    const key = bigKey('-', 'Subtract', save);
    const sum = h('p', { class: 'sum-line', 'aria-live': 'polite' });
    function update() {
      name.el.hidden = kind.input.value !== 'workout';
      conversion.textContent = unit === 'kJ' && kcal() !== null ? `${value.input.value} kJ \u00f7 4.184 = ${fmt(kcal())} cal` : '';
      const ready = kind.input.value && kcal() !== null;
      if (!ready) { key.set('Subtract', true); sum.textContent = ''; return; }
      const before = summarize(app.day(), app.state.settings);
      const after = cleanDay(app.day());
      apply(after);
      const s = summarize(after, app.state.settings);
      const delta = s.counted - before.counted;
      key.set(delta === 0 ? 'Save' : delta > 0 && (before.burned === null || kind.input.value === 'workout') ? `Subtract ${fmt(delta)}` : `Change burned to ${fmt(s.counted)}`, false);
      sum.textContent = s.burned === null || delta === 0 ? "This is saved. It doesn't change what you can eat."
        : s.left === null ? `${fmt(s.eaten)} eaten \u2212 ${fmt(s.counted)} burned = ${fmt(s.net)}.`
          : `${fmt(s.eaten)} eaten \u2212 ${fmt(s.counted)} burned leaves ${s.left >= 0 ? `${fmt(s.left)}.` : `you ${fmt(-s.left)} over.`}`;
    }
    function save() {
      if (!kind.input.value || kcal() === null) return;
      const at = app.sel;
      const before = app.state.days[at] ? JSON.parse(JSON.stringify(app.state.days[at])) : null;
      app.update(at, apply);
      haptic('success');
      sheet.close();
      toast(`Saved to ${dayName(at)}`, { undo: () => { if (before) app.state.days[at] = before; else delete app.state.days[at]; app.commit({ animate: true }); } });
    }
    const form = h('form', { novalidate: true }, kind.el, value.el, units, conversion, name.el);
    form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    ctx.body.append(form, sum);
    ctx.foot.append(key);
    update();
  }

  return function open() {
    let available = null;
    native.healthAvailable().then(r => { available = !!r.available; if (available && !sheet.closed) sheet.refresh(); }).catch(() => {});
    const sheet = openSheet(ctx => {
      ctx.title('What did you burn?');
      ctx.body.append(...[
        available ? row({ lead: 'heart', title: 'Use Apple Health', sub: app.state.settings.health.burn ? 'Connected. Tap to read again' : 'Reads active calories and workouts', cls: 'action', onclick: () => health(ctx.sheet) }) : null,
        row({ lead: 'number', title: 'Type a number', cls: 'action', onclick: () => ctx.sheet.push(typePage) }),
        h('p', { class: 'note' }, 'Screenshots are read on this iPhone and never leave it.'),
      ].filter(Boolean));
      ctx.foot.append(bigKey('-', 'Pick a screenshot', () => pick(ctx.sheet)));
    }, { name: 'burned' });
  };
}
