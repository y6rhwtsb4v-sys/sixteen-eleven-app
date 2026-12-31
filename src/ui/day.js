// The one screen: the day's number on its block, the list under it, and the two keys.
import { h, clear, fmt, fmtG, icon } from './dom.js';
import { bigKey, row, plusButton, servingText } from './parts.js';
import { setNumber, refit, shareLeft, loadFace } from '../number.js';
import * as calc from '../calc.js';
import * as store from '../store.js';
import { todayKey, shift, shortDate, longDate, dayTitle, isKey } from '../dates.js';
import { toast } from './toast.js';

const timeOf = t => (t ? new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
export const sourceLine = v => {
  const from = v.src === 'image' ? 'From a screenshot' : v.src === 'health' ? 'From Apple Health' : 'Typed';
  return [from + (v.edited ? ', changed by you' : ''), v.src === 'health' ? '' : timeOf(v.t)].filter(Boolean).join(', ');
};
export const titleOf = key => {
  const days = Math.round((Date.parse(todayKey()) - Date.parse(key)) / 864e5);
  return days < 7 ? dayTitle(key) : shortDate(key);
};

export function createDay(app, screens) {
  // ---------- the block ----------
  const prev = h('button', { class: 'ib', type: 'button', 'aria-label': 'Previous day', onclick: () => app.go(shift(app.sel, -1)) }, icon('left'));
  const next = h('button', { class: 'ib', type: 'button', 'aria-label': 'Next day', onclick: () => app.go(shift(app.sel, 1)) }, icon('right'));
  const dateText = h('span', { 'aria-hidden': 'true' });
  const picker = h('input', { type: 'date', class: 'datepick' });
  picker.addEventListener('change', () => { if (isKey(picker.value)) app.go(picker.value); else picker.value = app.sel; });
  picker.addEventListener('click', () => { try { picker.showPicker(); } catch { /* the phone opens it by itself */ } });
  const top = h('div', { class: 'top' }, prev, h('span', { class: 'date' }, dateText, picker), next, h('span', { class: 'sp' }),
    h('button', { class: 'ib', type: 'button', 'aria-label': 'Progress', onclick: () => screens.progress() }, icon('progress')),
    h('button', { class: 'ib', type: 'button', 'aria-label': 'Settings', onclick: () => screens.settings() }, icon('settings')));
  const num = h('div', { class: 'num', 'aria-hidden': 'true' });
  const spoken = h('h1', { class: 'sr' });
  const caption = h('p', { class: 'left', 'aria-hidden': 'true' });
  const figures = h('div', { class: 'sum' });
  const block = h('header', { class: 'block' }, top, spoken, num, caption, figures);

  const banner = h('div', { class: 'banner', role: 'alert', hidden: true });
  const list = h('div', { class: 'list' });
  const keys = h('nav', { class: 'keys', 'aria-label': 'Add' },
    bigKey('+', 'Food', () => screens.addFood()),
    bigKey('-', 'Burned', () => screens.burned(), { paper: true }));
  const el = h('div', { class: 'day' }, block, banner, list, keys);

  function figure(value, label, onclick, name) {
    const inner = [h('span', { class: 'v' }, value), h('small', null, label)];
    return onclick ? h('button', { type: 'button', onclick, 'aria-label': name }, inner) : h('div', null, inner);
  }

  let shown = null;
  function drawBlock(animate) {
    const key = app.sel, today = key === todayKey();
    const day = app.day(), settings = app.state.settings;
    const s = calc.summarize(day, settings);
    dateText.textContent = titleOf(key);
    picker.value = key;
    picker.max = todayKey();
    picker.setAttribute('aria-label', `Choose a date. Showing ${longDate(key)}`);
    next.disabled = today;

    const over = s.left !== null && s.left < 0;
    // A finished day with no food has nothing to be under or over.
    const blank = !today && !day.foods.length;
    let value, share = 0, label, height;
    if (blank) { value = ''; label = 'Nothing eaten is logged'; }
    else if (s.goal === null) { value = s.eaten; label = 'calories eaten'; height = 110; }
    else {
      value = Math.abs(s.left);
      share = shareLeft(s.left, s.goal, s.counted);
      label = over ? 'calories over goal' : today ? 'calories left' : 'calories under goal';
    }
    block.classList.toggle('over', over && !blank);
    document.documentElement.classList.toggle('over', over && !blank);
    num.hidden = blank;
    caption.textContent = label;
    spoken.textContent = blank ? `${label}, ${titleOf(key)}` : `${fmt(value)} ${label}${today ? ' today' : ''}`;
    const draw = a => setNumber(num, value, share, { animate: a, height: height && Math.min(height, Math.max(52, innerHeight * 0.24)) });
    if (!blank) draw(animate && shown === key);
    shown = key;

    const partly = s.burned !== null && s.count !== 1;
    clear(figures,
      s.goal === null
        ? figure('Set', 'goal', () => screens.goal(), 'Set a daily goal')
        : figure(fmt(s.goal), 'goal', () => screens.goal(), `Goal ${fmt(s.goal)}. Change`),
      figure((s.counted ? '+ ' : '') + fmt(s.counted), partly ? 'burned, as counted' : 'burned', () => screens.burned(), `${fmt(s.counted)} burned${partly ? ' as counted' : ''}. Add burned calories`),
      figure((s.eaten ? '\u2212 ' : '') + fmt(s.eaten), 'eaten'));
  }

  // ---------- the list ----------
  const line = (title, sub, value, onclick, label) => h('button', { class: 'line', type: 'button', onclick, 'aria-label': label },
    h('span', { class: 't' }, title, sub ? h('small', null, sub) : null), h('span', { class: 'k' }, value));

  function mealGroup(id, name, foods) {
    const total = fmt(calc.eatenOf(foods));
    return h('section', { class: 'group', 'aria-label': name },
      h('button', { class: 'line head', type: 'button', onclick: () => screens.mealActions(app.sel, id), 'aria-label': `${name}, ${total} calories. Save as a meal or copy` },
        h('span', { class: 't' }, name), h('span', { class: 'k' }, total)),
      foods.map(f => {
        const kcal = fmt(calc.lineKcal(f));
        return line(f.name, servingText(f), kcal, () => screens.editFood(app.sel, f.id), `${f.name}, ${kcal} calories. Change or delete`);
      }));
  }

  function burnedGroup(day, s) {
    const rows = [];
    const b = day.burn;
    const names = { active: 'Active, whole day', total: 'Total, whole day', resting: 'Resting, whole day' };
    for (const kind of ['active', 'total', 'resting']) {
      const v = b?.[kind];
      if (!v) continue;
      const note = kind === 'active' || s.dayActive === null || b.active ? sourceLine(v) : `${sourceLine(v)}. Used to work out active`;
      rows.push(line(names[kind], note, fmt(v.v), () => screens.editBurn(app.sel, kind), `${names[kind]}, ${fmt(v.v)}. Change or delete`));
    }
    const inside = s.dayActive !== null;
    for (const w of day.workouts) {
      const note = inside ? (w.extra ? 'Counted on top of the whole day' : 'Already in the whole day') : '';
      rows.push(line(w.name, [note, sourceLine(w)].filter(Boolean).join('. '), fmt(w.v), () => screens.editWorkout(app.sel, w.id), `${w.name}, ${fmt(w.v)} burned. Change or delete`));
    }
    if (!rows.length) return null;
    const how = [];
    if (s.dayActive !== null && !b.active) how.push(`Active: ${fmt(b.total.v)} total \u2212 ${fmt(b.resting.v)} resting = ${fmt(s.dayActive)}.`);
    if (s.burned !== null && s.count !== 1) how.push(`${fmt(s.burned)} burned, counted at ${s.count * 100}%: ${fmt(s.counted)}.`);
    return h('section', { class: 'group', 'aria-label': 'Burned' },
      h('div', { class: 'line head' }, h('span', { class: 't' }, 'Burned'), h('span', { class: 'k' }, s.burned === null ? '' : `\u2212 ${fmt(s.counted)}`)),
      rows, how.map(t => h('p', { class: 'note' }, t)));
  }

  function macros(s) {
    const m = s.macros, goals = app.state.settings.macros;
    const parts = [['Protein', 'p'], ['Carbs', 'c'], ['Fat', 'f']].map(([name, k]) => {
      const goal = goals[k], have = m[k];
      const text = have === null ? 'unknown' : goal ? `${fmtG(have)} of ${fmt(goal)} g` : `${fmtG(have)} g`;
      let bar = null;
      if (goal && have !== null) {
        const fill = h('i');
        fill.style.width = Math.min(100, have / goal * 100).toFixed(1) + '%';
        bar = h('span', { class: 'bar', 'aria-hidden': 'true' }, fill);
      }
      return h('div', { class: 'macro' }, h('div', null, h('span', null, name), h('span', { class: 'k' }, text)), bar);
    });
    return h('section', { class: 'group macros', 'aria-label': 'Protein, carbs and fat' }, parts,
      m.missing ? h('p', { class: 'note' }, m.missing === 1 ? 'One food has no full figures for these, so they may be higher.' : `${m.missing} foods have no full figures for these, so they may be higher.`) : null);
  }

  // What was just added from "Log again" stays a moment with its tick.
  let just = null;
  function logAgain() {
    if (app.sel !== todayKey()) return null;
    const meal = calc.mealForNow();
    const again = calc.suggestAgain(app.state.days, app.sel, meal);
    if (just) again.splice(just.at, 0, just.food);
    if (!again.length) return null;
    return h('section', { class: 'group again', 'aria-label': 'Log again' },
      h('h2', null, 'Log again'),
      again.slice(0, 3).map((f, at) => row({
        title: f.name, sub: servingText(f), value: fmt(calc.lineKcal(f)),
        after: plusButton(`Add ${f.name}, ${fmt(calc.lineKcal(f))} calories`, () => {
          just = { food: f, at };
          clearTimeout(justTimer);
          justTimer = setTimeout(() => { just = null; app.render(); }, 1100);
          app.addFoods(meal, [f]);
        }, { ticked: just?.food === f }),
      })));
  }
  let justTimer = null;

  // When the list runs on under the keys, end it half way through a line, so that it shows.
  function showFold() {
    list.style.marginBottom = '';
    if (list.scrollHeight <= list.clientHeight + 1 || list.scrollTop > 0) return;
    const top = list.getBoundingClientRect().top, fold = list.clientHeight;
    let best = null;
    for (const el of list.querySelectorAll('.line, .row, .macro')) {
      const name = el.querySelector('.name, .t, span');
      const r = (name || el).getBoundingClientRect();
      const middle = r.top - top + Math.min(r.height, 22) / 2;
      if (middle <= fold) best = middle; else break;
    }
    if (best !== null && fold - best < 70) list.style.marginBottom = Math.round(fold - best) + 'px';
  }

  function drawList() {
    const day = app.day(), s = calc.summarize(day, app.state.settings);
    const groups = store.MEALS.map(([id, name]) => {
      const foods = day.foods.filter(f => f.meal === id);
      return foods.length ? mealGroup(id, name, foods) : null;
    });
    const burned = burnedGroup(day, s);
    const total = s.dayTotal === null ? null : h('p', { class: 'note total' },
      `Your tracker's whole-day total is ${fmt(s.dayTotal)}. It includes what you burn at rest, so it isn't used in the maths.`);
    clear(list,
      !day.foods.length ? h('p', { class: 'empty' }, app.sel === todayKey() ? 'Nothing eaten yet.' : 'Nothing logged.') : null,
      groups, burned,
      day.foods.length ? macros(s) : null,
      logAgain(), total);
  }

  let shownList = null;
  function render({ animate = true } = {}) {
    drawBlock(animate);
    const top = list.scrollTop;
    drawList();
    list.scrollTop = shownList === app.sel ? top : 0;
    shownList = app.sel;
    showFold();
    banner.hidden = !(app.saveFailed || app.damaged || app.recovered);
    if (app.saveFailed) clear(banner, h('p', null, app.locked ? "Your log couldn't be opened, so nothing will be saved. Close the app and open it again." : "Changes aren't being saved. Free some space on this phone, then add something."));
    else if (app.damaged) clear(banner, h('p', null, "Your saved log couldn't be read, so this one starts empty."),
      h('button', { class: 'txt', type: 'button', onclick: () => screens.saveDamaged() }, 'Save the old file'),
      h('button', { class: 'txt', type: 'button', onclick: () => { app.damaged = null; app.render(); } }, 'Dismiss'));
    else if (app.recovered) clear(banner, h('p', null, "Your latest save couldn't be read, so this is the one before it. Check your last entry."),
      h('button', { class: 'txt', type: 'button', onclick: () => { app.recovered = false; app.render(); } }, 'Dismiss'));
  }

  // Swipe sideways for the day before or after.
  let start = null;
  el.addEventListener('touchstart', ev => { start = ev.touches.length === 1 ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null; }, { passive: true });
  el.addEventListener('touchend', ev => {
    if (!start) return;
    const dx = ev.changedTouches[0].clientX - start.x, dy = ev.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (dx > 0) app.go(shift(app.sel, -1));
    else if (app.sel !== todayKey()) app.go(shift(app.sel, 1));
  });
  addEventListener('resize', () => { refit(num); showFold(); });
  requestAnimationFrame(showFold);
  loadFace().then(() => drawBlock(false));
  return { el, render };
}
