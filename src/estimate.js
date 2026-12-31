// Calorie estimates by published formulas. Pure. Every result comes from the person's own figures;
// when something needed is missing, the answer says what, and no number is given.

export const SOURCES = {
  maintenance: {
    name: 'National Academies, Dietary Reference Intakes for Energy (2023), Table S-1, inactive adults',
    url: 'https://nap.nationalacademies.org/read/26818/chapter/2',
  },
  resting: { name: 'Mifflin and St Jeor, Am J Clin Nutr 1990;51:241-247', url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/' },
  realBurn: { name: 'Hall, Int J Obes 2008;32:573-576 (7,700 calories per kg of weight change)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2376744' },
};
export const ESTIMATE_NOTE = 'An estimate, not medical advice. Not for pregnancy or breastfeeding.';

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
export const KCAL_PER_KG = 7700;
export const FLOOR = 1200;

const within = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const sexOf = s => (s === 'male' || s === 'm' ? 'male' : s === 'female' || s === 'f' ? 'female' : null);
const valid = ({ sex, age, cm, kg } = {}) => sexOf(sex) !== null && within(age, 19, 100) && within(cm, 100, 250) && within(kg, 30, 350);
const finish = kcal => Math.max(FLOOR, Math.round(kcal / 10) * 10);

// A day's calories for someone who tracks only workouts, or nothing. Everyday moving is already in it.
// Returns a whole number, or null when a figure is missing or out of range.
export function maintenance(person) {
  if (!valid(person)) return null;
  const { sex, age, cm, kg } = person;
  return finish(sexOf(sex) === 'male'
    ? 753.07 - 10.83 * age + 6.5 * cm + 14.1 * kg
    : 584.9 - 7.01 * age + 5.72 * cm + 11.71 * kg);
}

// Calories at rest, for someone whose watch or phone counts all their active calories.
export function resting(person) {
  if (!valid(person)) return null;
  const { sex, age, cm, kg } = person;
  return finish(10 * kg + 6.25 * cm - 5 * age + (sexOf(sex) === 'male' ? 5 : -161));
}

// ---------- weight ----------
const DAY = /^(\d{4})-(\d\d)-(\d\d)$/;
// Days since 1970, free of time zones and clock changes.
const dayNumber = key => { const m = DAY.exec(key); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null; };
const keyAt = n => new Date(n * 864e5).toISOString().slice(0, 10);

// The days that have a usable weight, oldest first.
function weighed(weights) {
  return Object.entries(weights || {})
    .map(([day, w]) => ({ day, n: dayNumber(day), kg: w?.kg }))
    .filter(x => x.n !== null && within(x.kg, 20, 400))
    .sort((a, b) => a.n - b.n);
}

// One point per day that has a weight: the weight, and the average of the last 7 weighed days up to it.
// Days without a weight get no point.
export function trend(weights) {
  const list = weighed(weights);
  return list.map((x, i) => {
    const last = list.slice(Math.max(0, i - 6), i + 1);
    return { day: x.day, kg: x.kg, trend: last.reduce((s, y) => s + y.kg, 0) / last.length };
  });
}

// ---------- what you really burn ----------
export const NEED = { spanDays: 14, weighIns: 8, loggedShare: 0.8, maxSpan: 28, minHalf: 100, maxHalf: 400 };

const eatenOn = day => {
  const foods = (day?.foods || []).filter(f => Number.isFinite(f?.kcal) && Number.isFinite(f?.qty));
  return foods.length ? foods.reduce((s, f) => s + Math.round(f.kcal * f.qty), 0) : null;
};

/**
 * Average eaten per logged day, minus the change in stored energy (slope of weight x 7,700).
 * Looks at the last 28 days. Food counts from the first weigh-in up to the day before the last one
 * (a weigh-in reflects what was eaten before it; today's log is not finished).
 * Returns { ok: true, low, high, ... } or { ok: false, missing: [{ code, have, need, text }] }.
 */
export function realBurn(days, weights, today) {
  const now = dayNumber(today);
  if (now === null) return { ok: false, missing: [{ code: 'today', text: 'No date.' }] };
  const list = weighed(weights).filter(w => w.n <= now && w.n >= now - NEED.maxSpan);
  const first = list[0], last = list[list.length - 1];
  const span = list.length ? last.n - first.n : 0;
  let logged = 0, eaten = 0;
  for (let n = first?.n; n < last?.n; n++) {
    const kcal = eatenOn(days?.[keyAt(n)]);
    if (kcal !== null) { logged++; eaten += kcal; }
  }
  const missing = [];
  if (span < NEED.spanDays) missing.push({ code: 'span', have: span, need: NEED.spanDays, text: `${NEED.spanDays} days between your first and last weigh-in (now ${span}).` });
  if (list.length < NEED.weighIns) missing.push({ code: 'weighIns', have: list.length, need: NEED.weighIns, text: `${NEED.weighIns} weigh-ins in the last 28 days (now ${list.length}).` });
  const needLogged = Math.ceil(Math.max(span, NEED.spanDays) * NEED.loggedShare);
  if (logged < needLogged) missing.push({ code: 'food', have: logged, need: needLogged, text: `Food logged on ${needLogged} of those days (now ${logged}).` });
  if (missing.length) return { ok: false, missing };

  // least squares of weight against day
  const meanX = list.reduce((s, w) => s + w.n, 0) / list.length;
  const meanY = list.reduce((s, w) => s + w.kg, 0) / list.length;
  const sxx = list.reduce((s, w) => s + (w.n - meanX) ** 2, 0);
  const slope = list.reduce((s, w) => s + (w.n - meanX) * (w.kg - meanY), 0) / sxx;
  const ssr = list.reduce((s, w) => s + (w.kg - meanY - slope * (w.n - meanX)) ** 2, 0);
  const error = Math.sqrt(ssr / (list.length - 2) / sxx);
  const average = eaten / logged;
  const middle = average - slope * KCAL_PER_KG;
  const half = Math.max(NEED.minHalf, 1.96 * error * KCAL_PER_KG);
  if (half > NEED.maxHalf) return { ok: false, missing: [{ code: 'unsteady', text: "Your weight isn't steady enough yet to say. More weigh-ins will narrow it." }] };
  // Nobody burns this little or this much: the log or the weigh-ins are incomplete or mistyped.
  if (middle < 900 || middle > 7000) return { ok: false, missing: [{ code: 'implausible', text: "The food log and weigh-ins don't add up. Check that whole days are logged." }] };
  return {
    ok: true,
    low: Math.round((middle - half) / 10) * 10, high: Math.round((middle + half) / 10) * 10,
    averageEaten: Math.round(average), kgPerWeek: Math.round(slope * 7 * 100) / 100,
    loggedDays: logged, spanDays: span, weighIns: list.length, from: first.day, to: last.day,
  };
}
