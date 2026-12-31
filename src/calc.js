// Pure calculations. No DOM, no storage. All calorie figures shown to the user are whole numbers.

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

export function summarize(day, settings) {
  const foods = day?.foods || [];
  const eaten = eatenOf(foods);
  const burned = burnedFor(day);
  const count = settings?.count ?? 1;
  const counted = Math.round((burned ?? 0) * count);
  const goal = settings?.goal ?? null;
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
