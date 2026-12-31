// The log in memory, and every way of changing it. Each change is saved at once.
import * as store from '../store.js';
import { todayKey, shortDate } from '../dates.js';
import { native, haptic } from '../native.js';
import { toast } from './toast.js';

export const emptyDay = () => ({ foods: [], burn: null, workouts: [] });

export function createApp() {
  let writing = null, waiting = null;
  const listeners = [];
  const app = {
    state: store.emptyState(),
    sel: todayKey(),
    saveFailed: false,
    damaged: null,
    locked: false,
    onRender: fn => listeners.push(fn),
    render(opts) { for (const fn of listeners) fn(opts || {}); },
    day(key = app.sel) { return app.state.days[key] || emptyDay(); },

    async load() {
      try {
        const got = await native.loadState();
        const parsed = store.parseState(got.json);
        app.state = parsed.state;
        if (parsed.damaged) app.damaged = got.json;
        app.recovered = !!got.recovered;
        if (parsed.fresh) app.localUnits();
      } catch {
        // Unreadable is not the same as empty: never write over what could not be read.
        app.locked = true;
        app.saveFailed = true;
        app.state.settings.seenFirstRun = true;
      }
    },
    localUnits() {
      if (!/-(US|LR|MM)$/i.test(navigator.language || 'en-US')) app.state.settings.units = { weight: 'kg', height: 'cm' };
    },

    // Writes go one after another; only the newest waiting one is kept.
    save() {
      if (app.locked) return Promise.resolve();
      waiting = JSON.stringify(app.state);
      writing ||= (async () => {
        while (waiting !== null) {
          const json = waiting;
          waiting = null;
          let ok = true;
          try { await native.saveState({ json }); } catch { ok = false; }
          if (app.saveFailed === ok) { app.saveFailed = !ok; app.render(); }
        }
        writing = null;
      })();
      return writing;
    },
    commit(opts) { app.save(); app.render(opts); },

    // Change one day. `fn` gets the day to modify.
    update(key, fn, opts = { animate: true }) {
      const day = app.state.days[key] || emptyDay();
      fn(day);
      if (store.isEmptyDay(day) && !day.images && !day.skip) delete app.state.days[key];
      else app.state.days[key] = day;
      app.commit(opts);
    },
    go(key, opts) {
      app.sel = key > todayKey() ? todayKey() : key;
      app.render(opts);
      app.syncHealth(app.sel);
    },

    // Log foods (entries without id, meal or time) and offer to take them back.
    addFoods(meal, foods, { key = app.sel, message } = {}) {
      const t = Date.now();
      const entries = foods.map(f => ({ ...f, id: store.newId(), meal, t }));
      app.update(key, day => day.foods.push(...entries));
      haptic('success');
      const to = store.MEALS.find(m => m[0] === meal)[1] + (key === todayKey() ? '' : `, ${shortDate(key)}`);
      const what = message || `Added ${entries.length === 1 ? entries[0].name : `${entries.length} foods`} to ${to}`;
      toast(what, { undo: () => app.update(key, day => { day.foods = day.foods.filter(f => !entries.some(e => e.id === f.id)); }) });
      return entries;
    },
    // Take one thing out of a list, with Undo putting it back where it was.
    remove(key, list, id, name) {
      let gone, at;
      app.update(key, day => {
        at = day[list].findIndex(x => x.id === id);
        if (at >= 0) [gone] = day[list].splice(at, 1);
        if (gone && list === 'workouts' && gone.src === 'health') day.skip = [...(day.skip || []), gone.id];
      });
      if (!gone) return;
      haptic('light');
      toast(`Deleted ${name}`, {
        undo: () => app.update(key, day => {
          day[list].splice(at, 0, gone);
          if (day.skip) day.skip = day.skip.filter(x => x !== gone.id);
        }),
      });
    },

    // Apple Health, when connected: fills what Health knows, never over something typed or read from a picture.
    async syncHealth(key) {
      if (!app.state.settings.health.burn || app.locked) return false;
      let got;
      try { got = await native.healthDay({ day: key }); } catch { return false; }
      const old = app.state.days[key] || emptyDay();
      const day = JSON.parse(JSON.stringify(old));
      const skip = new Set(day.skip || []);
      const free = v => !v || (v.src === 'health' && !v.edited);
      const burn = { active: null, resting: null, total: null, ...day.burn };
      for (const kind of ['active', 'resting']) {
        const n = got[kind];
        if (n === null || n === undefined || !Number.isFinite(n) || skip.has(kind) || !free(burn[kind])) continue;
        if (burn[kind]?.v !== Math.round(n)) burn[kind] = { v: Math.round(n), src: 'health', edited: false, t: Date.now() };
      }
      day.burn = burn.active || burn.resting || burn.total ? burn : null;
      const typed = day.workouts.filter(w => w.src !== 'health');
      // Without a whole-day figure, a workout already added by hand may be the same one.
      if (!typed.length || burn.active) {
        const mine = (got.workouts || []).filter(w => Number.isFinite(w.kcal)).map(w => {
          const id = `h-${w.start}`;
          const was = day.workouts.find(x => x.id === id);
          if (was?.edited) return was;
          return { id, name: w.name || 'Workout', v: Math.round(w.kcal), kind: 'active', src: 'health', edited: false, t: was?.t || Date.now(), extra: was?.extra || false };
        }).filter(w => !skip.has(w.id));
        day.workouts = [...typed, ...mine];
      }
      const same = x => JSON.stringify([x.burn, x.workouts], (k, v) => (k === 't' ? 0 : v));
      if (same(day) === same(old)) return false;
      app.update(key, d => { d.burn = day.burn; d.workouts = day.workouts; });
      return true;
    },
  };
  return app;
}
