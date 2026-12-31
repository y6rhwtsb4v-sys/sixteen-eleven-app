// Test page: calls every plugin method and says PASS or FAIL for each step.
// It travels only in test builds (and stands in for the app until there is one).
(() => {
  const out = document.getElementById('out');
  const P = () => window.Capacitor.Plugins.NoNonsense;
  const say = (id, ok, detail) => { out.textContent = `RESULT ${id} ${ok ? 'PASS' : 'FAIL'} ${detail || ''}`.slice(0, 600); };
  const dump = async (name, data) => { try { await P().debugDump({ name, text: typeof data === 'string' ? data : JSON.stringify(data) }); } catch {} };
  const args = async () => (await P().info()).args || [];
  const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let lastPick = null;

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
      const good = ok.status === 200 && /^NoNonsenseCal\/\d+\.\d+(\.\d+)? \(official@tyrellpowe\.com\)$/.test(ok.json.agent)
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
      say('healthAsk', a.available === true && r.asked === true);
    },
    async healthEmpty() {
      const d = await P().healthDay({ day: '2001-01-01' });
      const w = await P().healthWeights({ from: '2001-01-01', to: '2001-01-31' });
      say('healthEmpty', d.active === null && d.resting === null && d.workouts.length === 0 && w.weights.length === 0, JSON.stringify(d));
    },
    async healthSeed() {
      const before = await P().healthDay({ day: today() });
      await P().debugHealthSeed({ active: 321, resting: 1500, kg: 70.5 });
      const d = await P().healthDay({ day: today() });
      const w = (await P().healthWeights({ from: today(), to: today() })).weights;
      await dump('health-report.json', { before, d, w });
      const last = w[w.length - 1] || {};
      const added = k => Math.round((d[k] || 0) - (before[k] || 0));
      say('healthSeed', added('active') === 321 && added('resting') === 1500 && last.kg === 70.5 && last.day === today() && last.t > 0,
        `active=${d.active} resting=${d.resting} kg=${last.kg}`);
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
