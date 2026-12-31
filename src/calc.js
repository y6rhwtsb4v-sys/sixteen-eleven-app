// Pure calculations. No DOM, no storage. All calorie figures shown to the user are whole numbers.
import { shift } from './dates.js';

export const KJ_PER_KCAL = 4.184;
export const kjToKcal = kj => Math.round(kj / KJ_PER_KCAL);

export const GOAL_MIN = 1200;
export const GOAL_MAX = 10000;
export const GOAL_LOW_MESSAGE = "Goals under 1,200 calories aren't supported here. If you've been told to eat less than that, follow the plan from your doctor.";

export function checkGoal(input) {
  const text = String(input ?? '').replace(/[,\s]/g, '');
  if (!text) return { ok: false, message: 'Type a number of calories.' };
  const n = Number(text);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, message: 'Use a whole number, like 2000.' };
  if (n < GOAL_MIN) return { ok: false, message: GOAL_LOW_MESSAGE };
  if (n > GOAL_MAX) return { ok: false, message: 'Goals above 10,000 calories aren\'t supported.' };
  return { ok: true, value: n };
}

const has = x => x !== null && x !== undefined;
const valueOf = val => (val && Number.isFinite(val.v) ? Math.round(val.v) : null);

// One logged food line. Rounded per line, so the lines on screen add up to the total exactly.
export const lineKcal = f => Math.round(f.kcal * f.qty);
export const eatenOf = foods => (foods || []).reduce((s, f) => s + lineKcal(f), 0);

export function dayActive(burn) {
  if (!burn) return null;
  const a = valueOf(burn.active), t = valueOf(burn.total), r = valueOf(burn.resting);
  if (has(a)) return a;
  return has(t) && has(r) ? Math.max(0, t - r) : null;
}
export function dayTotal(burn) {
  if (!burn) return null;
  const a = valueOf(burn.active), t = valueOf(burn.total), r = valueOf(burn.resting);
  if (has(t)) return t;
  return has(a) && has(r) ? a + r : null;
}

// Workouts that are added on top: all of them, unless a whole-day active figure already contains them.
export function addedWorkouts(day) {
  const list = day?.workouts || [];
  return dayActive(day?.burn) === null ? list : list.filter(w => w.extra);
}

export function burnedFor(day) {
  const active = dayActive(day?.burn);
  const added = addedWorkouts(day);
  if (active === null && added.length === 0) return null;
  return (active ?? 0) + added.reduce((s, w) => s + Math.round(w.v), 0);
}

// The goal of one date: that weekday's own number where one is set (0 is Sunday), else the normal goal.
export function goalFor(settings, key) {
  const normal = settings?.goal ?? null;
  if (normal === null || !key) return normal;
  return settings.goalDays?.[new Date(`${key}T12:00:00`).getDay()] ?? normal;
}

export function summarize(day, settings, key) {
  const foods = day?.foods || [];
  const eaten = eatenOf(foods);
  const burned = burnedFor(day);
  const count = settings?.count ?? 1;
  const counted = Math.round((burned ?? 0) * count);
  const goal = goalFor(settings, key);
  const net = eaten - counted;
  const total = dayTotal(day?.burn);
  return {
    eaten, burned, counted, count, net, goal,
    left: goal === null ? null : goal - net,
    dayActive: dayActive(day?.burn),
    dayTotal: total,
    balance: total === null ? null : eaten - total,
    macros: macrosOf(foods),
  };
}

export function macrosOf(foods) {
  const out = { p: null, c: null, f: null, missing: 0 };
  for (const food of foods || []) {
    if (!has(food.p) || !has(food.c) || !has(food.f)) out.missing++;
    for (const k of ['p', 'c', 'f']) if (has(food[k])) out[k] = (out[k] ?? 0) + food[k] * food.qty;
  }
  return out;
}

// The word beside "Left today". A day without food is never praised, and a finished day is only "under" or "over".
export function dayStatus({ goal, left, net }, foodCount, isToday) {
  if (!foodCount) return { state: 'none', pill: 'No food logged' };
  if (goal === null) return { state: 'none', pill: 'No goal set' };
  if (left < 0) return { state: 'over', pill: 'Over goal' };
  if (!isToday) return { state: 'none', pill: 'Under goal' };
  return net >= goal * 0.9 ? { state: 'warn', pill: 'Close to goal' } : { state: 'good', pill: 'On track' };
}

// Whole percentages that add to 100 (largest remainder).
export function percentages(parts) {
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return parts.map(() => 0);
  const exact = parts.map(p => (p / sum) * 100);
  const out = exact.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  exact.map((e, i) => [e - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { out[i]++; rest--; } });
  return out;
}

// A newer whole-day reading replaces field by field; fields it lacks keep their old value and time.
export function mergeBurn(old, next) {
  const out = { active: old?.active ?? null, resting: old?.resting ?? null, total: old?.total ?? null };
  for (const k of ['active', 'resting', 'total']) if (next?.[k]) out[k] = next[k];
  return out.active || out.resting || out.total ? out : null;
}

// ---------- amounts ----------
const FRACTIONS = { '\u00bd': '1/2', '\u00bc': '1/4', '\u00be': '3/4', '\u2153': '1/3', '\u2154': '2/3' };
// "2", "1.5", "1,5", "1/2", "1 1/2". null when empty, NaN when it isn't an amount.
export function parseAmount(input) {
  let t = String(input ?? '').replace(/[\u00bd\u00bc\u00be\u2153\u2154]/g, c => ' ' + FRACTIONS[c]).replace('\u2044', '/').trim();
  if (!t) return null;
  const mixed = t.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (mixed) return Number(mixed[3]) ? Number(mixed[1] || 0) + Number(mixed[2]) / Number(mixed[3]) : NaN;
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
}

// ---------- meals ----------
export function mealForNow(d = new Date()) {
  const t = d.getHours() + d.getMinutes() / 60;
  return t < 10.5 ? 'breakfast' : t < 15 ? 'lunch' : t >= 17 && t < 21.5 ? 'dinner' : 'snacks';
}
const sameFood = f => `${f.name}|${f.serving}|${f.kcal}`.toLowerCase();
const plain = ({ name, serving, qty, kcal, p, c, f, src }) => ({ name, serving, qty, kcal, p, c, f, src: { ...src } });
export const copyFoods = (foods, meal, newId, t = Date.now()) => foods.map(f => ({ id: newId(), meal, ...plain(f), t }));

export function recentFoods(days, limit = 20) {
  const all = Object.values(days).flatMap(d => d.foods).sort((a, b) => b.t - a.t);
  const seen = new Set(), out = [];
  for (const f of all) {
    if (seen.has(sameFood(f))) continue;
    seen.add(sameFood(f));
    out.push(plain(f));
    if (out.length === limit) break;
  }
  return out;
}

// Foods eaten in this meal on at least two of the last 14 days, and not logged today yet.
export function suggestAgain(days, today, meal, limit = 3) {
  const logged = new Set((days[today]?.foods || []).map(f => f.name.toLowerCase()));
  const seen = new Map();
  for (let i = 1; i <= 14; i++) {
    const key = shift(today, -i);
    const names = new Set();
    for (const f of days[key]?.foods || []) {
      const name = f.name.toLowerCase();
      if (f.meal !== meal || logged.has(name)) continue;
      const hit = seen.get(name) || { food: plain(f), days: 0, last: i };
      if (!names.has(name)) hit.days++;
      names.add(name);
      seen.set(name, hit);
    }
  }
  return [...seen.values()].filter(x => x.days >= 2).sort((a, b) => b.days - a.days || a.last - b.last).slice(0, limit).map(x => x.food);
}

// ---------- the week ----------
// The seven days ending at `end`, newest first. Days with no food are left out of every sum.
export function week(days, settings, end) {
  const rows = Array.from({ length: 7 }, (_, i) => {
    const key = shift(end, -i), day = days[key];
    const s = summarize(day, settings, key);
    const logged = !!day?.foods.length;
    return { key, logged, eaten: s.eaten, net: s.net, solid: Math.max(0, s.net), off: Math.min(s.counted, s.eaten), goal: s.goal, over: s.goal !== null && s.net > s.goal };
  });
  const logged = rows.filter(r => r.logged);
  const sum = logged.reduce((a, r) => a + r.net, 0);
  return {
    rows,
    logged: logged.length,
    average: logged.length ? Math.round(sum / logged.length) : null,
    left: settings.goal !== null && logged.length ? logged.reduce((a, r) => a + r.goal, 0) - sum : null,
  };
}

// ---------- units ----------
export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const toKg = (v, unit) => (unit === 'lb' ? v * KG_PER_LB : v);
export const fromKg = (kg, unit) => (unit === 'lb' ? kg / KG_PER_LB : kg);
