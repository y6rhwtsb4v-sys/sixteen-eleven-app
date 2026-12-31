// Compares what was read with the known answers.
const isPhoto = file => /_photo\./.test(file);

export function judgeFitness(file, truth, got) {
  const rows = [];
  const add = (what, expected, actual, outcome) => rows.push({ file, what, expected: String(expected), got: String(actual), outcome });
  if (truth.range) {
    add('weekly view warned', true, got.range, got.range ? 'ok' : 'FAIL');
    return rows;
  }
  if (got.range) add('weekly view warned', false, true, 'FAIL');
  const shown = r => `${r.value}${r.unit === 'kJ' ? ' kJ=' + r.kcal : ''} ${r.status}`;
  const used = new Set();
  for (const kind of ['active', 'resting', 'total', 'plain']) {
    let want = truth[kind];
    if (typeof want === 'string') want = null; // "186 is allowed as an extra workout reading"
    if (want === null || want === undefined) continue;
    const mine = got.readings.filter(r => r.kind === kind && !used.has(r));
    const hit = mine.find(r => r.kcal === want) || mine.find(r => !(kind === 'plain' && typeof truth.plain === 'string'));
    if (!hit) { add(kind, want, 'missed', 'missed'); continue; }
    used.add(hit);
    const right = hit.kcal === want;
    add(kind, want, shown(hit), right ? (hit.status === 'clear' ? 'correct-clear' : 'correct-check') : (hit.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check'));
  }
  // readings that should not be there
  for (const r of got.readings) {
    if (used.has(r)) continue;
    if (r.kind === 'plain' && typeof truth.plain === 'string' && r.kcal === 186) { add('extra workout', '186 (allowed)', shown(r), 'ok'); continue; }
    const bad = (truth.mustNot || []).includes(r.value) || (truth.mustNot || []).includes(r.kcal);
    add(r.kind + ' (unexpected)', 'nothing', shown(r) + (bad ? ' MUSTNOT' : ''), bad ? (r.status === 'clear' ? 'WRONG-CLEAR' : 'MUSTNOT') : (r.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check'));
  }
  const soft = isPhoto(file) ? 'soft-miss' : 'FAIL';
  if (truth.scope !== 'any') add('scope', truth.scope, got.scope, got.scope === truth.scope ? 'ok' : (got.scope === null ? soft : 'FAIL'));
  if (truth.date !== 'any') add('date', truth.date, got.date, got.date === truth.date ? 'ok' : (got.date === null ? soft : 'FAIL'));
  return rows;
}

export function judgeLabel(file, truth, got) {
  const rows = [];
  const add = (what, expected, actual, outcome) => rows.push({ file, what, expected: String(expected), got: String(actual), outcome });
  for (const want of truth.columns) {
    const col = got.columns.find(c => c.per === want.per);
    for (const field of ['kcal', 'fat', 'carbs', 'protein']) {
      const f = col?.[field];
      const what = `${want.per} ${field}`;
      if (!f || f.value === null) { add(what, want[field], 'missed', 'missed'); continue; }
      const right = f.value === want[field];
      add(what, want[field], `${f.value} ${f.status}`, right ? (f.status === 'clear' ? 'correct-clear' : 'correct-check') : (f.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check'));
    }
  }
  for (const col of got.columns) if (!truth.columns.some(c => c.per === col.per)) add(col.per + ' column (unexpected)', 'none', 'present', 'FAIL');
  if (truth.servingAmount !== undefined) {
    const s = got.serving;
    const actual = s?.amount === null || !s ? 'missed' : `${s.amount} ${s.unit} ${s.status}`;
    const right = s && s.amount === truth.servingAmount && s.unit === truth.servingUnit;
    add('serving', `${truth.servingAmount} ${truth.servingUnit}`, actual, !s || s.amount === null ? 'missed' : right ? (s.status === 'clear' ? 'correct-clear' : 'correct-check') : (s.status === 'clear' ? 'WRONG-CLEAR' : 'wrong-check'));
  }
  return rows;
}

export function printReport(rows) {
  const pad = (s, n) => String(s).slice(0, n).padEnd(n);
  console.log(pad('file', 38) + pad('field', 22) + pad('expected', 14) + pad('got', 28) + 'status');
  for (const r of rows) console.log(pad(r.file, 38) + pad(r.what, 22) + pad(r.expected, 14) + pad(r.got, 28) + r.outcome);
  const n = o => rows.filter(r => r.outcome === o).length;
  console.log(`\nnumbers: correct and clear ${n('correct-clear')}, correct but check ${n('correct-check')}, missed ${n('missed')}, wrong and clear ${n('WRONG-CLEAR')}, wrong and check ${n('wrong-check')}`);
  console.log(`other checks: ok ${n('ok')}, not determined on a photo ${n('soft-miss')}, failed ${n('FAIL')}, forbidden number offered ${n('MUSTNOT')}`);
  const cleanProblems = rows.filter(r => !/_photo\./.test(r.file) && ['missed', 'wrong-check', 'MUSTNOT', 'FAIL', 'WRONG-CLEAR'].includes(r.outcome));
  console.log(`problems on files that are not photos: ${cleanProblems.length}`);
  return n('WRONG-CLEAR') === 0 && cleanProblems.length === 0 && n('MUSTNOT') === 0;
}
