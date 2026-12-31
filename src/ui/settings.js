// Settings: the goal, how much burning counts, Apple Health, your data, and the small print.
import { h, fmt, typedNumber, plural } from './dom.js';
import { row, bigKey, numberField, choices, textButton } from './parts.js';
import { openSheet } from './sheet.js';
import { tipPage } from './tip.js';
import { sourcesPage, privacyPage, licencesPage } from './about.js';
import { badNumber } from './edit.js';
import * as store from '../store.js';
import { checkGoal } from '../calc.js';
import { todayKey, keyOf, longDate, shortDate } from '../dates.js';
import { native, haptic } from '../native.js';
import { APP_NAME, fileName } from '../name.js';
import { toast } from './toast.js';

const COUNT_TEXT = { 1: 'All of them', 0.75: '75%', 0.5: 'Half', 0: 'None' };

export function createSettings(app, screens) {
  const settings = () => app.state.settings;

  function goalPage(ctx) {
    ctx.title('Daily goal');
    const goal = numberField('Calories a day', { inputmode: 'numeric', value: settings().goal ?? '' });
    const error = h('p', { class: 'err', role: 'alert' });
    const key = bigKey('=', '', save);
    function update() {
      const r = checkGoal(goal.input.value);
      const n = Number(goal.input.value.replace(/[,\s]/g, ''));
      key.set(r.ok ? `Use ${fmt(r.value)} a day` : 'Use this goal', !r.ok);
      error.textContent = r.ok || goal.input.value.length < 4 && n < 1200 ? '' : r.message;
    }
    function save() {
      const r = checkGoal(goal.input.value);
      if (!r.ok) { error.textContent = r.message; return; }
      settings().goal = r.value;
      app.commit({ animate: true });
      ctx.sheet.pop();
    }
    const form = h('form', { novalidate: true }, goal.el);
    form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
    goal.input.addEventListener('input', update);
    const own = Object.keys(settings().goalDays).length;
    ctx.body.append(...[form, h('p', { class: 'note' }, 'Set it for a day without exercise. Burned calories are added on top.'), error,
      settings().goal ? row({ title: 'Different on some days', sub: own ? `${plural(own, 'day')} with ${own === 1 ? 'its' : 'their'} own number` : null, chevron: true, cls: 'action', onclick: () => ctx.sheet.push(daysPage) }) : null,
      row({ title: 'Work it out for me', chevron: true, cls: 'action', onclick: () => ctx.sheet.push(screens.workItOut) }),
      settings().goal ? textButton('Remove the goal', () => { settings().goal = null; settings().goalDays = {}; app.commit(); ctx.sheet.pop(); }, { class: 'txt block-link' }) : null].filter(Boolean));
    ctx.foot.append(key);
    update();
  }

  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function daysPage(ctx) {
    ctx.title('Different on some days', { done: 'Done' });
    ctx.body.append(...WEEKDAYS.map((name, d) => {
      const own = settings().goalDays[d];
      return row({
        title: name, value: fmt(own ?? settings().goal), chevron: true, cls: own ? 'own' : 'normal',
        label: `${name}, ${fmt(own ?? settings().goal)} calories, ${own ? 'its own goal' : 'the normal goal'}`,
        onclick: () => ctx.sheet.push(dayPage(d)),
      });
    }), h('p', { class: 'note' }, 'Bold days have their own number. The others use your daily goal.'));
  }

  function dayPage(d) {
    return ctx => {
      const name = `${WEEKDAYS[d]}s`;
      ctx.title(name);
      const own = settings().goalDays[d];
      const input = numberField(`Calories on ${name}`, { inputmode: 'numeric', value: own ?? '', placeholder: String(settings().goal) });
      const error = h('p', { class: 'err', role: 'alert' });
      const key = bigKey('=', '', save);
      const empty = () => !input.input.value.trim();
      function update() {
        const r = checkGoal(input.input.value);
        key.set(empty() ? `Use the usual ${fmt(settings().goal)}` : r.ok ? `Use ${fmt(r.value)} on ${name}` : 'Use this goal', !empty() && !r.ok);
        error.textContent = empty() || r.ok || input.input.value.length < 4 && Number(input.input.value) < 1200 ? '' : r.message;
      }
      function keep(n) {
        if (n === null) delete settings().goalDays[d];
        else settings().goalDays[d] = n;
        app.commit({ animate: true });
        ctx.sheet.pop();
      }
      function save() {
        if (empty()) return keep(null);
        const r = checkGoal(input.input.value);
        if (r.ok) keep(r.value); else error.textContent = r.message;
      }
      const form = h('form', { novalidate: true }, input.el);
      form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
      input.input.addEventListener('input', update);
      ctx.body.append(...[form, error, own ? textButton('Clear', () => keep(null), { class: 'txt block-link' }) : null].filter(Boolean));
      ctx.foot.append(key);
      update();
    };
  }

  function macrosPage(ctx) {
    ctx.title('Macro goals');
    const fields = [['p', 'Protein, grams a day'], ['c', 'Carbs, grams a day'], ['f', 'Fat, grams a day']].map(([k, label]) => [k, numberField(label, { inputmode: 'numeric', value: settings().macros[k] ?? '', placeholder: 'No goal' })]);
    const error = h('p', { class: 'err', role: 'alert' });
    const save = () => {
      const values = fields.map(([k, f]) => [k, typedNumber(f.input.value)]);
      if (values.some(([, n]) => badNumber(n, 2000))) { error.textContent = 'Type whole grams, up to 2,000, or leave it empty.'; return; }
      for (const [k, n] of values) settings().macros[k] = n === null || n <= 0 ? null : Math.round(n);
      app.commit();
      ctx.sheet.pop();
    };
    const form = h('form', { novalidate: true }, fields.map(([, f]) => f.el));
    form.addEventListener('submit', ev => { ev.preventDefault(); save(); });
    ctx.body.append(form, h('p', { class: 'note' }, 'Leave one empty for no goal.'), error);
    ctx.foot.append(bigKey('=', 'Save goals', save));
  }

  function countPage(ctx) {
    ctx.title('Burned calories to count', { done: 'Done' });
    ctx.body.append(
      choices('Burned calories to count', store.COUNTS.map(c => [c, COUNT_TEXT[c]]), settings().count, c => { settings().count = c; app.commit(); }),
      h('p', { class: 'note' }, 'Trackers estimate. In a 2017 Stanford test of seven wristbands, even the most accurate was off by 27% on average.'));
  }

  function healthPage(ctx) {
    ctx.title('Apple Health', { done: 'Done' });
    const toggle = (kind, title, sub) => {
      const on = settings().health[kind];
      const b = h('button', { class: 'choice', type: 'button', role: 'switch', 'aria-checked': String(on) },
        h('span', { class: 't' }, h('span', { class: 'name' }, title), h('small', null, sub)), h('span', { class: 'state' }, on ? 'On' : 'Off'));
      b.addEventListener('click', async () => {
        const next = !settings().health[kind];
        if (next) {
          try { await native.healthRequest({ burn: kind === 'burn' || settings().health.burn, weight: kind === 'weight' || settings().health.weight }); }
          catch { toast("Apple Health couldn't be opened."); return; }
        }
        settings().health[kind] = next;
        app.commit();
        if (next && kind === 'burn') await app.syncNow();
        if (next && kind === 'weight') screens.syncWeights();
        if (!ctx.sheet.closed) ctx.sheet.refresh();
      });
      return b;
    };
    ctx.body.append(toggle('burn', 'Burned calories', 'Active and resting energy, and workouts'), toggle('weight', 'Weight', 'Your weigh-ins'),
      ...(settings().health.burn && app.health[todayKey()]?.nothing ? [h('p', { class: 'para strong', role: 'status' }, `Nothing from Apple Health yet. Check that ${APP_NAME} may read Active Energy: Health app, your picture, Apps.`)] : []),
      h('p', { class: 'note' }, "The app only reads. It isn't told whether you allowed it, so if nothing shows up, open the Health app, then your picture, Apps, and check what this app may read."),
      h('p', { class: 'note' }, 'Turning these off stops new reading. Numbers already in your log stay until you delete them.'));
  }

  async function backup(ctx) {
    const s = settings();
    const before = s.lastBackup;
    s.lastBackup = new Date().toISOString();
    let done = false;
    try { done = (await native.shareFile({ name: fileName(`backup-${todayKey()}`, 'json'), text: store.makeBackup(app.state) })).done; }
    catch { toast("The backup couldn't be saved."); }
    if (!done) s.lastBackup = before;
    else { app.save(); haptic('success'); toast('Backup saved'); }
    if (!ctx.sheet.closed) ctx.sheet.refresh();
  }

  async function sheetExport() {
    try { await native.shareFile({ name: fileName(todayKey(), 'csv'), text: '\ufeff' + store.makeCsv(app.state) }); }
    catch { toast("The spreadsheet couldn't be saved."); }
  }

  function restorePage(file) {
    return ctx => {
      ctx.title('Restore a backup');
      if (!file.ok) { ctx.body.append(h('p', { role: 'alert' }, file.message)); ctx.foot.append(bigKey(null, 'Back', () => ctx.sheet.pop())); return; }
      const when = file.savedAt && !Number.isNaN(Date.parse(file.savedAt)) ? `, saved ${longDate(keyOf(new Date(file.savedAt)))}` : '';
      const now = Object.keys(app.state.days).length;
      ctx.body.append(h('p', { class: 'para' }, `This backup holds ${plural(file.dayCount, 'day')}${when}.`),
        h('p', { class: 'para' }, `Restoring replaces everything here now (${plural(now, 'day')}).`),
        textButton('Keep what I have', () => ctx.sheet.pop(), { class: 'txt block-link' }));
      ctx.foot.append(bigKey(null, 'Replace with the backup', () => {
        app.state = file.state;
        app.state.settings.seenFirstRun = true;
        app.damaged = null;
        app.commit();
        ctx.sheet.close();
        toast('Backup restored');
      }));
    };
  }

  async function erase(sheet) {
      app.state = store.emptyState();
      app.localUnits();
      app.state.settings.seenFirstRun = true;
      app.damaged = null;
      // Saved twice, so that the copy kept from before is empty too.
      await app.save();
      app.state.settings.lastBackup = null;
      await native.saveState({ json: JSON.stringify(app.state) + '\n' }).catch(() => {});
      try { for (const k of ['calorie-tracker-2-barcodes', 'calorie-tracker-2-damaged', 'calorie-tracker-2-previous']) localStorage.removeItem(k); } catch { /* nothing stored there */ }
      app.sel = todayKey();
      app.render();
      sheet.close();
      toast('Everything erased');
  }

  // The safe choice is the key under the thumb. Erasing is a row, and it asks once more.
  function erasePage() {
    let asked = false;
    return ctx => {
      ctx.title('Erase everything');
      ctx.body.append(...[h('p', { class: 'para' }, 'This removes every day, weight, saved meal, goal and setting from this phone. It cannot be undone.'),
        h('p', { class: 'para' }, 'Files you saved or shared, and backups your phone made, are not touched.'),
        asked ? h('p', { class: 'para strong', role: 'alert' }, 'Erase it all? There is no way back.') : null,
        row(asked ? { title: 'Yes, erase everything', cls: 'action', onclick: () => erase(ctx.sheet) }
          : { title: 'Erase everything', cls: 'action', onclick: () => { asked = true; ctx.sheet.refresh(); } })].filter(Boolean));
      ctx.foot.append(bigKey(null, 'Keep my log', () => ctx.sheet.pop()));
    };
  }

  function main(ctx) {
    ctx.title('Settings', { done: 'Done' });
    const s = settings();
    const push = p => () => ctx.sheet.push(p);
    const m = s.macros;
    const set = [m.p, m.c, m.f].filter(x => x !== null).length;
    const item = (title, value, page, sub) => row({ title, value, sub, chevron: true, onclick: typeof page === 'function' ? push(page) : page.run });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'restore-file' });
    file.addEventListener('change', async () => {
      const chosen = file.files[0];
      file.value = '';
      if (chosen) ctx.sheet.push(restorePage(store.readBackup(await chosen.text())));
    });
    native.info().then(i => { version.textContent = `${APP_NAME} ${i.version}${i.build && i.build !== 'web' ? ` (${i.build})` : ''}`; }).catch(() => {});
    const version = h('p', { class: 'note' }, APP_NAME);
    ctx.body.append(
      item('Daily goal', s.goal ? fmt(s.goal) : 'None', goalPage),
      item('Macro goals', set ? `${m.p ?? '\u2013'} / ${m.c ?? '\u2013'} / ${m.f ?? '\u2013'} g` : 'None', macrosPage),
      item('Burned calories to count', COUNT_TEXT[s.count], countPage),
      item('Apple Health', s.health.burn || s.health.weight ? 'On' : 'Off', healthPage),
      item('Save a backup', null, { run: () => backup(ctx) }, s.lastBackup ? `Last saved ${shortDate(keyOf(new Date(s.lastBackup)))}` : 'None saved yet'),
      item('Restore a backup', null, { run: () => file.click() }),
      item('Save as a spreadsheet', null, { run: sheetExport }, 'A CSV file of every day'),
      item('Erase everything', null, erasePage()),
      item('Tip sum', null, tipPage()),
      item('Where the numbers come from', null, sourcesPage),
      item('Privacy', null, privacyPage),
      item('Licenses', null, licencesPage),
      h('div', { class: 'row' }, h('a', { class: 'hit', href: `mailto:official@tyrellpowe.com?subject=${encodeURIComponent(APP_NAME)}` }, h('span', { class: 't' }, h('span', { class: 'name' }, 'Send feedback'), h('small', null, 'official@tyrellpowe.com')))),
      version, file);
  }

  return {
    settings() { openSheet(main, { name: 'settings' }); },
    goal() { openSheet(goalPage, { name: 'goal' }); },
    async saveDamaged() {
      try { await native.shareFile({ name: fileName('unreadable-log', 'txt'), text: app.damaged }); } catch { toast("The file couldn't be saved."); }
    },
  };
}
