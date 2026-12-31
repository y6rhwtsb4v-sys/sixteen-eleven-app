import { $, h, clear, fmt, field, numberField, openDialog, toast } from './ui.js';
import { checkGoal } from './calc.js';
import * as store from './store.js';
import { todayKey, longDate, keyOf } from './dates.js';

const COUNT_TEXT = { 1: 'All of them', 0.75: '75%', 0.5: 'Half', 0: 'None' };

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function createSettings(app) {
  const dialog = $('#dlg-settings'), body = $('#settings-body');
  $('#settings-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { if (!dialog.open) clear(body); });

  async function backup() {
    const name = `calorie-tracker-backup-${todayKey()}.json`;
    const text = store.makeBackup(app.state);
    let shared = false;
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); shared = true; }
        catch (e) { if (e?.name === 'AbortError') return; }
      }
    }
    if (!shared) download(name, text, 'application/json');
    app.state.settings.lastBackup = new Date().toISOString();
    app.save();
    render();
    toast('Backup saved');
  }

  function render() {
    const s = app.state.settings;
    const goal = numberField('Daily calorie goal', { inputmode: 'numeric', value: s.goal ?? '' });
    const goalError = h('p', { class: 'err', role: 'alert' });
    const goalForm = h('form', { novalidate: true }, goal.el,
      h('p', { class: 'hint' }, 'Set it for a day without exercise. Burned calories are added on top.'),
      goalError, h('div', { class: 'actions end' }, h('button', { class: 'btn primary', type: 'submit' }, 'Save goal')));
    goalForm.addEventListener('submit', ev => {
      ev.preventDefault();
      const r = checkGoal(goal.input.value);
      goalError.textContent = r.ok ? '' : r.message;
      if (!r.ok) return;
      s.goal = r.value;
      app.save();
      toast('Goal saved');
      dialog.close();
    });

    const counts = h('fieldset', null, h('legend', null, 'Burned calories to count'),
      h('div', { class: 'choices' }, store.COUNTS.map(c => {
        const input = h('input', { type: 'radio', name: 'count', checked: s.count === c });
        input.addEventListener('change', () => { s.count = c; app.save(); toast('Saved'); });
        return h('label', { class: 'choice' }, input, COUNT_TEXT[c]);
      })),
      h('p', { class: 'hint' }, 'Trackers estimate. In a 2017 Stanford test of seven wristbands, even the most accurate was off by 27% on average.'));

    const restoreArea = h('div');
    const restoreInput = h('input', { type: 'file', id: 'restore-file', class: 'visually-hidden', accept: '.json,application/json' });
    restoreInput.addEventListener('change', async () => {
      const file = restoreInput.files[0];
      restoreInput.value = '';
      if (!file) return;
      const r = store.readBackup(await file.text());
      if (!r.ok) { clear(restoreArea, h('p', { class: 'err', role: 'alert' }, r.message)); return; }
      const when = r.savedAt && !Number.isNaN(Date.parse(r.savedAt)) ? `, saved ${longDate(keyOf(new Date(r.savedAt)))}` : '';
      const now = Object.keys(app.state.days).length;
      clear(restoreArea, h('div', { class: 'note', role: 'alert' },
        h('p', null, `This backup holds ${fmt(r.dayCount)} ${r.dayCount === 1 ? 'day' : 'days'}${when}. Restoring replaces everything here now (${fmt(now)} ${now === 1 ? 'day' : 'days'}).`),
        h('div', { class: 'actions end' },
          h('button', { class: 'btn quiet', type: 'button', onclick: () => clear(restoreArea) }, 'Keep what I have'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => { app.state = r.state; app.save(); render(); toast('Backup restored'); } }, 'Replace with backup'))));
    });

    const eraseArea = h('div');
    const erase = h('button', { class: 'btn danger', type: 'button', onclick: () => {
      clear(eraseArea, h('div', { class: 'note', role: 'alert' },
        h('p', null, 'Erase every day, your goal and your settings from this device? This cannot be undone.'),
        h('div', { class: 'actions end' },
          h('button', { class: 'btn quiet', type: 'button', onclick: () => clear(eraseArea) }, 'Keep my log'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => {
            app.state = store.emptyState();
            try { app.storage?.removeItem('calorie-tracker-2-barcodes'); app.storage?.removeItem(store.STORAGE_KEY + '-damaged'); } catch { /* fine */ }
            app.save();
            render();
            toast('Everything erased');
          } }, 'Yes, erase everything'))));
    } }, 'Erase everything');

    const last = s.lastBackup ? `Last backup: ${longDate(keyOf(new Date(s.lastBackup)))}.` : 'No backup yet.';
    clear(body,
      goalForm, counts,
      h('section', null, h('h3', null, 'Your data'),
        h('p', { class: 'hint' }, `Your log is kept only in this browser on this device. ${last}`),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: backup }, 'Save a backup'),
          h('label', { class: 'btn', for: 'restore-file', tabindex: 0, onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); restoreInput.click(); } } }, 'Restore a backup'),
          restoreInput,
          h('button', { class: 'btn', type: 'button', onclick: () => download(`calorie-tracker-${todayKey()}.csv`, '\ufeff' + store.makeCsv(app.state), 'text/csv') }, 'Save as spreadsheet (CSV)')),
        restoreArea,
        h('div', { class: 'actions' }, erase), eraseArea),
      h('section', { class: 'about' }, h('h3', null, 'Where the numbers come from'),
        h('p', null, 'Your own typing, the pictures you add (read on this device), a bundled food list, and Open Food Facts when you ask to look up a barcode. Nothing is made up.'),
        h('ul', null,
          h('li', null, 'Foods: USDA National Nutrient Database for Standard Reference, Release 28 (2015), public domain.'),
          h('li', null, 'Barcodes: Open Food Facts, entered by volunteers, under the Open Database Licence (ODbL).'),
          h('li', null, 'Reading text: Tesseract.js and Tesseract (Apache License 2.0).'),
          h('li', null, 'Reading barcodes: zxing-wasm (MIT) and ZXing.'),
          h('li', null, 'Fonts: Archivo and Hanken Grotesk (SIL Open Font License).')),
        h('p', { class: 'hint' }, 'Calorie Tracker, version 2.0')));
  }

  return { open() { openDialog(dialog); render(); dialog.scrollTop = 0; } };
}
