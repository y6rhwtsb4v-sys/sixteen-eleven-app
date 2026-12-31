// Test page: calls every plugin method and says PASS or FAIL for each step.
// It travels only in test builds (and stands in for the app until there is one).
(() => {
  const out = document.getElementById('out');
  const P = () => window.Capacitor.Plugins.NoNonsense;
  const say = (id, ok, detail) => { out.textContent = `RESULT ${id} ${ok ? 'PASS' : 'FAIL'} ${detail || ''}`.slice(0, 600); };
  const dump = async (name, data) => { try { await P().debugDump({ name, text: typeof data === 'string' ? data : JSON.stringify(data) }); } catch {} };
  const args = async () => (await P().info()).args || [];
  const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const today = (shift = 0) => { const d = new Date(); d.setDate(d.getDate() + shift); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let lastPick = null, snapshots = 0;

  const FIXTURES = [
    'fitness/dark_rings.png', 'fitness/dark_summary_cards.png', 'fitness/light_activity_3col.png',
    'fitness/light_burned_big.png', 'fitness/dark_condensed.png', 'fitness/list_attached_units.png',
    'fitness/dark_workout_grid__photo.jpg', 'fitness/light_health_card__small.jpg',
    'labels/us_label.png', 'labels/eu_table.png',
  ];
  const BARCODES = ['barcodes/049000028904.png', 'barcodes/3017624010701.png', 'barcodes/96385074.png',
    'barcodes/049000028904_photo.jpg', 'barcodes/3017624010701_photo.jpg', 'barcodes/96385074_photo.jpg'];
  const reference = async f => (await fetch(`fixtures/vision/${f}.json`)).json();
  const numbers = lines => lines.flatMap(l => l.t.match(/\d+(?:[.,]\d+)*/g) || []);
  const missing = (want, have) => { const left = [...have]; return want.filter(w => { const i = left.indexOf(w); if (i < 0) return true; left.splice(i, 1); return false; }); };

  const steps = {
    async tipList() {
      const { tips } = await P().tips();
      const ids = ['banana', 'coffee', 'burrito'].map(k => `com.tyrellpowe.nononsensecal.tip.${k}`);
      say('tipList', tips.map(t => t.id).join() === ids.join(), tips.map(t => t.price).join(' '));
    },
    async tipBuy() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.coffee' });
      say('tipBuy', result === 'done', result);
    },
    async tipBuyAgain() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.coffee' });
      say('tipBuyAgain', result === 'done', result);
    },
    async tipAsk() {
      await P().addListener('tipDone', () => say('tipApproved', true));
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.banana' });
      say('tipAsk', result === 'pending', result);
    },
    async tipFail() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.burrito' });
      say('tipFail', result === 'failed', result);
    },
    async tipUnknown() {
      const { result } = await P().tip({ id: 'com.example.other' });
      say('tipUnknown', result === 'failed', result);
    },
    async info() {
      const r = await P().info();
      say('info', /^\d+\.\d+/.test(r.version) && !!r.build && r.args.includes('-nncStub'), `v${r.version} build ${r.build}`);
    },
    async storage() {
      const one = JSON.stringify({ version: 3, marker: 'one' }), two = JSON.stringify({ version: 3, marker: 'two', text: 'é 1 < 2' });
      await P().saveState({ json: one });
      await P().saveState({ json: two });
      const r = await P().loadState();
      const bad = await fails(() => P().saveState({ json: 'not json' }));
      const info = await P().debugStateInfo();
      await dump('state-info.json', info);
      const ok = r.json === two && r.recovered === false && bad && info.main.exists && info.previous.exists
        && info.main.inApplicationSupport && !info.main.excludedFromBackup && !info.previous.excludedFromBackup;
      say('storage', ok, `protection=${info.main.protection} excluded=${info.main.excludedFromBackup}`);
    },
    async recover() {
      await P().saveState({ json: JSON.stringify({ marker: 'good' }) });
      await P().saveState({ json: JSON.stringify({ marker: 'newer' }) });
      await P().debugCorruptState();
      const r = await P().loadState();
      say('recover', r.recovered === true && JSON.parse(r.json).marker === 'good', `recovered=${r.recovered}`);
    },
    async saveMarker() {
      await P().saveState({ json: JSON.stringify({ marker: 'kept over relaunch' }) });
      say('saveMarker', true);
    },
    async loadMarker() {
      const r = await P().loadState();
      say('loadMarker', !!r.json && JSON.parse(r.json).marker === 'kept over relaunch', r.json);
    },
    async reading() {
      const report = [];
      let good = 0;
      for (const f of FIXTURES) {
        const want = await reference(f);
        const got = await P().readText({ path: `bundle:fixtures/${f}` });
        await dump('read-' + f.replace(/\//g, '_') + '.json', got);
        const wantN = numbers(want.lines), lost = missing(wantN, numbers(got.lines));
        const wantT = want.lines.map(l => l.t), lostT = missing(wantT, got.lines.map(l => l.t));
        const sizeOK = got.w === want.w && got.h === want.h;
        const shapeOK = got.lines.every(l => typeof l.t === 'string' && l.b.length === 4 && Array.isArray(l.alt) && Array.isArray(l.w));
        if (sizeOK && shapeOK && !lost.length) good++;
        report.push({ f, sizeOK, shapeOK, ms: got.ms, numbers: wantN.length, numbersMissing: lost, lines: wantT.length, linesDifferent: lostT.length });
      }
      await dump('reading-report.json', report);
      const bad = report.filter(r => r.numbersMissing.length || !r.sizeOK || !r.shapeOK);
      say('reading', good === FIXTURES.length, `${good}/${FIXTURES.length} ` + bad.map(r => `${r.f}:${r.numbersMissing.join(',')}`).join(' '));
    },
    async barcodes() {
      const report = [];
      for (const f of BARCODES) {
        const want = (await reference(f)).codes.map(c => c.v).sort().join();
        const got = (await P().readBarcodes({ path: `bundle:fixtures/${f}` })).codes;
        report.push({ f, want, got: got.map(c => c.v).sort().join(), s: got.map(c => c.s) });
      }
      await dump('barcode-report.json', report);
      const bad = report.filter(r => r.want !== r.got);
      say('barcodes', !bad.length, `${report.length - bad.length}/${report.length} ` + bad.map(r => `${r.f}:${r.got}`).join(' '));
    },
    async classifyFood() {
      const r = await P().classify({ path: 'bundle:fixtures/food.jpg' });
      await dump('classify-food.json', r);
      say('classifyFood', true, r.labels.map(l => `${l.id}=${Math.round(l.c * 100) / 100}`).join(' '));
    },
    async classify() {
      const r = await P().classify({ path: 'bundle:fixtures/fitness/dark_rings.png' });
      await dump('classify.json', r);
      const sorted = r.labels.every((l, i) => i === 0 || r.labels[i - 1].c >= l.c);
      say('classify', r.labels.length > 0 && r.labels.length <= 12 && sorted && typeof r.labels[0].id === 'string', `${r.labels.length} labels`);
    },
    async missingFile() {
      const a = await fails(() => P().readText({ path: '/nowhere.png' }));
      const b = await fails(() => P().readText({}));
      say('missingFile', !!a && !!b);
    },
    async appearance() {
      const dark = matchMedia('(prefers-color-scheme: dark)').matches;
      say('appearance', dark, dark ? 'dark' : 'light');
    },
    async haptic() {
      for (const kind of ['light', 'success', 'warning']) await P().haptic({ kind });
      say('haptic', true);
    },
    async focus() {
      // opened by script, outside the tap itself
      await new Promise(res => setTimeout(res, 500));
      let field = document.getElementById('field');
      if (!field) {
        field = document.createElement('input');
        field.id = 'field';
        field.inputMode = 'decimal';
        field.style.cssText = 'position:fixed;top:120px;left:16px;font:inherit;width:60%';
        document.body.appendChild(field);
      }
      field.focus();
      say('focus', document.activeElement === field);
    },
    async camera() {
      const a = await P().scan(), b = await P().takePhoto();
      say('camera', a.unavailable === 'camera' && b.unavailable === 'camera', JSON.stringify([a, b]));
    },
    async netRefuses() {
      // every one of these must be refused before anything is sent
      const bad = ['http://world.openfoodfacts.org/api', 'https://example.com/', 'https://openfoodfacts.org.example.com/',
        'https://evilopenfoodfacts.org/', 'https://world.openfoodfacts.org@example.com/', 'https://user:pw@world.openfoodfacts.org/',
        'https://world.openfoodfacts.org:8443/', 'ftp://world.openfoodfacts.org/', 'file:///etc/hosts', 'not an address', ''];
      const through = [];
      for (const url of bad) {
        const e = await fails(() => P().getJson({ url }));
        if (!e || e.code !== 'NOT_ALLOWED') through.push(url);
      }
      say('netRefuses', !through.length, `${bad.length - through.length}/${bad.length} ${through.join(' ')}`);
    },
    async netLocal() {
      // a server on the test Mac stands in for Open Food Facts
      const a = await args();
      const base = `http://127.0.0.1:${a[a.indexOf('-nncPort') + 1]}`;
      const ok = await P().getJson({ url: base + '/ok' });
      const again = await P().getJson({ url: base + '/ok' });
      const missing404 = await P().getJson({ url: base + '/missing' });
      const text = await P().getJson({ url: base + '/text' });
      const away = await P().getJson({ url: base + '/redirect' });
      const t0 = Date.now();
      const slow = await fails(() => P().getJson({ url: base + '/slow' }));
      const secs = (Date.now() - t0) / 1000;
      await dump('net-report.json', { ok, again, missing404, text, away, secs, slow: slow && slow.code });
      const good = ok.status === 200 && /^[A-Za-z0-9]+\/\d+\.\d+(\.\d+)? \(official@tyrellpowe\.com\)$/.test(ok.json.agent)
        && again.json.cookie === null && missing404.status === 404 && text.json === null && away.status === 302
        && slow && slow.code === 'TIMEOUT' && secs >= 11 && secs < 16;
      say('netLocal', good, `status=${ok.status} redirect=${away.status} slow=${slow && slow.code} after ${secs.toFixed(1)}s`);
    },
    async share() {
      const r = await P().shareFile({ name: 'log.csv', text: 'day,calories\n2026-01-01,100\n' });
      say('share', r.done === false, `done=${r.done}`);
    },
    async healthAsk() {
      const a = await P().healthAvailable();
      const r = await P().healthRequest({ burn: true, weight: true });
      say('healthAsk', a.available === true && r.asked === true, `asked=${r.asked}`);
    },
    async healthEmpty() {
      const d = await P().healthDay({ day: '2001-01-01' });
      const w = await P().healthWeights({ from: '2001-01-01', to: '2001-01-31' });
      say('healthEmpty', d.active === null && d.resting === null && d.workouts.length === 0 && w.weights.length === 0, JSON.stringify(d));
    },
    // what Health says about yesterday and today; the test does the sums
    async healthSnapshot() {
      const d = await P().healthDay({ day: today() });
      const y = await P().healthDay({ day: today(-1) });
      const w = (await P().healthWeights({ from: today(-1), to: today() })).weights;
      await dump(`health-${++snapshots}.json`, { d, y, w });
      say('healthSnapshot', true, `n=${snapshots} ` + JSON.stringify({ a: d.active, r: d.resting, ya: y.active,
        wo: d.workouts.map(x => [x.name, x.kcal]), kg: w.map(x => x.kg) }));
    },
    async pick() {
      const r = await P().pickImage({ screenshots: false });
      if (r.cancelled) return say('pick', false, 'cancelled');
      lastPick = r;
      const read = await P().readText({ path: r.path });
      const img = new Image();
      const loaded = await new Promise(res => { img.onload = () => res(true); img.onerror = () => res(false); img.src = window.Capacitor.convertFileSrc(r.path); });
      await dump('pick.json', { r, natural: [img.naturalWidth, img.naturalHeight], read });
      say('pick', loaded && img.naturalWidth === r.w && img.naturalHeight === r.h && read.w === r.w && Math.max(r.w, r.h) <= 3000,
        `${r.w}x${r.h} ${r.path.split('.').pop()} lines=${read.lines.length} loaded=${loaded}`);
    },
    async pickShots() {
      const r = await P().pickImage({ screenshots: true });
      say('pickShots', r.cancelled === true || !!r.path, r.cancelled ? 'cancelled' : `${r.w}x${r.h}`);
    },
  };

  // ---------- the example days for the App Store pictures ----------
  // USDA Standard Reference figures for one serving, exactly as the app itself would log them.
  const usda = (ref, name, serving, qty, kcal, p, c, f) => ({ name, serving, qty, kcal, p, c, f, src: { type: 'usda', ref } });
  const EGGS = usda('01129', 'Egg, whole, cooked, hard-boiled', 'large, 50 g', 2, 77.5, 6.29, 0.56, 5.31);
  const TOAST = usda('18070', 'Bread, white, commercially prepared, toasted', 'slice, 22 g', 1, 63.8, 1.98, 11.99, 0.88);
  const BUTTER = usda('01001', 'Butter, salted', 'tbsp, 14.2 g', 1, 101.81, 0.12, 0.01, 11.52);
  const COFFEE = usda('14209', 'Beverages, coffee, brewed, prepared with tap water', 'cup (8 fl oz), 237 g', 1, 2.37, 0.28, 0, 0.05);
  const BURRITO = usda('21063', 'Fast foods, burrito, with beans and beef', 'item, 241 g', 1, 460.31, 27.76, 47.04, 18);
  const SPAGHETTI = usda('36630', 'Restaurant, Italian, spaghetti with meat sauce', 'serving, 554 g', 1, 670.34, 32.08, 90.86, 19.89);
  const BANANA = usda('09040', 'Bananas, raw', 'medium, 118 g', 1, 105.02, 1.29, 26.95, 0.39);
  const YOGURT = usda('01256', 'Yogurt, Greek, plain, nonfat', 'container, 170 g', 1, 100.3, 17.32, 6.12, 0.66);
  const BAGEL = usda('18001', 'Bagels, plain, enriched, with calcium propionate (includes onion, poppy, sesame)', 'bagel, 99 g', 1, 261.36, 10.45, 51.86, 1.31);
  const SALMON = usda('15237', 'Fish, salmon, Atlantic, farmed, cooked, dry heat', '3 oz, 85 g', 2, 175.1, 18.79, 0, 10.5);
  const RICE = usda('20045', 'Rice, white, long-grain, regular, enriched, cooked', 'cup, 158 g', 1, 205.4, 4.25, 44.51, 0.44);
  const PIZZA = usda('21299', 'Fast Food, Pizza Chain, 14" pizza, cheese topping, regular crust', 'slice, 107 g', 2, 284.62, 12.19, 35.66, 10.37);
  const at = (back, hour, minute = 0) => { const d = new Date(); d.setDate(d.getDate() - back); d.setHours(hour, minute, 0, 0); return d.getTime(); };
  let ids = 0;
  const logged = (meal, back, hour, list) => list.map(f => ({ id: `ex${++ids}`, meal, ...f, t: at(back, hour, ids % 50) }));
  function example({ today: foods = false, watch = false, week = false }) {
    // "Log again" offers what was eaten at this time of day on earlier days
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    const now = h < 10.5 ? 'breakfast' : h < 15 ? 'lunch' : h >= 17 && h < 21.5 ? 'dinner' : 'snacks';
    const days = {};
    const past = [
      [[BURRITO], [SALMON, RICE], [YOGURT, BAGEL, PIZZA], 390],
      [[BAGEL], [SPAGHETTI], [YOGURT, PIZZA, BAGEL], 300],
      [[BURRITO], [PIZZA], [SPAGHETTI, BAGEL], 500],
      [[BAGEL], [SALMON, RICE], [YOGURT, SPAGHETTI, BAGEL], 330],
      [[BURRITO], [SPAGHETTI], [PIZZA, RICE, BAGEL], 360],
      [[BAGEL], [PIZZA], [SPAGHETTI, BURRITO], 480],
    ];
    past.forEach(([lunch, dinner, extra, burned], i) => {
      const back = i + 1;
      days[today(-back)] = {
        foods: [...logged(back < 3 ? now : 'breakfast', back, 8, [EGGS, TOAST, COFFEE]),
          ...logged(back < 3 ? now : 'snacks', back, 10, [BANANA]), ...logged('lunch', back, 12, lunch),
          ...logged('dinner', back, 19, dinner), ...logged('snacks', back, 16, extra)],
        burn: burned ? { active: { v: burned, src: 'health', edited: false, t: at(back, 21) }, resting: null, total: null } : null,
        workouts: [],
      };
    });
    if (foods) {
      days[today()] = {
        foods: [...logged('breakfast', 0, 8, [EGGS, TOAST, BUTTER, COFFEE]), ...logged('lunch', 0, 12, [BURRITO]), ...logged('dinner', 0, 19, [SPAGHETTI])],
        burn: watch ? { active: { v: 512, src: 'health', edited: false, t: at(0, 9, 30) }, resting: null, total: null } : null,
        workouts: [],
      };
      // the week picture shows a whole day, with its burning
      if (week) {
        days[today()].foods.push(...logged('snacks', 0, 20, [PIZZA, BANANA]));
        days[today()].burn = { active: { v: 300, src: 'health', edited: false, t: at(0, 9, 30) }, resting: null, total: null };
      }
    }
    const weights = {};
    [[29, 182.3], [27, 183.0], [25, 181.8], [23, 182.6], [21, 183.4], [19, 182.0], [16, 181.4], [14, 182.8], [12, 182.2], [10, 181.2], [8, 182.9], [5, 181.9], [3, 182.7], [1, 182.3]]
      .forEach(([back, kg]) => { weights[today(-back)] = { kg: Math.round(kg * 453.59237) / 1000, src: 'typed', t: at(back, 7) }; });
    return { version: 3, settings: { goal: 2000, seenFirstRun: true }, days, weights, meals: [] };
  }
  const store = (name, what) => async () => {
    await P().saveState({ json: JSON.stringify(example(what)) });
    say(name, true);
  };
  steps.storeMorning = store('storeMorning', {});
  steps.storeEvening = store('storeEvening', { today: true });
  steps.storeWatch = store('storeWatch', { today: true, watch: true });
  steps.storeWeek = store('storeWeek', { today: true, week: true });

  const box = document.getElementById('buttons');
  for (const [name, fn] of Object.entries(steps)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = async () => {
      out.textContent = `running ${name}`;
      try { await fn(); } catch (e) { say(name, false, String((e && e.message) || e)); }
    };
    box.appendChild(b);
  }
})();
