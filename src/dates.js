// Local-calendar dates as "YYYY-MM-DD" keys, plus reading a date printed on a screenshot.
const pad = n => String(n).padStart(2, '0');
export const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dateOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const shift = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); };
export const todayKey = (now = new Date()) => keyOf(now);
export function isKey(k) { return typeof k === 'string' && /^\d{4}-\d\d-\d\d$/.test(k) && keyOf(dateOf(k)) === k; }

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = k => { const d = dateOf(k); return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const shortDate = k => { const d = dateOf(k); return `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`; };
export const weekdayShort = k => WEEKDAYS[dateOf(k).getDay()].slice(0, 3);
export function dayTitle(k, now = new Date()) {
  const t = todayKey(now);
  if (k === t) return 'Today';
  if (k === shift(t, -1)) return 'Yesterday';
  return WEEKDAYS[dateOf(k).getDay()];
}

const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIndex = s => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(s.slice(0, 3).toLowerCase());

function make(y, m, d) {
  const x = new Date(y, m, d, 12);
  return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d ? keyOf(x) : null;
}

// Every distinct date found in the text lines. A future date is never returned.
export function datesIn(lines, now = new Date()) {
  const today = todayKey(now);
  const found = [];
  const add = (key, why, rank) => { if (key && key <= today) found.push({ date: key, why, rank }); };
  const noYear = (m, d) => {
    let key = make(now.getFullYear(), m, d);
    if (!key || key > today) key = make(now.getFullYear() - 1, m, d);
    return key;
  };
  for (const line of lines) {
    const before = found.length;
    let m;
    const used = [];
    const re1 = new RegExp(`\\b${MONTH_RE}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(20\\d\\d))?(?![\\d:])`, 'gi');
    while ((m = re1.exec(line))) {
      const mi = monthIndex(m[1]);
      add(m[3] ? make(+m[3], mi, +m[2]) : noYear(mi, +m[2]), m[0], 3);
      used.push([m.index, m.index + m[0].length]);
    }
    const re2 = new RegExp(`\\b(\\d{1,2})\\s+${MONTH_RE}\\.?(?:\\s*,?\\s*(20\\d\\d))?\\b`, 'gi');
    while ((m = re2.exec(line))) {
      if (used.some(([a, b]) => m.index < b && m.index + m[0].length > a)) continue;
      const mi = monthIndex(m[2]);
      add(m[3] ? make(+m[3], mi, +m[1]) : noYear(mi, +m[1]), m[0], 3);
    }
    const re3 = /\b(20\d\d)-(\d\d)-(\d\d)\b/g;
    while ((m = re3.exec(line))) add(make(+m[1], +m[2] - 1, +m[3]), m[0], 3);
    const re4 = /\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/g;
    while ((m = re4.exec(line))) {
      const a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) add(make(+m[3], b - 1, a), m[0], 3);
      else if (b > 12 && a <= 12) add(make(+m[3], a - 1, b), m[0], 3);
    }
    // "Today 3:14 PM" is usually when a message arrived, not the day the figures are for.
    const stamped = w => new RegExp(`\\b${w}\\b,?( at)? +\\d{1,2}:\\d\\d`, 'i').test(line);
    if (/\btoday\b/i.test(line)) add(today, 'Today', stamped('today') ? 0 : 1);
    if (/\byesterday\b/i.test(line)) add(shift(today, -1), 'Yesterday', stamped('yesterday') ? 0 : 1);
    // Several different dates on one line are the labels along a chart.
    if (new Set(found.slice(before).map(x => x.date)).size > 1) found.length = before;
  }
  return found;
}

// A printed calendar date beats "Today"/"Yesterday". Two different printed dates: no answer.
export function findDate(lines, now = new Date()) {
  const all = datesIn(lines, now);
  if (!all.length) return { date: null, why: null };
  const best = Math.max(...all.map(x => x.rank));
  const top = all.filter(x => x.rank === best);
  if (new Set(top.map(x => x.date)).size !== 1) return { date: null, why: null };
  // unsure: shown to the person, but the entry is not moved there unless they say so.
  return { date: top[0].date, why: top[0].why, unsure: best === 0 };
}
