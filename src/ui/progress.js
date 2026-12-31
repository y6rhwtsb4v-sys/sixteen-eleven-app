// The last seven days, weight, and what you really burn.
import { h, fmt, typedNumber, plural } from './dom.js';
import { row, bigKey, numberField, field, tabs, textButton, choices } from './parts.js';
import { openSheet } from './sheet.js';
import { trend, realBurn, ESTIMATE_NOTE } from './logic.js';
import * as calc from '../calc.js';
import { todayKey, shift, shortDate, weekdayShort, longDate, isKey } from '../dates.js';
import { native, haptic } from '../native.js';
import { toast } from './toast.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
export const weightText = (kg, unit) => `${calc.fromKg(kg, unit).toLocaleString('en-US', { maximumFractionDigits: 1 })} ${unit}`;

// Dots are weigh-ins; the line is the average of the last seven.
function chart(points, unit, from, to) {
  const W = 357, H = 128, pad = 8;
  const values = points.flatMap(p => [p.kg, p.trend]);
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi - lo < 1) { const mid = (hi + lo) / 2; lo = mid - 0.5; hi = mid + 0.5; }
  const day = k => Date.parse(k + 'T12:00:00Z') / 864e5;
  const x = k => pad + (W - 2 * pad) * (day(k) - day(from)) / Math.max(1, day(to) - day(from));
  const y = kg => pad + (H - 2 * pad) * (hi - kg) / (hi - lo);
  const first = points[0], last = points[points.length - 1];
  const label = `Weight from ${weightText(first.kg, unit)} on ${shortDate(first.day)} to ${weightText(last.kg, unit)} on ${shortDate(last.day)}. Seven weigh-in average now ${weightText(last.trend, unit)}.`;
  return h('figure', { class: 'chart' },
    h('div', { class: 'axis' }, h('span', null, weightText(hi, unit))),
    s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
      s('path', { class: 'trend', d: points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.trend).toFixed(1)}`).join('') }),
      ...points.map(p => s('circle', { cx: x(p.day).toFixed(1), cy: y(p.kg).toFixed(1), r: 3.2 }))),
    h('div', { class: 'axis' }, h('span', null, weightText(lo, unit))),
    h('div', { class: 'axis dates' }, h('span', null, shortDate(from)), h('span', null, shortDate(to))));
}

function weekRows(app, go) {
  const goal = app.state.settings.goal;
  const w = calc.week(app.state.days, app.state.settings, todayKey());
  const top = Math.max(goal || 0, ...w.rows.map(r => r.goal || 0), ...w.rows.map(r => r.solid + r.off), 1) * 1.1;
  const pct = v => (v / top * 100).toFixed(2) + '%';
  const rows = w.rows.map(r => {
    let middle;
    if (!r.logged) middle = h('span', { class: 'none' }, 'Nothing logged');
    else {
      const solid = h('i', { class: r.over ? 'over' : '' }), off = h('u');
      solid.style.width = pct(r.solid);
      off.style.width = pct(r.off);
      const line = r.goal ? h('b') : null;
      if (line) line.style.left = pct(r.goal);
      middle = h('span', { class: 'days-bar', 'aria-hidden': 'true' }, solid, off, line);
    }
    const said = r.logged ? `${longDate(r.key)}: ${fmt(r.net)} counted${r.off ? `, ${fmt(r.off)} burned off` : ''}${r.over ? ', over goal' : ''}` : `${longDate(r.key)}: nothing logged`;
    return h('button', { class: 'weekday' + (r.key === todayKey() ? ' today' : ''), type: 'button', 'aria-label': said, onclick: () => go(r.key) },
      h('span', { class: 'd' }, weekdayShort(r.key)), middle, h('span', { class: 'k' }, r.logged ? fmt(r.net) : ''));
  });
  const out = [...rows];
  if (w.logged) {
    out.push(h('p', { class: 'note' }, `Solid is what counted after burning. Striped was burned off.${goal ? ' The line is your goal.' : ''}`));
    const span = w.logged === 1 ? 'the day you logged' : `the ${w.logged} days you logged`;
    out.push(h('p', { class: 'para strong' }, w.left === null ? `${fmt(w.average)} a day on average over ${span}.`
      : `${fmt(Math.abs(w.left))} ${w.left >= 0 ? 'left over' : 'over across'} ${span}, ${fmt(w.average)} a day on average.`));
  }
  return out;
}

export function createProgress(app) {
  async function syncWeights() {
    if (!app.state.settings.health.weight) return false;
    let got;
    try { got = await native.healthWeights({ from: shift(todayKey(), -365), to: todayKey() }); } catch { return false; }
    let changed = false;
    for (const w of (got.weights || []).slice().sort((a, b) => a.t - b.t)) {
      if (!isKey(w.day) || !(w.kg >= 20 && w.kg <= 500)) continue;
      const old = app.state.weights[w.day];
      // Typed by the person wins over Health for that day.
      if (old?.src === 'typed' || (old && old.kg === w.kg && old.t === w.t)) continue;
      app.state.weights[w.day] = { kg: w.kg, src: 'health', t: w.t };
      changed = true;
    }
    if (changed) app.commit();
    return changed;
  }

  function logPage(ctx) {
    ctx.title('Log weight');
    let unit = app.state.settings.units.weight;
    const value = numberField('Weight', {});
    const date = field('Day', { type: 'date', value: todayKey(), max: todayKey() });
    const key = bigKey('=', '', save);
    const kg = () => { const n = typedNumber(value.input.value); if (n === null || Number.isNaN(n)) return null; const k = calc.toKg(n, unit); return k >= 20 && k <= 500 ? k : null; };
    function update() {
      const ok = kg() !== null && isKey(date.input.value) && date.input.value <= todayKey();
      key.set(ok ? `Save ${weightText(kg(), unit)}` : 'Save weight', !ok);
    }
    function save() {
      if (kg() === null || !isKey(date.input.value) || date.input.value > todayKey()) return;
      app.state.weights[date.input.value] = { kg: Math.round(kg() * 1000) / 1000, src: 'typed', t: Date.now() };
      app.commit();
      haptic('success');
      ctx.sheet.pop();
    }
    const form = h('form', { novalidate: true }, value.el,
      choices('Unit', [['lb', 'lb'], ['kg', 'kg']], unit, v => { unit = v; app.state.settings.units.weight = v; app.commit(); update(); }, { inline: true }), date.el);
    form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
    form.addEventListener('input', update);
    ctx.body.append(form);
    ctx.foot.append(key);
    update();
    value.input.focus();
  }

  let span = 30;
  function main(ctx) {
    ctx.title('Last 7 days', { done: 'Done' });
    const unit = app.state.settings.units.weight;
    const weights = app.state.weights;
    const go = key => { ctx.sheet.close(); app.go(key); };
    const from = shift(todayKey(), -(span - 1));
    const points = trend(weights).filter(p => p.day >= from && p.day <= todayKey());
    const recent = Object.keys(weights).sort().reverse().slice(0, 5);
    const burn = realBurn(app.state.days, weights, todayKey());

    const weight = [h('h3', { class: 'section' }, 'Weight')];
    if (!recent.length) weight.push(h('p', { class: 'note' }, 'No weigh-ins yet. Log your weight to see its trend.'));
    else {
      weight.push(tabs('How far back', [[30, '30 days'], [90, '90 days']], span, v => { span = v; ctx.sheet.refresh(); }));
      if (points.length > 1) weight.push(chart(points, unit, points[0].day, todayKey()), h('p', { class: 'note' }, 'Dots are weigh-ins. The line is the average of the last seven.'));
      for (const key of recent) {
        weight.push(row({
          title: shortDate(key), sub: weights[key].src === 'health' ? 'From Apple Health' : null, value: weightText(weights[key].kg, unit),
          after: weights[key].src === 'typed' ? textButton('Delete', () => {
            const gone = weights[key];
            delete app.state.weights[key];
            app.commit();
            ctx.sheet.refresh();
            toast('Deleted', { undo: () => { app.state.weights[key] = gone; app.commit(); if (!ctx.sheet.closed) ctx.sheet.refresh(); } });
          }, { 'aria-label': `Delete the weigh-in of ${shortDate(key)}` }) : null,
        }));
      }
    }

    const real = [h('h3', { class: 'section' }, 'What you really burn')];
    if (burn.ok) {
      real.push(h('p', { class: 'range' }, `${fmt(burn.low)} to ${fmt(burn.high)}`), h('p', { class: 'para strong' }, 'calories a day'),
        h('p', { class: 'note' }, `Worked out from ${plural(burn.loggedDays, 'day')} of food and ${plural(burn.weighIns, 'weigh-in')} over ${plural(burn.spanDays, 'day')}: what you ate on average, adjusted by how your weight moved. ${ESTIMATE_NOTE}`));
    } else {
      real.push(h('p', { class: 'para' }, 'Not enough to say yet. It needs:'), h('ul', { class: 'needs' }, burn.missing.map(m => h('li', null, m.text))));
    }

    ctx.body.append(...weekRows(app, go), ...weight, ...real);
    ctx.foot.append(bigKey('+', 'Log weight', () => ctx.sheet.push(logPage)));
  }

  return {
    syncWeights,
    progress() {
      const sheet = openSheet(main, { name: 'progress' });
      // The seven days shown, and the weigh-ins.
      (async () => {
        let changed = await syncWeights();
        for (let i = 0; i < 7; i++) changed = (await app.syncHealth(shift(todayKey(), -i))) || changed;
        if (changed && !sheet.closed && sheet.body.querySelector('.weekday')) sheet.refresh();
      })();
    },
  };
}
