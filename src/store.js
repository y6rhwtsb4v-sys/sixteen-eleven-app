// The saved log. Everything that comes in (from storage or a backup file) is cleaned here.
import { isKey } from './dates.js';
import { GOAL_MIN, GOAL_MAX, lineKcal, dayActive } from './calc.js';

export const STORAGE_KEY = 'calorie-tracker-2';
export const APP_NAME = 'Calorie Tracker';
export const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']];
export const COUNTS = [1, 0.75, 0.5, 0];
const SOURCES = ['usda', 'label', 'off', 'typed'];

export const emptyState = () => ({ version: 2, settings: { goal: null, count: 1, lastBackup: null }, days: {} });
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
function cleanVal(v) {
  if (!isObj(v)) return null;
  const n = numOrNull(v.v);
  if (n === null) return null;
  return { v: Math.round(n), src: v.src === 'image' ? 'image' : 'typed', edited: !!v.edited, t: numOrNull(v.t, 1e15) ?? 0 };
}
function cleanWorkout(w) {
  if (!isObj(w)) return null;
  const n = numOrNull(w.v);
  if (n === null) return null;
  return {
    id: text(w.id, 40) || newId(), name: text(w.name, 80) || 'Workout', v: Math.round(n),
    kind: ['active', 'total', 'plain'].includes(w.kind) ? w.kind : 'plain',
    src: w.src === 'image' ? 'image' : 'typed', edited: !!w.edited, t: numOrNull(w.t, 1e15) ?? 0, extra: !!w.extra,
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
  return day;
}
export const isEmptyDay = d => !d.foods.length && !d.burn && !d.workouts.length;

export function cleanState(raw) {
  const out = emptyState();
  if (!isObj(raw)) return out;
  const s = isObj(raw.settings) ? raw.settings : {};
  const goal = numOrNull(s.goal);
  if (goal !== null && Number.isInteger(goal) && goal >= GOAL_MIN && goal <= GOAL_MAX) out.settings.goal = goal;
  if (COUNTS.includes(s.count)) out.settings.count = s.count;
  if (typeof s.lastBackup === 'string' && !Number.isNaN(Date.parse(s.lastBackup))) out.settings.lastBackup = s.lastBackup;
  for (const [k, d] of Object.entries(isObj(raw.days) ? raw.days : {})) {
    if (!isKey(k)) continue;
    const day = cleanDay(d);
    if (!isEmptyDay(day)) out.days[k] = day;
  }
  return out;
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
  return JSON.stringify({ app: APP_NAME, version: 2, savedAt: now.toISOString(), settings: state.settings, days: state.days }, null, 1);
}
export function readBackup(textIn) {
  let raw;
  try { raw = JSON.parse(textIn); } catch { return { ok: false, message: 'That file isn\'t a Calorie Tracker backup. Choose the backup file you saved from this app.' }; }
  if (!isObj(raw) || raw.app !== APP_NAME || raw.version !== 2 || !isObj(raw.days)) {
    return { ok: false, message: 'That file isn\'t a Calorie Tracker backup. Choose the backup file you saved from this app.' };
  }
  const state = cleanState(raw);
  return { ok: true, state, dayCount: Object.keys(state.days).length, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : null };
}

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
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

