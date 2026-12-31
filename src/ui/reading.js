// "Is this right?": what was read from a screenshot, each number beside its piece of the picture.
// All the careful questions live here: whole day or one workout, a very large workout, a week view,
// the same picture twice, cal or kJ, plain "Calories", and a picture from another day.
import { h, fmt, fmtValue, typedNumber } from './dom.js';
import { bigKey, numberField, textButton, choices } from './parts.js';
import { setNumber, loadFace } from '../number.js';
import { evidenceCrop, sizeOf } from '../image.js';
import { BIG_WORKOUT_QUESTION, union } from '../parse-fitness.js';
import { summarize, mergeBurn, kjToKcal } from '../calc.js';
import { newId, cleanDay } from '../store.js';
import { shortDate, todayKey, isKey } from '../dates.js';
import { toast } from './toast.js';
import { haptic } from '../native.js';

export const PLAIN_QUESTION = 'Is this your active calories, or everything you burned?';
// The kinds a person can choose. Choosing one says both what the number is and what the picture shows.
export const KIND_CHOICES = [['active', 'Active, whole day'], ['workout', 'One workout'], ['total', 'Total for the day, rest included']];
const RESTING_CHOICE = ['resting', 'Resting, whole day'];
const NOUN = { active: 'active', total: 'total', resting: 'resting', '': 'calories' };
// What the number is called, in step with what the picture shows.
export function captionOf(kind, scope) {
  if (kind === 'workout') return 'one workout';
  if (scope === 'workout') return `${NOUN[kind]}, one workout`;
  if (scope === 'day') return kind ? `${NOUN[kind]}, whole day` : 'calories';
  return NOUN[kind];
}
const ORDER = ['active', 'workout', '', 'total', 'resting'];

function picture(img, box, alt, maxW = 640) {
  return h('img', { class: box ? 'crop' : 'crop whole', src: box ? evidenceCrop(img, box, maxW) : shrink(img), alt });
}
function shrink(img) {
  const { w, h: height } = sizeOf(img);
  const k = Math.min(1, 900 / Math.max(w, height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
const boxOf = r => (r.box ? (r.labelBox ? union(r.box, r.labelBox) : r.box) : null);

export function readingPage(app, img, result, hash) {
  let started = false;
  const items = result.readings.map(r => ({
    // Plain "Calories" doesn't say what it is: one workout's figure, or for a whole day the person has to say.
    r, kind: r.kind === 'plain' ? (result.scope === 'workout' ? 'workout' : '') : r.kind, parsed: r.kind,
    text: fmtValue(r.value), unit: r.unit || '', on: false, touched: false, confirmed: false, open: false,
  }));
  let others = [...result.others];
  let scope = result.scope;
  let showWhole = false, showOthers = false;
  const manual = { text: '', kind: '' };
  let restingText = '';
  // A picture of another day: ask, don't guess.
  const otherDay = !!result.date && result.date !== app.sel;
  let day = otherDay ? null : app.sel;
  let choosingDay = false;

  // Which numbers start on. Nothing for a weekly view or before the person says what it shows.
  function preselect() {
    for (const it of items) if (!it.touched) it.on = false;
    if (result.range || !scope) return;
    const free = items.filter(i => !i.touched);
    if (scope === 'day') {
      for (const kind of ['active', 'total', 'resting']) {
        const first = free.find(i => i.kind === kind);
        if (first && !items.some(i => i !== first && i.kind === kind && i.on)) first.on = true;
      }
      // With no whole-day figure at all, a plain number is on so that the question about it is asked.
      if (!items.some(i => i.on)) {
        const plain = free.find(i => i.parsed === 'plain');
        if (plain) plain.on = true;
      }
    } else {
      if (items.some(i => i.touched && i.on)) return;
      const best = free.find(i => i.parsed === 'active') || free.find(i => i.parsed === 'plain') || free.find(i => i.parsed === 'total');
      if (best) best.on = true;
    }
  }

  const amount = it => {
    const n = typedNumber(it.text);
    if (n === null || Number.isNaN(n) || !it.unit) return null;
    const kcal = it.unit === 'kJ' ? kjToKcal(n) : Math.round(n);
    return kcal <= 100000 ? kcal : null;
  };
  const changed = it => it.text !== fmtValue(it.r.value);
  // Clear means two readers agreed. Anything else needs the person's eye: a tap or a correction.
  const sure = it => it.confirmed || (changed(it) && it.text !== '') || (it.r.status === 'clear' && (!it.r.kindUnsure || it.chosen));

  // What adding these would do to a day. Returns { apply, burn, workouts } or { problem }.
  function plan() {
    const chosen = items.filter(i => i.on);
    const extra = manual.text.trim() ? [{ kind: manual.kind, text: manual.text, unit: 'kcal', typed: true }] : [];
    const all = [...chosen, ...extra];
    if (result.range && !all.length) return { problem: 'Add a number only if you are sure it is for one day.' };
    if (!scope) return { problem: 'Say whether this shows your whole day or one workout.' };
    if (!all.length) return { problem: items.length ? 'Nothing is chosen to add.' : 'Type the calories and choose what they are.' };
    if (scope === 'day' && all.some(i => i.parsed === 'plain' && !i.kind)) return { problem: PLAIN_QUESTION };
    if (all.some(i => !i.kind)) return { problem: 'Choose what the number is.' };
    if (all.some(i => !i.unit)) return { problem: 'Choose cal or kJ.' };
    if (all.some(i => amount(i) === null)) return { problem: 'Type the number, digits only.' };
    const burn = {}, workouts = [], now = Date.now();
    for (const it of all) {
      const v = { v: amount(it), src: it.typed ? 'typed' : 'image', edited: !it.typed && changed(it), t: now };
      if (scope === 'workout') {
        if (it.kind === 'resting') return { problem: 'Resting calories belong to a whole day, not a workout.' };
        workouts.push({ id: newId(), name: 'Workout', kind: it.kind === 'workout' ? 'plain' : it.kind, extra: false, ...v });
      } else if (it.kind === 'workout') {
        workouts.push({ id: newId(), name: 'Workout', kind: 'plain', extra: false, ...v });
      } else {
        if (burn[it.kind]) return { problem: `Choose only one ${it.kind} number.` };
        burn[it.kind] = v;
      }
    }
    if (scope === 'workout' && workouts.length > 1) return { problem: 'Choose only one number for the workout.' };
    const rest = typedNumber(restingText);
    if (scope === 'day' && burn.total && !burn.resting && !burn.active && rest !== null) {
      if (Number.isNaN(rest) || rest > 100000) return { problem: 'Resting calories needs digits only.' };
      burn.resting = { v: Math.round(rest), src: 'typed', edited: false, t: now };
    }
    const apply = target => {
      if (Object.keys(burn).length) target.burn = mergeBurn(target.burn, burn);
      target.workouts.push(...workouts);
      target.images = [...(target.images || []), hash].slice(-50);
    };
    return { apply, burn, workouts };
  }

  return ctx => {
    if (!started) { started = true; preselect(); }
    ctx.title('Is this right?');
    const redraw = () => { if (!ctx.sheet.closed) ctx.sheet.refresh(); };
    const foot = h('div', { class: 'sum-line', 'aria-live': 'polite' });
    const key = bigKey('-', '', commit);

    // ---- what the key will do, and the sum ----
    function update() {
      const p = plan();
      const unsure = items.filter(i => i.on && !sure(i)).length;
      let label = 'Subtract', problem = p.problem || (day ? null : 'Say which day this is.');
      let text = problem;
      if (!p.problem) {
        const target = day || app.sel;
        const before = summarize(app.day(target), app.state.settings);
        const after = cleanDay(app.day(target));
        p.apply(after);
        const s = summarize(after, app.state.settings);
        const delta = s.counted - before.counted;
        const adds = !Object.keys(p.burn).length;
        label = delta === 0 ? 'Save' : delta > 0 && (before.burned === null || adds) ? `Subtract ${fmt(delta)}` : `Change burned to ${fmt(s.counted)}`;
        const parts = [];
        if (s.burned === null) parts.push(s.left === null ? 'This is saved, but not subtracted.' : s.left >= 0 ? `Nothing is subtracted, so ${fmt(s.left)} are still left.` : `Nothing is subtracted, so you stay ${fmt(-s.left)} over.`);
        else if (s.left === null) parts.push(`${fmt(s.eaten)} eaten \u2212 ${fmt(s.counted)} burned = ${fmt(s.net)}.`);
        else parts.push(`${fmt(s.eaten)} eaten \u2212 ${fmt(s.counted)} burned ${s.left >= 0 ? `leaves ${fmt(s.left)}.` : `leaves you ${fmt(-s.left)} over.`}`);
        if (s.burned !== null && s.count !== 1) parts.push(`${fmt(s.burned)} burned, counted at ${s.count * 100}%.`);
        if (p.workouts.length && s.dayActive !== null) parts.push('The workout is already inside your whole-day number, so it is not added again.');
        text = problem || parts.join(' ');
      }
      if (!problem && unsure) { problem = 'Check the number against the picture.'; text = problem; }
      foot.textContent = text;
      foot.classList.toggle('pending', !!p.problem || !day);
      key.set(label, !!problem);
    }

    function commit() {
      const p = plan();
      if (p.problem || !day || items.some(i => i.on && !sure(i))) return;
      const before = app.state.days[day] ? JSON.parse(JSON.stringify(app.state.days[day])) : null;
      app.update(day, p.apply);
      haptic('success');
      const to = day;
      ctx.sheet.close();
      app.go(to, { animate: true });
      toast(`Saved to ${to === todayKey() ? 'Today' : shortDate(to)}`, {
        undo: () => { if (before) app.state.days[to] = before; else delete app.state.days[to]; app.commit({ animate: true }); },
      });
    }

    // One choice that sets the kind and the scope together.
    function choose(it, v) {
      const next = v === 'workout' ? 'workout' : 'day';
      if (next !== scope) {
        scope = next;
        for (const o of items) {
          if (o === it) continue;
          o.touched = false;
          o.on = false;
          if (o.parsed === 'plain' && !o.chosen) o.kind = next === 'workout' ? 'workout' : '';
        }
      }
      it.kind = v === 'workout' && it.parsed === 'active' ? 'active' : v;
      it.chosen = true;
      it.on = true;
      it.touched = true;
      // A day has one of each kind: choosing one drops its rival.
      if (next === 'day') for (const o of items) if (o !== it && o.on && o.kind === it.kind) { o.on = false; o.touched = true; }
      preselect();
      redraw();
    }

    function editor(it) {
      const value = numberField('Calories as they should read', { value: it.text });
      value.input.addEventListener('input', () => { it.text = value.input.value; it.on = true; it.touched = true; update(); });
      const unit = h('div', null, h('p', { class: 'label' }, 'Unit'),
        choices('Unit', [['kcal', 'cal'], ['kJ', 'kJ']], it.unit, v => { it.unit = v; redraw(); }, { inline: true }));
      const kinds = it.parsed === 'resting' || it.kind === 'resting' ? [...KIND_CHOICES, RESTING_CHOICE] : KIND_CHOICES;
      const now = scope === 'workout' ? 'workout' : scope === 'day' ? it.kind : null;
      const kind = h('div', null, h('p', { class: 'label' }, 'What it is'), choices('What it is', kinds, now, v => choose(it, v)));
      const alts = it.r.status !== 'clear' ? it.r.alternatives.filter(a => !Number.isNaN(a)).slice(0, 4) : [];
      return h('div', { class: 'editor' }, value.el, unit, kind,
        alts.length ? h('div', { class: 'chips' }, h('span', null, 'It could also be'),
          alts.map(a => h('button', { class: 'chip', type: 'button', onclick: () => { it.text = fmtValue(a); it.confirmed = true; redraw(); } }, fmtValue(a)))) : null,
        h('div', { class: 'ends' }, textButton("Don't add this", () => { it.on = false; it.touched = true; it.open = false; redraw(); }),
          textButton('Done', () => { it.open = false; redraw(); })));
    }

    const answer = (it, kind, label) => h('button', { class: 'chip', type: 'button', onclick: () => { it.kind = kind; it.chosen = true; it.on = true; it.touched = true; redraw(); } }, label);

    function checks(it) {
      const out = [];
      if (scope === 'day' && it.parsed === 'plain' && !it.kind) {
        out.push(h('div', { class: 'ask' }, h('p', null, PLAIN_QUESTION), h('div', { class: 'chips' }, answer(it, 'active', 'Active calories'), answer(it, 'total', 'Everything I burned'))));
      }
      if (!it.unit) {
        out.push(h('div', { class: 'ask' }, h('p', null, 'Is this number cal or kJ?'), h('div', { class: 'chips' },
          [['kcal', 'cal'], ['kJ', 'kJ']].map(([v, l]) => h('button', { class: 'chip', type: 'button', onclick: () => { it.unit = v; redraw(); } }, l)))));
      }
      if (!sure(it)) {
        const why = it.r.kindUnsure && !it.chosen ? `Check what this is: ${it.r.kindUnsure}.` : it.r.why ? `${it.r.why.replace(/^./, c => c.toUpperCase())}.` : '';
        out.push(h('div', { class: 'ask' }, h('p', null, 'Check this against the picture.'), why ? h('small', null, why) : null,
          it.text ? h('button', { class: 'chip solid', type: 'button', onclick: () => { it.confirmed = true; redraw(); } }, "It's right")
            : h('button', { class: 'chip solid', type: 'button', onclick: () => { it.open = true; redraw(); } }, 'Type the number')));
      }
      if (it.unit === 'kJ' && amount(it) !== null) out.push(h('p', { class: 'note' }, `${it.text} kJ \u00f7 4.184 = ${fmt(amount(it))} cal`));
      return out;
    }

    const crop = it => (it.r.box ? picture(img, boxOf(it.r), `The number as it looks in your picture`) : null);
    const change = it => textButton('Change', () => { it.open = !it.open; redraw(); }, { 'aria-label': `Change ${it.text || 'the number'}, ${captionOf(it.kind, scope)}`, 'aria-expanded': String(it.open) });

    const on = items.filter(i => i.on).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    function primary(it) {
      const num = h('div', { class: 'num', 'aria-hidden': 'true' });
      const draw = () => { if (num.isConnected) setNumber(num, it.text || '', 0, { height: Math.min(74, Math.max(52, innerHeight * 0.1)) }); };
      queueMicrotask(draw);
      loadFace().then(draw);
      const caption = `${it.unit === 'kJ' ? 'kJ, ' : ''}${captionOf(it.kind, scope)}`;
      return h('section', { class: 'reading' }, crop(it), it.text ? num : null,
        h('p', { class: 'sr' }, `${it.text} ${caption}`),
        h('div', { class: 'ends' }, h('span', { class: 'caption', 'aria-hidden': 'true' }, caption), change(it)),
        checks(it), it.open ? editor(it) : null);
    }
    function secondary(it) {
      const names = { total: 'Total', resting: 'Resting', active: 'Active', workout: 'Workout', '': 'Calories' };
      const note = it.kind === 'total' ? (on.some(x => x.kind === 'active') || scope === 'day' ? "Includes rest, so it isn't subtracted" : null)
        : it.kind === 'resting' ? 'Burned at rest, so it isn\'t subtracted' : null;
      return h('section', { class: 'reading' }, sure(it) && !it.open ? null : crop(it),
        h('div', { class: 'ends' }, h('span', { class: 't' }, `${names[it.kind]} ${it.text}${it.unit === 'kJ' ? ' kJ' : ''}`, note ? h('small', null, note) : null), change(it)),
        checks(it), it.open ? editor(it) : null);
    }

    // ---- whole day or one workout, asked only while it isn't known ----
    function scopeBlock() {
      const answerScope = value => () => {
        scope = value;
        for (const it of items) { it.touched = false; if (it.parsed === 'plain' && !it.chosen) it.kind = value === 'workout' ? 'workout' : ''; }
        preselect();
        redraw();
      };
      const chips = h('div', { class: 'chips' }, [['day', 'My whole day'], ['workout', 'One workout']].map(([v, l]) =>
        h('button', { class: 'chip', type: 'button', onclick: answerScope(v) }, l)));
      return h('div', { class: 'ask spaced' }, h('p', null, result.scopeWhy === BIG_WORKOUT_QUESTION ? BIG_WORKOUT_QUESTION : 'Does this picture show your whole day or one workout?'), chips);
    }

    // ---- which day ----
    function dayBlock() {
      const nameOf = k => (k === todayKey() ? 'Today' : shortDate(k));
      const chip = k => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(day === k), onclick: () => { day = k; choosingDay = false; redraw(); } }, nameOf(k));
      const input = h('input', { class: 'textin', type: 'date', max: todayKey(), value: day || '', 'aria-label': 'Day' });
      input.addEventListener('change', () => { if (isKey(input.value) && input.value <= todayKey()) { day = input.value; redraw(); } });
      const warn = day && app.day(day).images?.includes(hash) ? h('div', { class: 'ask' }, h('p', null, `You've already added this picture to ${nameOf(day)}. Adding it again may count it twice.`)) : null;
      if (otherDay) {
        return h('div', { class: 'ask spaced' }, h('p', null, `The picture says \u201c${result.dateWhy}\u201d. Which day is it for?`),
          result.dateUnsure ? h('small', null, 'That may be when a message arrived.') : null,
          h('div', { class: 'chips' }, chip(result.date), chip(app.sel),
            day && day !== result.date && day !== app.sel ? chip(day) : null,
            h('button', { class: 'chip', type: 'button', onclick: () => { choosingDay = !choosingDay; redraw(); } }, 'Another day')),
          choosingDay ? input : null, warn);
      }
      return h('div', { class: 'reading' }, h('div', { class: 'ends' }, h('span', { class: 't' }, `For ${day === todayKey() ? 'today' : shortDate(day)}`),
        textButton('Change', () => { choosingDay = !choosingDay; redraw(); }, { 'aria-label': 'Change the day', 'aria-expanded': String(choosingDay) })),
        choosingDay ? input : null, warn);
    }

    const off = items.filter(i => !i.on);
    const rest = others.length + off.length;
    const open = showOthers || !on.length;
    const otherList = rest ? h('div', { class: 'reading' },
      h('button', { class: 'txt', type: 'button', 'aria-expanded': String(open), onclick: () => { showOthers = !showOthers; redraw(); } }, `Other numbers in the picture (${rest})`),
      open ? [...off.map(it => h('div', { class: 'other' }, crop(it), h('div', { class: 'ends' }, h('span', { class: 't' }, `${it.text || 'Not read'}`, h('small', null, captionOf(it.kind, scope))),
        textButton('Add this', () => {
          it.on = true; it.touched = true;
          // A workout has one calorie figure, and a day has one of each kind: choosing one drops its rival.
          for (const o of items) if (o !== it && o.on && (scope === 'workout' || (it.kind && o.kind === it.kind && it.kind !== 'workout'))) { o.on = false; o.touched = true; }
          redraw();
        }, { 'aria-label': `Add ${it.text}` })))),
      ...others.map(o => h('div', { class: 'other' }, o.box ? picture(img, o.box, `Another number in your picture`, 200) : null,
        h('div', { class: 'ends' }, h('span', { class: 't' }, fmtValue(o.value)), textButton('Use this', () => {
          others = others.filter(x => x !== o);
          items.push({ r: o, kind: scope === 'workout' ? 'workout' : '', parsed: null, text: fmtValue(o.value), unit: o.unit || '', on: true, touched: true, confirmed: false, open: true });
          redraw();
        }, { 'aria-label': `Use ${fmtValue(o.value)}` }))))] : null) : null;

    const nothing = !result.readings.length;
    let manualBlock = null;
    if (nothing) {
      const value = numberField('Calories', { value: manual.text });
      value.input.addEventListener('input', () => { manual.text = value.input.value; update(); });
      const kind = choices('What it is', KIND_CHOICES, manual.kind, v => { manual.kind = v; update(); });
      manualBlock = h('div', null, value.el, h('p', { class: 'label' }, 'What it is'), kind);
    }

    const onlyTotal = scope === 'day' && items.some(i => i.on && i.kind === 'total') && !items.some(i => i.on && (i.kind === 'active' || i.kind === 'resting'))
      && !(day && (app.day(day).burn?.resting || app.day(day).burn?.active));
    let restingBlock = null;
    if (onlyTotal) {
      const resting = numberField('Resting calories, if your tracker shows them', { value: restingText });
      resting.input.addEventListener('input', () => { restingText = resting.input.value; update(); });
      restingBlock = h('div', null, h('p', { class: 'note' }, 'A total includes what you burn at rest. With the resting figure, the active part can be worked out and subtracted.'), resting.el);
    }

    ctx.body.append(...[
      result.range ? h('div', { class: 'ask spaced', role: 'alert' }, h('p', null, 'This looks like a week or a month. Use a screenshot of a single day.')) : null,
      nothing ? h('div', { class: 'ask spaced', role: 'alert' }, h('p', null, 'No calorie number was found in this picture.')) : null,
      // What has to be answered comes first.
      !scope ? scopeBlock() : null, otherDay ? dayBlock() : null,
      nothing || showWhole ? picture(img, null, 'Your whole picture') : null,
      manualBlock,
      ...on.map((it, i) => (i === 0 ? primary(it) : secondary(it))),
      restingBlock,
      otherDay ? null : dayBlock(), otherList,
      nothing ? null : textButton(showWhole ? 'Hide the whole picture' : 'Show the whole picture', () => { showWhole = !showWhole; redraw(); }, { class: 'txt block-link' }),
    ].filter(Boolean));
    ctx.foot.append(foot, key);
    update();
  };
}
