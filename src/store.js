// The saved log. Everything that comes in (from storage or a backup file) is cleaned here.
import { isKey } from './dates.js';
import { APP_NAME } from './name.js';
import { GOAL_MIN, GOAL_MAX, lineKcal, dayActive } from './calc.js';

export const STORAGE_KEY = 'calorie-tracker-2';
// What marks a file as a backup. Fixed, whatever the app is called.
export const BACKUP_FORMAT = 'calorie-log-backup';
const OLD_APP = 'Calorie Tracker'; // version 2 backups say this
export const VERSION = 3;
export const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']];
export const COUNTS = [1, 0.75, 0.5, 0];
const SOURCES = ['usda', 'label', 'off', 'typed'];

export const emptyState = () => ({
  version: VERSION,
  settings: {
    goal: null, goalDays: {}, count: 1, macros: { p: null, c: null, f: null }, health: { burn: false, weight: false },
    units: { weight: 'lb', height: 'ft' }, lastBackup: null, seenFirstRun: false,
  },
  days: {}, weights: {}, meals: [],
});
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
// A number, or null when it is missing or not usable. Never turns "nothing" into 0.
export function numOrNull(x, max = 100000) {
  if (x === null || x === undefined || x === '' || typeof x === 'boolean') return null;
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}
const text = (x, max) => (typeof x === 'string' ? x : '').slice(0, max);

function cleanFood(f) {
  if (!isObj(f)) return null;
  const kcal = numOrNull(f.kcal), qty = numOrNull(f.qty, 10000);
  if (kcal === null || qty === null || qty === 0) return null;
  return {
    id: text(f.id, 40) || newId(),
    meal: MEALS.some(m => m[0] === f.meal) ? f.meal : 'snacks',
    name: text(f.name, 200) || 'Food',
    serving: text(f.serving, 100),
    qty, kcal,
    p: numOrNull(f.p), c: numOrNull(f.c), f: numOrNull(f.f),
    src: { type: SOURCES.includes(f.src?.type) ? f.src.type : 'typed', ref: text(f.src?.ref, 60) },
    t: numOrNull(f.t, 1e15) ?? 0,
  };
}
const burnSource = s => (s === 'image' || s === 'health' ? s : 'typed');
function cleanVal(v) {
  if (!isObj(v)) return null;
  const n = numOrNull(v.v);
  if (n === null) return null;
  return { v: Math.round(n), src: burnSource(v.src), edited: !!v.edited, t: numOrNull(v.t, 1e15) ?? 0 };
}
function cleanWorkout(w) {
  if (!isObj(w)) return null;
  const n = numOrNull(w.v);
  if (n === null) return null;
  return {
    id: text(w.id, 40) || newId(), name: text(w.name, 80) || 'Workout', v: Math.round(n),
    kind: ['active', 'total', 'plain'].includes(w.kind) ? w.kind : 'plain',
    src: burnSource(w.src), edited: !!w.edited, t: numOrNull(w.t, 1e15) ?? 0, extra: !!w.extra,
  };
}
export function cleanDay(d) {
  const burnRaw = isObj(d?.burn) ? d.burn : null;
  const burn = burnRaw ? { active: cleanVal(burnRaw.active), resting: cleanVal(burnRaw.resting), total: cleanVal(burnRaw.total) } : null;
  const day = {
    foods: (Array.isArray(d?.foods) ? d.foods : []).map(cleanFood).filter(Boolean),
    burn: burn && (burn.active || burn.resting || burn.total) ? burn : null,
    workouts: (Array.isArray(d?.workouts) ? d.workouts : []).map(cleanWorkout).filter(Boolean),
  };
  // Fingerprints of images already added to this day, to warn about doubles.
  const images = (Array.isArray(d?.images) ? d.images : []).filter(x => typeof x === 'string').map(x => x.slice(0, 80)).slice(-50);
  if (images.length) day.images = images;
  // Apple Health entries the person deleted, so that they are not brought back.
  const skip = (Array.isArray(d?.skip) ? d.skip : []).filter(x => typeof x === 'string').map(x => x.slice(0, 80)).slice(-50);
  if (skip.length) day.skip = skip;
  return day;
}
export const isEmptyDay = d => !d.foods.length && !d.burn && !d.workouts.length;

function cleanWeight(w) {
  if (!isObj(w)) return null;
  const kg = numOrNull(w.kg, 500);
  if (kg === null || kg < 20) return null;
  return { kg, src: w.src === 'health' ? 'health' : 'typed', t: numOrNull(w.t, 1e15) ?? 0 };
}
function cleanMeal(m) {
  if (!isObj(m) || !Array.isArray(m.foods)) return null;
  const foods = m.foods.map(f => cleanFood(isObj(f) ? { ...f, id: 'x', meal: 'snacks' } : f)).filter(Boolean)
    .map(({ name, serving, qty, kcal, p, c, f, src }) => ({ name, serving, qty, kcal, p, c, f, src }));
  if (!foods.length) return null;
  return { id: text(m.id, 40) || newId(), name: text(m.name, 80) || 'Meal', foods };
}

export function cleanState(raw) {
  const out = emptyState();
  if (!isObj(raw)) return out;
  const s = isObj(raw.settings) ? raw.settings : {};
  const goal = numOrNull(s.goal);
  const isGoal = n => n !== null && Number.isInteger(n) && n >= GOAL_MIN && n <= GOAL_MAX;
  if (isGoal(goal)) out.settings.goal = goal;
  // Weekday goals only mean something beside a normal goal.
  if (out.settings.goal !== null) {
    for (let d = 0; d < 7; d++) { const n = numOrNull(s.goalDays?.[d]); if (isGoal(n)) out.settings.goalDays[d] = n; }
  }
  if (COUNTS.includes(s.count)) out.settings.count = s.count;
  for (const k of ['p', 'c', 'f']) {
    const g = numOrNull(s.macros?.[k], 2000);
    if (g !== null && g > 0) out.settings.macros[k] = Math.round(g);
  }
  out.settings.health = { burn: s.health?.burn === true, weight: s.health?.weight === true };
  if (s.units?.weight === 'kg') out.settings.units.weight = 'kg';
  if (s.units?.height === 'cm') out.settings.units.height = 'cm';
  if (typeof s.lastBackup === 'string' && !Number.isNaN(Date.parse(s.lastBackup))) out.settings.lastBackup = s.lastBackup;
  for (const [k, d] of Object.entries(isObj(raw.days) ? raw.days : {})) {
    if (!isKey(k)) continue;
    const day = cleanDay(d);
    if (!isEmptyDay(day) || day.images || day.skip) out.days[k] = day;
  }
  for (const [k, w] of Object.entries(isObj(raw.weights) ? raw.weights : {})) {
    const clean = isKey(k) ? cleanWeight(w) : null;
    if (clean) out.weights[k] = clean;
  }
  out.meals = (Array.isArray(raw.meals) ? raw.meals : []).map(cleanMeal).filter(Boolean).slice(0, 100);
  // A version 2 log with anything in it has already been set up: don't ask again.
  out.settings.seenFirstRun = s.seenFirstRun === true || (raw.version === 2 && (out.settings.goal !== null || Object.keys(out.days).length > 0));
  return out;
}

// The saved text as it came from the phone or the browser.
export function parseState(raw) {
  if (!raw) return { state: emptyState(), fresh: true };
  try {
    const data = JSON.parse(raw);
    if (!isObj(data) || !isObj(data.days)) return { state: emptyState(), damaged: true };
    return { state: cleanState(data) };
  } catch { return { state: emptyState(), damaged: true }; }
}

export function loadState(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    // Writing straight back proves saving works (some private windows read but refuse to write).
    storage.setItem(STORAGE_KEY + '-test', '1');
    storage.removeItem(STORAGE_KEY + '-test');
    if (!raw) return { state: emptyState(), ok: true };
    try { return { state: cleanState(JSON.parse(raw)), ok: true }; }
    catch {
      storage.setItem(STORAGE_KEY + '-damaged', raw);
      return { state: emptyState(), ok: true, damaged: true };
    }
  } catch { return { state: emptyState(), ok: false }; }
}
export function saveState(storage, state) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

export function makeBackup(state, now = new Date()) {
  const { settings, days, weights, meals } = state;
  return JSON.stringify({ format: BACKUP_FORMAT, app: APP_NAME, version: VERSION, savedAt: now.toISOString(), settings, days, weights, meals }, null, 1);
}
const NOT_A_BACKUP = `That file isn't ${/^[aeiou]/i.test(APP_NAME) ? 'an' : 'a'} ${APP_NAME} backup. Choose the file you saved with Save a backup.`;
export function readBackup(textIn) {
  let raw;
  try { raw = JSON.parse(textIn); } catch { return { ok: false, message: NOT_A_BACKUP }; }
  const known = isObj(raw) && ((raw.format === BACKUP_FORMAT && raw.version === VERSION) || (raw.app === OLD_APP && raw.version === 2));
  if (!known || !isObj(raw.days)) return { ok: false, message: NOT_A_BACKUP };
  const state = cleanState(raw);
  return { ok: true, state, dayCount: Object.keys(state.days).length, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : null };
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const csvCell = v => {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function makeCsv(state) {
  const rows = [['date', 'type', 'meal or kind', 'name', 'serving', 'servings', 'calories', 'protein g', 'carbs g', 'fat g', 'source']];
  const g = (x, q) => (x === null ? null : Math.round(x * q * 10) / 10);
  for (const date of Object.keys(state.days).sort()) {
    const day = state.days[date];
    for (const f of day.foods) rows.push([date, 'food', f.meal, f.name, f.serving, f.qty, lineKcal(f), g(f.p, f.qty), g(f.c, f.qty), g(f.f, f.qty), f.src.type]);
    for (const k of ['active', 'resting', 'total']) {
      const v = day.burn?.[k];
      if (v) rows.push([date, 'burned, whole day', k, '', '', null, v.v, null, null, null, v.src + (v.edited ? ', edited' : '')]);
    }
    const counted = dayActive(day.burn) !== null;
    for (const w of day.workouts) rows.push([date, counted && !w.extra ? 'workout (inside whole day)' : 'workout', w.kind, w.name, '', null, w.v, null, null, null, w.src + (w.edited ? ', edited' : '')]);
  }
  for (const date of Object.keys(state.weights || {}).sort()) {
    const w = state.weights[date];
    rows.push([date, 'weight', 'kg', '', '', null, null, null, null, null, w.src, Math.round(w.kg * 100) / 100]);
  }
  // Weekday goals have no date: the normal goal and each day's own number, when any differ.
  const own = Object.entries(state.settings?.goalDays || {});
  if (own.length) {
    for (const [name, n] of [['every other day', state.settings.goal], ...own.map(([d, n]) => [WEEKDAYS[d], n])]) rows.push(['', 'goal', name, '', '', null, n, null, null, null, '']);
  }
  rows[0].push('weight kg');
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

