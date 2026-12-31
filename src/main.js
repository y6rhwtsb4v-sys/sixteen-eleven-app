import { $, h, clear, fmt, fmtG, toast, openDialog } from './ui.js';
import * as calc from './calc.js';
import * as store from './store.js';
import { todayKey, shift, longDate, shortDate, weekdayShort, dayTitle } from './dates.js';
import { createFitnessDialog } from './dialog-fitness.js';
import { createFoodDialog } from './dialog-food.js';
import { createEditors } from './dialog-edit.js';
import { createSettings } from './dialog-settings.js';

let storage = null;
try { storage = window.localStorage; } catch { /* blocked */ }
const loaded = store.loadState(storage);

const app = {
  state: loaded.state,
  sel: todayKey(),
  storage: loaded.ok ? storage : null,
  day(key = app.sel) { return app.state.days[key] || { foods: [], burn: null, workouts: [] }; },
  // Change one day and save. `fn` gets the day object to modify.
  update(key, fn) {
    const day = app.state.days[key] || { foods: [], burn: null, workouts: [] };
    fn(day);
    if (store.isEmptyDay(day) && !day.images) delete app.state.days[key];
    else app.state.days[key] = day;
    app.save();
  },
  save() {
    if (!store.saveState(storage, app.state)) showSaveWarning();
    render();
  },
  go(key) { app.sel = key > todayKey() ? todayKey() : key; render(); },
};

function showSaveWarning() {
  $('#save-warning').hidden = false;
}

// ---------- day label ----------
function line(name, value, cls = '', note = null) {
  return h('div', { class: 'line ' + cls }, h('span', { class: 'what' }, name, note ? h('small', null, note) : null), h('span', { class: 'num' }, value));
}

function burnedNote(day) {
  const active = calc.dayActive(day.burn);
  const added = calc.addedWorkouts(day).length;
  const workouts = added === 1 ? '1 workout' : `${added} workouts`;
  if (active === null) return workouts;
  return added ? `active, whole day + ${workouts}` : 'active, whole day';
}

function renderLabel() {
  const day = app.day(), s = calc.summarize(day, app.state.settings);
  const isToday = app.sel === todayKey();
  const { state, pill } = calc.dayStatus(s, day.foods.length, isToday);
  let heading, big;
  if (s.goal === null) {
    heading = 'Net calories';
    big = s.net;
  } else {
    const over = s.left < 0;
    heading = over ? 'Over goal by' : isToday ? 'Left today' : 'Under goal by';
    big = Math.abs(s.left);
    // A finished day with no food has nothing to be under or over.
    if (!isToday && !day.foods.length) { heading = 'Nothing eaten is logged'; big = null; }
  }
  const share = s.goal ? Math.min(1, Math.max(0, s.net / s.goal)) : 0;

  const burnedRows = [];
  if (s.burned === null) burnedRows.push(line('Burned', 'none added', 'muted'));
  else if (s.count === 1) burnedRows.push(line('Burned', '− ' + fmt(s.counted), '', burnedNote(day)));
  else {
    burnedRows.push(line('Burned', fmt(s.burned), '', burnedNote(day)));
    burnedRows.push(line(s.count === 0 ? 'Not counted' : `Counted at ${s.count * 100}%`, '− ' + fmt(s.counted), 'sub'));
  }
  const b = day.burn;
  const how = [];
  if (b && !b.active && b.total && b.resting) how.push(`Active: ${fmt(b.total.v)} total − ${fmt(b.resting.v)} resting = ${fmt(s.dayActive)}`);

  let balance = null;
  if (s.dayTotal !== null) {
    const sum = !b.total ? ` (${fmt(b.active.v)} active + ${fmt(b.resting.v)} resting)` : '';
    const so = isToday ? ' so far' : '';
    const gap = Math.abs(s.balance);
    balance = h('p', { class: 'balance' }, `Your tracker's whole-day total is ${fmt(s.dayTotal)}${sum}. `,
      day.foods.length === 0 ? 'No food is logged for this day.'
        : s.balance === 0 ? `That's the same as you've eaten${so}.`
          : s.balance < 0 ? `That's ${fmt(gap)} more burned than eaten${so}.` : `That's ${fmt(gap)} more eaten than burned${so}.`);
  }

  const m = s.macros;
  const known = ['p', 'c', 'f'].every(k => m[k] !== null);
  const pct = known ? calc.percentages([m.p * 4, m.c * 4, m.f * 9]) : null;
  const macro = (name, k, i) => line(name, m[k] === null ? '—' : `${fmtG(m[k])} g`, 'macro', pct && m.p + m.c + m.f > 0 ? `${pct[i]}% of calories` : null);

  clear($('#label'),
    h('div', { class: 'label-head' },
      h('button', { class: 'nav', type: 'button', 'aria-label': 'Previous day', onclick: () => app.go(shift(app.sel, -1)) }, '←'),
      h('div', { class: 'when' }, h('h1', null, dayTitle(app.sel)), h('p', null, longDate(app.sel)),
        !isToday ? h('button', { class: 'btn small quiet', type: 'button', onclick: () => app.go(todayKey()) }, 'Back to today') : null),
      h('button', { class: 'nav', type: 'button', 'aria-label': 'Next day', disabled: isToday, onclick: () => app.go(shift(app.sel, 1)) }, '→')),
    h('div', { class: 'rule-thick' }),
    h('div', { class: 'head-row' }, h('span', { class: 'eyebrow' }, heading), h('span', { class: 'pill ' + state }, pill)),
    big === null ? null : h('div', { class: 'big num', id: 'big' }, fmt(big)),
    s.goal === null ? h('button', { class: 'btn primary', type: 'button', onclick: () => settings.open() }, 'Set a daily goal')
      : h('div', { class: 'meter ' + state, role: 'img', 'aria-label': `Net is ${Math.round(100 * s.net / s.goal)}% of your goal` }, meterFill(share)),
    h('div', { class: 'rule-mid' }),
    line('Eaten', fmt(s.eaten), 'strong'),
    burnedRows,
    how.map(t => h('p', { class: 'how' }, t)),
    h('div', { class: 'rule-thin' }),
    line('Net', fmt(s.net), 'strong'),
    s.goal === null ? null : h('div', { class: 'line' },
      h('span', { class: 'what' }, 'Goal ', h('button', { class: 'link', type: 'button', onclick: () => settings.open() }, 'Change')),
      h('span', { class: 'num' }, fmt(s.goal))),
    balance ? [h('div', { class: 'rule-thin' }), balance] : null,
    h('div', { class: 'rule-mid' }),
    macro('Protein', 'p', 0), macro('Carbs', 'c', 1), macro('Fat', 'f', 2),
    m.missing ? h('p', { class: 'how' }, m.missing === 1 ? '1 food has no full macro info' : `${m.missing} foods have no full macro info`) : null,
  );
}
function meterFill(share) {
  const i = h('i');
  i.style.width = (share * 100).toFixed(1) + '%';
  return i;
}

// ---------- week ----------
function renderWeek() {
  const today = todayKey();
  const end = app.sel < shift(today, -6) ? app.sel : today;
  const days = Array.from({ length: 7 }, (_, i) => shift(end, i - 6)).map(key => {
    const d = app.day(key), s = calc.summarize(d, app.state.settings);
    return { key, ...s, logged: d.foods.length > 0, off: Math.min(s.counted, s.eaten), solid: Math.max(0, s.net) };
  });
  const goal = app.state.settings.goal;
  const top = Math.max(goal || 0, ...days.map(d => d.eaten), 1) * 1.08;
  const logged = days.filter(d => d.logged);
  const chart = h('div', { class: 'week' }, days.map(d => {
    const col = h('span', { class: 'col' });
    if (d.logged) {
      const solid = h('i', { class: 'solid' + (goal && d.net > goal ? ' over' : '') });
      solid.style.height = (d.solid / top * 100) + '%';
      const off = h('i', { class: 'off' });
      off.style.height = (d.off / top * 100) + '%';
      off.style.bottom = (d.solid / top * 100) + '%';
      col.append(solid, off);
    }
    if (goal) {
      const g = h('b', { class: 'goal' });
      g.style.bottom = (goal / top * 100) + '%';
      col.append(g);
    }
    const what = d.logged ? `eaten ${fmt(d.eaten)}, net ${fmt(d.net)}` : 'no food logged';
    return h('button', { type: 'button', 'aria-current': d.key === app.sel ? 'date' : null, 'aria-label': `${longDate(d.key)}: ${what}`, title: what, onclick: () => app.go(d.key) },
      col, h('span', { class: 'day' }, weekdayShort(d.key)), h('span', { class: 'val num' }, d.logged ? fmt(d.net) : ''));
  }));
  clear($('#week'),
    h('h2', null, end === today ? 'Last 7 days' : `7 days to ${shortDate(end)}`),
    chart,
    h('p', { class: 'week-key' },
      h('span', null, h('i', { class: 'k-solid' }), 'Net'),
      h('span', null, h('i', { class: 'k-off' }), 'Burned off'),
      goal ? h('span', null, h('i', { class: 'k-goal' }), 'Goal') : null),
    h('p', { class: 'hint' }, logged.length
      ? `Average net ${fmt(logged.reduce((a, d) => a + d.net, 0) / logged.length)} over ${logged.length} logged ${logged.length === 1 ? 'day' : 'days'}.`
      : 'No food logged in these days.'));
}

// ---------- burned panel ----------
const KIND_NAMES = { active: 'Active', total: 'Total', resting: 'Resting' };
const readAt = t => (t ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const source = v => (v.src === 'image' ? 'from an image' : 'typed') + (v.edited ? ', edited' : '') + (v.t ? ', ' + readAt(v.t) : '');

function renderBurned() {
  const day = app.day();
  const rows = [];
  for (const k of ['active', 'total', 'resting']) {
    const v = day.burn?.[k];
    if (!v) continue;
    rows.push(h('li', null, h('button', { class: 'row', type: 'button', onclick: () => editors.burn(app.sel, k) },
      h('span', { class: 'what' }, h('span', { class: 'name' }, `${KIND_NAMES[k]}, whole day`), h('span', { class: 'sub' }, source(v))),
      h('span', { class: 'kcal num' }, fmt(v.v)))));
  }
  const inside = calc.dayActive(day.burn) !== null;
  for (const w of day.workouts) {
    const note = inside ? (w.extra ? 'Counted on top of your whole-day number' : 'Already in your whole-day number') : 'Counted';
    rows.push(h('li', null,
      h('button', { class: 'row', type: 'button', onclick: () => editors.workout(app.sel, w.id) },
        h('span', { class: 'what' }, h('span', { class: 'name' }, w.name), h('span', { class: 'sub' }, `${note} · ${source(w)}`)),
        h('span', { class: 'kcal num' }, fmt(w.v))),
      inside ? h('label', { class: 'switch' },
        h('input', { type: 'checkbox', role: 'switch', checked: w.extra, onchange: ev => app.update(app.sel, d => { d.workouts.find(x => x.id === w.id).extra = ev.target.checked; }) }),
        'Count it separately') : null));
  }
  clear($('#burned'),
    h('div', { class: 'panel-head' }, h('h2', null, 'Burned'),
      h('button', { class: 'btn small quiet', type: 'button', onclick: () => editors.newBurn(app.sel) }, 'Type it in')),
    rows.length ? h('ul', { class: 'rows' }, rows) : h('p', { class: 'empty' }, 'Nothing yet. Add a fitness screenshot, or type the number in.'));
}

// ---------- meals ----------
function renderMeals() {
  const foods = app.day().foods;
  clear($('#meals'), store.MEALS.map(([id, name]) => {
    const list = foods.filter(f => f.meal === id);
    return h('section', { class: 'panel', 'aria-label': name },
      h('div', { class: 'panel-head' },
        h('h2', null, name, list.length ? h('span', { class: 'sum num' }, `${fmt(calc.eatenOf(list))} cal`) : null),
        h('button', { class: 'btn small quiet', type: 'button', 'aria-label': `Add food to ${name}`, onclick: () => food.open(id) }, 'Add')),
      list.length ? h('ul', { class: 'rows' }, list.map(f => h('li', null, h('button', { class: 'row', type: 'button', onclick: () => editors.food(app.sel, f.id) },
        h('span', { class: 'what' }, h('span', { class: 'name' }, f.name),
          h('span', { class: 'sub' }, [f.qty !== 1 ? `${fmtG(f.qty)} ×` : '', f.serving].filter(Boolean).join(' '))),
        h('span', { class: 'kcal num' }, fmt(calc.lineKcal(f)))))))
        : h('p', { class: 'empty' }, 'Nothing here yet.'));
  }));
}

function render() {
  renderLabel();
  renderWeek();
  renderBurned();
  renderMeals();
}

const editors = createEditors(app);
const food = createFoodDialog(app);
const fitness = createFitnessDialog(app, editors);
const settings = createSettings(app);

document.querySelectorAll('[data-act="fitness"]').forEach(b => b.addEventListener('click', () => fitness.open()));
document.querySelectorAll('[data-act="food"]').forEach(b => b.addEventListener('click', () => food.open()));
document.querySelectorAll('[data-act="settings"]').forEach(b => b.addEventListener('click', () => settings.open()));

// Paste or drop a picture anywhere.
function takeImages(files) {
  const images = [...(files || [])].filter(f => f.type.startsWith('image/'));
  if (!images.length) return false;
  if ($('#dlg-food').open) return food.take(images[0]);
  if ([...document.querySelectorAll('dialog[open]')].some(d => d.id !== 'dlg-fitness')) return false;
  fitness.open(images);
  return true;
}
document.addEventListener('paste', ev => { if (takeImages(ev.clipboardData?.files)) ev.preventDefault(); });
document.addEventListener('dragover', ev => ev.preventDefault());
document.addEventListener('drop', ev => { ev.preventDefault(); takeImages(ev.dataTransfer?.files); });

// Another tab changed the log.
window.addEventListener('storage', ev => {
  if (ev.key !== store.STORAGE_KEY) return;
  app.state = store.loadState(storage).state;
  render();
});
// Left open overnight: "today" moves on.
let lastToday = todayKey();
document.addEventListener('visibilitychange', () => {
  const now = todayKey();
  if (document.visibilityState === 'visible' && now !== lastToday) {
    if (app.sel === lastToday) app.sel = now;
    lastToday = now;
    render();
  }
});

if (!loaded.ok) showSaveWarning();
if (loaded.damaged) toast('The saved log could not be read, so a new one was started. A copy of the old data was kept.');
render();

// ---------- hosted copy only ----------
if (location.protocol === 'http:' || location.protocol === 'https:') {
  navigator.storage?.persist?.().catch(() => {});
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !installed && !storage?.getItem('calorie-tracker-2-ios-note')) {
    $('#ios-note').hidden = false;
    $('#ios-close').addEventListener('click', () => { $('#ios-note').hidden = true; try { storage.setItem('calorie-tracker-2-ios-note', '1'); } catch { /* fine */ } });
  }
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let asked = false;
    navigator.serviceWorker.register('sw.js').then(reg => {
      const offer = worker => {
        $('#update').hidden = false;
        $('#update-now').addEventListener('click', () => { asked = true; worker.postMessage('skip-waiting'); });
      };
      if (reg.waiting && hadController) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker); });
      });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  }
}
