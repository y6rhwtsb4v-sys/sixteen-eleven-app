// Every fitness and label picture through the real engine in Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { openEngine, dataUrl, root } from './harness.mjs';
import { buildTest } from '../tools/build-test.mjs';
import { judgeFitness, judgeLabel, printReport } from './judge.mjs';

await buildTest();
const only = process.argv[2];
const engine = await openEngine();
const rows = [];
for (const kind of ['fitness', 'labels']) {
  const dir = path.join(root, 'fixtures', kind);
  const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
  for (const file of fs.readdirSync(dir).filter(f => /\.(png|jpg)$/.test(f)).sort()) {
    if (only && !file.includes(only)) continue;
    const name = file.replace(kind === 'fitness' ? /__(photo|small)(?=\.)/ : /_photo(?=\.)/, '').replace(/\.\w+$/, '');
    const started = Date.now();
    const got = await engine.page.evaluate(async ([url, k]) => {
      const img = await CT.decodeImage(await (await fetch(url)).blob());
      const reader = (window.reader ||= CT.createReader());
      const now = new Date(2026, 11, 30, 12);
      return k === 'fitness' ? reader.readFitness(img, { now }) : reader.readLabel(img);
    }, [dataUrl(path.join(dir, file)), kind]);
    const found = kind === 'fitness' ? judgeFitness(file, truth[name], got) : judgeLabel(file, truth[name], got);
    rows.push(...found.map(r => ({ ...r, ms: Date.now() - started })));
    if (process.env.DEBUG) console.log(file, JSON.stringify(got, (k, v) => (['box', 'labelBox'].includes(k) ? undefined : v)));
  }
}
if (engine.errors.length) console.log('page errors:', engine.errors);
await engine.close();
process.exit(printReport(rows) && !engine.errors.length ? 0 : 1);
