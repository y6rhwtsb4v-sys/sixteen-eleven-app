// The first screen: one question. And "Work it out for me".
import { h, clear, fmt, icon, typedNumber } from './dom.js';
import { bigKey, numberField, choices, textButton } from './parts.js';
import { openSheet } from './sheet.js';
import { setNumber, refit, loadFace, heightFor } from '../number.js';
import { checkGoal, CM_PER_IN, toKg, GOAL_MIN } from '../calc.js';
import { maintenance, resting, ESTIMATE_NOTE, SOURCES } from './logic.js';
import { toast, toastHostChanged } from './toast.js';
import { native } from '../native.js';
import { APP_NAME } from '../name.js';

export function createFirstRun(app) {
  let close = null;

  function use(goal) {
    app.state.settings.goal = goal;
    app.state.settings.seenFirstRun = true;
    app.commit({ animate: false });
  }

  function workItOut(ctx) {
    ctx.title('Work it out');
    const units = app.state.settings.units;
    // Someone who turned Apple Health on is tracking all of it.
    const answers = { sex: null, track: app.state.settings.health.burn ? 'all' : null };
    const age = numberField('Age', { inputmode: 'numeric' });
    const cm = numberField('Height, cm', {});
    const ft = numberField('Height, feet', { inputmode: 'numeric' });
    const inch = numberField('Inches', {});
    const weight = numberField(`Weight, ${units.weight}`, {});
    const heightBox = h('div'), result = h('div', { 'aria-live': 'polite' }), note = h('p', { class: 'note' });
    const key = bigKey('=', '', save);
    let found = null;
    const heightUnit = () => clear(heightBox, units.height === 'cm' ? cm.el : h('div', { class: 'pair' }, ft.el, inch.el));
    function figures() {
      const num = i => { const n = typedNumber(i.input.value); return n === null || Number.isNaN(n) ? null : n; };
      const a = num(age), w = num(weight);
      const tall = units.height === 'cm' ? num(cm) : num(ft) === null ? null : (num(ft) * 12 + (num(inch) ?? 0)) * CM_PER_IN;
      return { sex: answers.sex, age: a, cm: tall, kg: w === null ? null : toKg(w, units.weight) };
    }
    function update() {
      const p = figures();
      found = null;
      if (answers.sex && answers.track && p.age !== null && p.cm !== null && p.kg !== null) found = (answers.track === 'all' ? resting : maintenance)(p);
      clear(result);
      note.textContent = '';
      if (p.age !== null && age.input.value.length > 1 && (p.age < 19 || p.age > 100)) note.textContent = 'These equations are for ages 19 to 100.';
      if (!found) {
        key.set('Use this goal', true);
        if (!note.textContent && answers.sex && answers.track && p.age !== null && p.cm !== null && p.kg !== null) note.textContent = 'Check the height and weight: they are outside what the equations cover.';
        return;
      }
      const num = h('div', { class: 'num', 'aria-hidden': 'true' });
      result.append(h('div', { class: 'reading' }, num, h('p', { class: 'left' }, 'calories a day'), h('p', { class: 'sr' }, `${fmt(found)} calories a day`),
        h('p', { class: 'note' }, answers.track === 'all'
          ? `Calories at rest, by ${SOURCES.resting.name}. Your active calories are added each day.`
          : `${SOURCES.maintenance.name}. Everyday moving is included, so add only workouts.`),
        h('p', { class: 'note' }, `Rounded to the nearest 10, and never below ${fmt(GOAL_MIN)}. ${ESTIMATE_NOTE}`)));
      const draw = () => { if (num.isConnected) setNumber(num, String(found), 0, { height: 90 }); };
      draw();
      loadFace().then(draw);
      key.set(`Use ${fmt(found)} a day`, false);
    }
    function save() {
      if (!found) return;
      use(found);
      ctx.sheet.close();
      close?.();
    }
    const form = h('form', { novalidate: true },
      h('h3', { class: 'from' }, 'Sex'), h('p', { class: 'note' }, 'The equations differ for women and men.'),
      choices('Sex', [['female', 'Female'], ['male', 'Male']], answers.sex, v => { answers.sex = v; update(); }),
      age.el, heightBox,
      choices('Height unit', [['ft', 'ft and in'], ['cm', 'cm']], units.height, v => { units.height = v; app.commit(); heightUnit(); update(); }, { inline: true }),
      weight.el,
      choices('Weight unit', [['lb', 'lb'], ['kg', 'kg']], units.weight, v => { units.weight = v; app.commit(); weight.el.querySelector('label').textContent = `Weight, ${v}`; update(); }, { inline: true }),
      h('h3', { class: 'from' }, 'How will you track what you burn?'),
      choices('How will you track what you burn?', [['all', 'All my active calories, from a watch or phone'], ['workouts', 'Only workouts, or nothing']], answers.track, v => { answers.track = v; update(); }));
    form.addEventListener('submit', ev => ev.preventDefault());
    form.addEventListener('input', update);
    heightUnit();
    ctx.body.append(form, note, result);
    ctx.foot.append(key);
    update();
  }

  // The second screen, only where there is Apple Health to read and it isn't on yet.
  async function watch(dialog, done) {
    let available = false;
    try { available = !!(await native.healthAvailable()).available; } catch { /* no Health here */ }
    if (!available || app.state.settings.health.burn) return done();
    const connect = async () => {
      try { await native.healthRequest({ burn: true, weight: false }); }
      catch { toast("Apple Health couldn't be opened."); return done(); }
      app.state.settings.health.burn = true;
      app.commit();
      done();
      app.syncNow();
    };
    dialog.setAttribute('aria-labelledby', 'watch-title');
    clear(dialog,
      h('div', { class: 'first', tabindex: '-1' }, h('h1', { id: 'watch-title' }, 'Got an Apple Watch?'),
        h('p', { class: 'left' }, `${APP_NAME} can read what it burned from Apple Health and do the subtracting.`),
        h('p', { class: 'small' }, 'It only reads, and it stays on this iPhone.'),
        h('span', { class: 'sp' }),
        h('div', { class: 'ends' }, textButton("I'll type it myself", done))),
      h('div', { class: 'keys' }, bigKey(null, 'Use Apple Health', connect, { paper: true })));
    dialog.querySelector('.first').focus({ preventScroll: true });
  }

  function open() {
    let typed = '';
    const num = h('div', { class: 'num', 'aria-hidden': 'true' });
    const caret = h('div', { class: 'caret', 'aria-hidden': 'true' });
    const stage = h('div', { class: 'stage' }, caret, num);
    const hint = h('p', { class: 'left', 'aria-live': 'polite' });
    const said = h('p', { class: 'sr', 'aria-live': 'polite' });
    const key = bigKey('=', '', () => { const r = checkGoal(typed); if (r.ok) { use(r.value); next(); } }, { paper: true });
    const height = () => heightFor(1, innerHeight) * (innerHeight < 700 ? 0.72 : 1);
    function draw() {
      caret.hidden = !!typed;
      num.hidden = !typed;
      stage.style.minHeight = height() + 'px';
      caret.style.height = height() + 'px';
      if (typed) setNumber(num, typed, 1, { height: height() });
      said.textContent = typed ? `${typed} calories` : '';
      const r = checkGoal(typed);
      hint.textContent = r.ok || !typed || (typed.length < 4 && Number(typed) < GOAL_MIN) ? 'Type your number. You can change it any time.' : r.message;
      key.set(r.ok ? `Use ${fmt(r.value)} a day` : 'Use this goal', !r.ok);
    }
    const press = d => {
      if (d === 'del') typed = typed.slice(0, -1);
      else if (typed.length < 5 && !(typed === '' && d === '0')) typed += d;
      draw();
    };
    const pad = h('div', { class: 'pad', role: 'group', 'aria-label': 'Number pad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map(d => (d === '' ? h('span')
      : h('button', { type: 'button', onclick: () => press(d), 'aria-label': d === 'del' ? 'Delete last figure' : d }, d === 'del' ? icon('erase') : d))));
    const title = h('h1', { id: 'first-title' }, 'How many calories a day?');
    const dialog = h('dialog', { class: 'firstrun', 'aria-labelledby': 'first-title' },
      h('div', { class: 'first', tabindex: '-1' }, title, stage, said, hint, h('span', { class: 'sp' }), pad,
        h('div', { class: 'ends' }, textButton('Work it out for me', () => openSheet(workItOut, { name: 'work' }), { class: 'txt under' }),
          textButton('Skip', () => { app.state.settings.seenFirstRun = true; app.commit(); next(); }))),
      h('div', { class: 'keys' }, key));
    const onKey = ev => {
      if (document.querySelector('dialog.sheet[open]')) return;
      if (/^\d$/.test(ev.key)) press(ev.key);
      else if (ev.key === 'Backspace') press('del');
      else if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') key.click();
    };
    const resize = () => { draw(); refit(num); };
    // The number pad is finished with; on to Apple Health.
    function next() {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', resize);
      watch(dialog, done);
    }
    function done() {
      removeEventListener('keydown', onKey);
      removeEventListener('resize', resize);
      dialog.close();
      dialog.remove();
      close = null;
      toastHostChanged();
    }
    close = next;
    dialog.addEventListener('cancel', ev => ev.preventDefault());
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('.first').focus({ preventScroll: true });
    addEventListener('keydown', onKey);
    addEventListener('resize', resize);
    draw();
    loadFace().then(draw);
  }

  return { firstRun: open, workItOut };
}
