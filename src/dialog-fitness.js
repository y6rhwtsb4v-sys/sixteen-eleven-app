// "Add fitness screenshot": choose a picture, read it here, check the numbers, add.
import { $, h, clear, fmt, fmtValue, typedNumber, numberField, field, picker, openDialog, toast, status, nextId } from './ui.js';
import { createReader, hasSimd, TOO_OLD } from './reader.js';
import { decodeImage, evidenceCrop, sizeOf } from './image.js';
import { BIG_WORKOUT_QUESTION, union } from './parse-fitness.js';
import { summarize, mergeBurn, kjToKcal } from './calc.js';
import { newId, cleanDay } from './store.js';
import { shortDate, todayKey, isKey } from './dates.js';

const KINDS = [['', 'Choose what this is'], ['active', 'Active'], ['total', 'Total'], ['resting', 'Resting'], ['workout', 'Workout calories']];
const PLAIN_QUESTION = 'Is this your active calories, or everything you burned?';
const TOTAL_NOTE = "This total includes calories you burn at rest, so it isn't added to what you can eat. It's used to compare what you ate with everything you burned.";

// A short fingerprint of the file, to notice the same picture being added twice.
async function fingerprint(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 16777619); b = Math.imul(b + bytes[i], 2246822519) ^ (b >>> 13); }
  return `${bytes.length}-${(a >>> 0).toString(16)}-${(b >>> 0).toString(16)}`;
}

export function createFitnessDialog(app, editors) {
  const dialog = $('#dlg-fitness'), body = $('#fitness-body');
  let reader = null, abort = null, queue = [], total = 0, run = 0;

  function stop() {
    run++;
    abort?.abort();
    reader?.close();
    reader = null;
    abort = null;
  }
  // 'close' arrives a moment late: by then the dialog may already be open again.
  dialog.addEventListener('close', () => { if (dialog.open) return; stop(); queue = []; clear(body); });
  $('#fitness-close').addEventListener('click', () => dialog.close());

  function start(error) {
    clear(body,
      error ? h('p', { class: 'err', role: 'alert' }, error) : null,
      picker('Choose or take a picture', 'A screenshot from your watch or fitness app. You can also paste it (Ctrl+V) or drop it here.', add, { multiple: true }),
      h('p', { class: 'hint' }, 'Read on this device. The image is never uploaded or kept.'),
      h('div', { class: 'actions end' }, h('button', { class: 'btn quiet', type: 'button', onclick: typeInstead }, 'Type it in instead')));
  }
  function typeInstead() {
    const key = app.sel;
    dialog.close();
    editors.newBurn(key);
  }
  function add(files) {
    queue = files.slice(0, 20);
    total = queue.length;
    next();
  }

  async function next(message) {
    const file = queue.shift();
    if (!file) { dialog.close(); if (message) toast(message); return; }
    if (message) toast(message);
    const mine = ++run;
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Reading progress' });
    const what = h('p', { role: 'status' }, 'Getting ready');
    clear(body,
      total > 1 ? h('p', { class: 'hint' }, `Image ${total - queue.length} of ${total}`) : null,
      what, bar,
      h('div', { class: 'actions end' }, h('button', { class: 'btn', type: 'button', onclick: () => { stop(); queue = []; start(); } }, 'Cancel')));
    try {
      if (!hasSimd()) throw Object.assign(new Error(TOO_OLD), { userMessage: TOO_OLD });
      const img = await decodeImage(file);
      const hash = await fingerprint(file);
      reader ||= createReader();
      abort = new AbortController();
      const result = await reader.readFitness(img, {
        signal: abort.signal,
        onProgress: (f, t) => { bar.value = f; if (what.textContent !== t) what.textContent = t; },
      });
      if (mine !== run) return;
      review(img, result, hash);
    } catch (e) {
      if (mine !== run || e?.name === 'AbortError') return;
      console.error(e);
      stop();
      queue = [];
      start(e.userMessage || "Reading that image didn't work. Try another screenshot, or type the number in.");
    }
  }

  // ---------- the result ----------
  function review(img, result, hash) {
    const size = sizeOf(img);
    const items = result.readings.map(r => ({
      // Plain "Calories" doesn't say what it is: one workout's figure, or for a whole day the person has to say.
      r, kind: r.kind === 'plain' ? (result.scope === 'workout' ? 'workout' : '') : r.kind, parsed: r.kind, text: fmtValue(r.value), unit: r.unit || '', on: false, touched: false,
    }));
    let others = [...result.others];
    let scope = result.scope;
    let touchedScope = false;
    const resting = numberField('Resting calories (optional)', { placeholder: 'From your tracker' });
    const manual = numberField('Calories', {});
    const manualKind = field('What it is', { options: KINDS });
    const dayInput = h('input', { type: 'date', id: nextId('day'), max: todayKey() });
    dayInput.value = result.date && !result.dateUnsure ? result.date : app.sel;
    const dateKey = () => (isKey(dayInput.value) && dayInput.value <= todayKey() ? dayInput.value : null);

    // Which numbers start ticked. Nothing is ticked for a weekly view or before the person says what it shows.
    function preselect() {
      for (const it of items) if (!it.touched) it.on = false;
      if (result.range || !scope) return;
      const free = items.filter(i => !i.touched);
      if (scope === 'day') {
        for (const kind of ['active', 'total', 'resting']) {
          const first = free.find(i => i.kind === kind);
          if (first && !items.some(i => i !== first && i.kind === kind && i.on)) first.on = true;
        }
        // With no whole-day figure at all, a plain number is ticked so that the question about it is asked.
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

    // What ticking these would do to a day. Returns { apply, problem }.
    function plan() {
      const chosen = items.filter(i => i.on);
      const extras = [];
      if (manual.input.value.trim()) extras.push({ kind: manualKind.input.value, text: manual.input.value, unit: 'kcal', typed: true });
      const all = [...chosen, ...extras];
      if (result.range && !all.length) return { problem: 'Pick a number only if you are sure it is for one day.' };
      if (!scope) return { problem: 'Say whether this shows your whole day or one workout.' };
      if (!all.length) return { problem: items.length ? 'Tick the number you want to add.' : 'Type the calories and choose what they are.' };
      if (scope === 'day' && all.some(i => i.parsed === 'plain' && !i.kind)) return { problem: PLAIN_QUESTION };
      if (all.some(i => !i.kind)) return { problem: 'Choose what each ticked number is.' };
      if (all.some(i => !i.unit)) return { problem: 'Choose calories or kJ for each ticked number.' };
      if (all.some(i => amount(i) === null)) return { problem: 'Each ticked number needs a value, digits only.' };
      const burn = {}, workouts = [];
      const now = Date.now();
      for (const it of all) {
        const v = { v: amount(it), src: it.typed ? 'typed' : 'image', edited: !it.typed && it.text !== fmtValue(it.r.value), t: now };
        if (scope === 'workout') {
          if (it.kind === 'resting') return { problem: "Resting calories belong to a whole day, not a workout." };
          workouts.push({ id: newId(), name: 'Workout', kind: it.kind === 'workout' ? 'plain' : it.kind, extra: false, ...v });
        } else if (it.kind === 'workout') {
          workouts.push({ id: newId(), name: 'Workout', kind: 'plain', extra: false, ...v });
        } else {
          if (burn[it.kind]) return { problem: `Tick only one ${it.kind} number.` };
          burn[it.kind] = v;
        }
      }
      if (scope === 'workout' && workouts.length > 1) return { problem: 'Tick only one number for the workout.' };
      const rest = typedNumber(resting.input.value);
      if (scope === 'day' && burn.total && !burn.resting && !burn.active && rest !== null) {
        if (Number.isNaN(rest) || rest > 100000) return { problem: 'Resting calories needs digits only.' };
        burn.resting = { v: Math.round(rest), src: 'typed', edited: false, t: now };
      }
      const apply = day => {
        if (Object.keys(burn).length) day.burn = mergeBurn(day.burn, burn);
        day.workouts.push(...workouts);
        day.images = [...(day.images || []), hash].slice(-50);
      };
      return { apply, burn, workouts };
    }

    // The preview shows the part with the numbers; the whole picture is one tap away.
    const whole = { x0: 0, y0: 0, x1: size.w, y1: size.h };
    // With nothing read, the other numbers on the picture show where to look.
    const near = (items.length ? items.flatMap(i => [i.r.box, i.r.labelBox]) : others.map(o => o.box)).filter(Boolean);
    const around = () => {
      if (!near.length) return whole;
      const b = near.reduce(union), pad = Math.max(size.w * 0.04, (b.y1 - b.y0) * 0.25);
      return { x0: 0, y0: Math.max(0, b.y0 - pad), x1: size.w, y1: Math.min(size.h, b.y1 + pad) };
    };
    const part = around();
    let view = part, expanded = false;
    const thumb = h('div', { class: 'thumb' });
    const picture = new Image();
    picture.alt = 'Your screenshot, with the numbers that were read outlined';
    thumb.append(picture);
    const boxes = h('div', { class: 'boxes' });
    thumb.append(boxes);
    const zoomButton = h('button', { class: 'btn small quiet', type: 'button', onclick: () => { expanded = !expanded; view = expanded ? whole : part; showView(); } });
    const showView = () => {
      picture.src = shrink(img, view);
      thumb.classList.toggle('all', expanded);
      zoomButton.textContent = expanded ? 'Show less' : 'Show the whole image';
      drawBoxes();
    };
    const drawBoxes = () => clear(boxes, items.map((it, i) => {
      if (!it.r.box) return null;
      const b = it.r.labelBox ? union(it.r.box, it.r.labelBox) : it.r.box, el = h('span', { class: 'mark' + (it.on ? ' on' : '') }, h('b', null, i + 1));
      const vw = view.x1 - view.x0, vh = view.y1 - view.y0;
      if (b.y1 <= view.y0 || b.y0 >= view.y1) return null;
      Object.assign(el.style, { left: ((b.x0 - view.x0) / vw * 100) + '%', top: ((b.y0 - view.y0) / vh * 100) + '%', width: ((b.x1 - b.x0) / vw * 100) + '%', height: ((b.y1 - b.y0) / vh * 100) + '%' });
      return el;
    }));

    const list = h('ol', { class: 'found' });
    const otherBox = h('div');
    const scopeBox = h('fieldset', { class: 'scope' });
    const dayBox = h('div', { class: 'daybox' });
    const summary = h('div', { class: 'summary', 'aria-live': 'polite' });
    const totalBox = h('div', { class: 'note' }, h('p', null, TOTAL_NOTE), resting.el);
    const addButton = h('button', { class: 'btn primary', type: 'button', onclick: commit }, 'Add');

    function card(it, index) {
      const r = it.r;
      const on = h('input', { type: 'checkbox', checked: it.on, 'aria-label': `Add number ${index + 1}` });
      on.addEventListener('change', () => {
        it.on = on.checked;
        it.touched = true;
        // A workout has one calorie figure, and a day has one of each kind: ticking one unticks its rival.
        if (it.on) for (const o of items) if (o !== it && o.on && (scope === 'workout' || (it.kind && o.kind === it.kind && it.kind !== 'workout'))) { o.on = false; o.touched = true; }
        renderList();
      });
      const value = numberField(`Number ${index + 1}`, { value: it.text });
      value.input.addEventListener('input', () => { it.text = value.input.value; refresh(); });
      const kind = field('What it is', { options: KINDS, value: it.kind || '' });
      kind.input.addEventListener('change', () => { it.kind = kind.input.value; it.chosen = true; it.on = !!it.kind; it.touched = true; renderList(); });
      const answer = (value, text) => h('button', { class: 'btn small', type: 'button', onclick: () => { it.kind = value; it.chosen = true; it.on = true; it.touched = true; renderList(); } }, text);
      const unit = field('Unit', { options: [...(it.r.unit ? [] : [['', 'Choose']]), ['kcal', 'cal'], ['kJ', 'kJ']], value: it.unit });
      unit.input.addEventListener('change', () => { it.unit = unit.input.value; renderList(); });
      const crop = r.box ? h('img', { class: 'crop', src: evidenceCrop(img, r.labelBox ? union(r.box, r.labelBox) : r.box), alt: `Number ${index + 1} as it looks on your image` }) : null;
      const clearRead = r.status === 'clear';
      return h('li', { class: 'reading' + (it.on ? ' on' : '') },
        h('div', { class: 'reading-head' }, h('label', { class: 'check' }, on, h('b', null, `${index + 1}`), 'Add this'), status(clearRead)),
        crop,
        h('div', { class: 'cols' }, value.el, unit.el),
        kind.el,
        !clearRead && r.alternatives.length ? h('div', { class: 'alts' }, h('span', null, 'It could also be'),
          r.alternatives.filter(a => !Number.isNaN(a)).slice(0, 4).map(a => h('button', { class: 'btn small', type: 'button', onclick: () => { it.text = fmtValue(a); renderList(); } }, fmtValue(a)))) : null,
        !clearRead && r.why ? h('p', { class: 'hint' }, r.why.replace(/^./, c => c.toUpperCase()) + '.') : null,
        scope === 'day' && it.parsed === 'plain' && !it.kind && it.on
          ? h('div', { class: 'question' }, h('p', { class: 'ask' }, PLAIN_QUESTION), h('div', { class: 'actions' }, answer('active', 'Active calories'), answer('total', 'Everything I burned'))) : null,
        r.kindUnsure && it.kind === r.kind ? h('p', { class: 'ask' }, `Check what this is: ${r.kindUnsure}.`) : null,
        it.unit === 'kJ' && amount(it) !== null ? h('p', { class: 'hint num' }, `${it.text} kJ ÷ 4.184 = ${fmt(amount(it))} cal`) : null,
        h('div', { class: 'actions end' }, h('button', { class: 'link', type: 'button', onclick: () => { items.splice(items.indexOf(it), 1); renderList(); } }, 'Remove')));
    }

    function renderList() {
      clear(list, items.map(card));
      clear(otherBox, others.length ? h('details', { class: 'others', open: !items.length }, h('summary', null, `Other numbers on the image (${others.length})`),
        h('ul', null, others.map(o => h('li', null,
          o.box ? h('img', { class: 'crop', src: evidenceCrop(img, o.box, 200), alt: 'Number on your image' }) : null,
          h('span', { class: 'num' }, fmtValue(o.value)),
          h('button', { class: 'btn small', type: 'button', onclick: () => {
            others = others.filter(x => x !== o);
            items.push({ r: o, kind: '', parsed: null, text: fmtValue(o.value), unit: o.unit || '', on: true, touched: true });
            renderList();
          } }, 'Use this'))))) : null);
      refresh();
    }

    function renderScope() {
      const radio = (value, text) => {
        const input = h('input', { type: 'radio', name: 'scope', value, checked: scope === value });
        input.addEventListener('change', () => { scope = value; touchedScope = true; for (const it of items) { it.touched = false; if (it.parsed === 'plain' && !it.chosen) it.kind = scope === 'workout' ? 'workout' : ''; } preselect(); renderScope(); renderList(); });
        return h('label', { class: 'choice' }, input, text);
      };
      const big = !scope && !touchedScope && result.scopeWhy === BIG_WORKOUT_QUESTION;
      clear(scopeBox, h('legend', null, 'This shows'),
        h('div', { class: 'choices' }, radio('day', 'My whole day'), radio('workout', 'One workout')),
        h('p', { class: big ? 'ask' : 'hint' }, big ? BIG_WORKOUT_QUESTION
          : touchedScope ? 'Your choice.'
            : result.scope ? `Picked ${result.scopeWhy}.` : 'The image does not make this clear, so please choose.'));
    }

    function renderDay() {
      const key = dateKey();
      const fromImage = result.date && key === result.date;
      clear(dayBox,
        h('div', { class: 'field' }, h('label', { for: dayInput.id }, 'Day'), dayInput),
        h('p', { class: 'hint' }, fromImage ? `Found on the image ("${result.dateWhy}").`
          : result.date && result.dateUnsure ? `The image says "${result.dateWhy}", which may be when a message arrived, so the day you have open is used.`
            : result.date ? `The image says ${shortDate(result.date)} ("${result.dateWhy}"). You changed the day.`
              : `${result.range ? 'No single date was found on the image.' : 'No date found on the image.'} ${dayInput.value === app.sel ? 'This is the day you have open.' : 'You chose this day.'}`),
        result.date && result.dateUnsure && key !== result.date
          ? h('button', { class: 'btn small', type: 'button', onclick: () => { dayInput.value = result.date; refresh(); } }, `Use ${shortDate(result.date)}`) : null,
        key && key !== app.sel ? h('p', { class: 'ask' }, `This is not the day you were looking at. It will go on ${shortDate(key)}.`) : null,
        key && app.day(key).images?.includes(hash) ? h('p', { class: 'ask' }, `You've already added this image to ${shortDate(key)}. Adding it again may count it twice.`) : null);
    }
    dayInput.addEventListener('change', () => refresh());

    function refresh() {
      drawBoxes();
      list.querySelectorAll('.reading').forEach((li, i) => li.classList.toggle('on', !!items[i]?.on));
      renderDay();
      const key = dateKey();
      const p = plan();
      const onlyTotal = scope === 'day' && items.some(i => i.on && i.kind === 'total') && !items.some(i => i.on && (i.kind === 'active' || i.kind === 'resting'))
        && !(key && (app.day(key).burn?.resting || app.day(key).burn?.active));
      totalBox.hidden = !onlyTotal;
      addButton.textContent = key ? `Add to ${shortDate(key)}` : 'Add';
      addButton.disabled = !!p.problem || !key;
      const doubts = items.filter(i => i.on && i.r.status !== 'clear' && i.text === fmtValue(i.r.value)).length;
      if (p.problem || !key) { clear(summary, h('p', { class: 'hint' }, key ? p.problem : 'Choose a day, today or earlier.')); return; }
      const after = cleanDay(app.day(key));
      p.apply(after);
      const s = summarize(after, app.state.settings);
      if (s.burned === null) {
        const lines = [];
        if (s.dayTotal !== null) {
          const gap = Math.abs(s.balance);
          lines.push(h('p', { class: 'live num' }, `You burned ${fmt(s.dayTotal)} in total and have eaten ${fmt(s.eaten)}. `,
            s.balance === 0 ? "That's the same." : `That's ${fmt(gap)} more ${s.balance < 0 ? 'burned than eaten' : 'eaten than burned'}.`));
        }
        if (s.left !== null) lines.push(h('p', { class: 'hint num' }, s.left >= 0 ? `What you can eat stays at ${fmt(s.left)}.` : `You stay ${fmt(-s.left)} over your goal.`));
        else lines.push(h('p', { class: 'hint' }, 'This does not change what you can eat.'));
        if (doubts) lines.push(doubtLine(doubts));
        clear(summary, lines);
        return;
      }
      clear(summary,
        h('p', { class: 'live num' }, `${fmt(s.eaten)} eaten − ${fmt(s.counted)} burned = ${fmt(s.net)} net.`,
          s.left === null ? '' : s.left >= 0 ? ` ${fmt(s.left)} left.` : ` ${fmt(-s.left)} over.`),
        s.count !== 1 ? h('p', { class: 'hint' }, `${fmt(s.burned)} burned, counted at ${s.count * 100}%: ${fmt(s.counted)}.`) : null,
        p.workouts.length && calcActive(after) ? h('p', { class: 'hint' }, 'The workout is already inside your whole-day number, so it is not added again.') : null,
        doubts ? doubtLine(doubts) : null);
    }
    const doubtLine = n => h('p', { class: 'ask' }, `${n} ticked ${n === 1 ? 'number needs' : 'numbers need'} a double-check against its picture.`);
    const calcActive = day => summarize(day, app.state.settings).dayActive !== null;

    function commit() {
      const p = plan(), key = dateKey();
      if (p.problem || !key) return;
      app.update(key, p.apply);
      app.go(key);
      next(`Added to ${shortDate(key)}`);
    }

    resting.input.addEventListener('input', () => refresh());
    manual.input.addEventListener('input', () => refresh());
    manualKind.input.addEventListener('change', () => refresh());

    preselect();
    const nothing = !result.readings.length;
    clear(body,
      total > 1 ? h('p', { class: 'hint' }, `Image ${total - queue.length} of ${total}`) : null,
      result.range ? h('p', { class: 'ask big-ask', role: 'alert' }, 'This looks like a weekly or monthly view. Use a screenshot of a single day.') : null,
      nothing ? h('p', { class: 'ask big-ask', role: 'alert' }, 'No calorie number found on this image.') : null,
      thumb,
      (part.y0 === 0 && part.y1 === size.h) && !nothing ? null : h('div', { class: 'actions' }, zoomButton),
      nothing ? [manual.el, manualKind.el] : null,
      list, otherBox, scopeBox, dayBox, totalBox,
      h('div', { class: 'actions end' }, h('button', { class: 'btn quiet', type: 'button', onclick: () => (queue.length ? next() : start()) }, queue.length ? 'Skip this image' : 'Use another image')),
      // the calculation and the Add button stay in sight
      h('div', { class: 'footer' }, summary, addButton));
    showView();
    renderScope();
    renderList();
    dialog.scrollTop = 0;
  }

  function shrink(img, view) {
    const w = view.x1 - view.x0, height = view.y1 - view.y0;
    const k = Math.min(1, 900 / Math.max(w, height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(height * k));
    c.getContext('2d').drawImage(img, view.x0, view.y0, w, height, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }

  return {
    open(files) {
      stop();
      queue = [];
      start();
      openDialog(dialog);
      if (files?.length) add(files);
    },
  };
}
