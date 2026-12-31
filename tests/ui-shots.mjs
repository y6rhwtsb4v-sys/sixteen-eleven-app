// Review pictures of every screen, light and dark, at 393x852 with an iPhone's safe areas.
//   node tests/ui-shots.mjs [folder]   (contact sheets are made by tests/ui-sheet.py)
import fs from 'node:fs';
import { serve, chromium, openApp } from './ui-common.mjs';
import { SCREENS, tools } from './ui-screens.mjs';

const out = process.argv[2] || '/tmp/nnc-shots';
fs.mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await chromium.launch();
let bad = 0;
for (const scheme of ['light', 'dark']) {
  let n = 0;
  for (const [name, options, steps] of SCREENS) {
    n++;
    const { page, context, errors } = await openApp(browser, server.url, { ...options, scheme, scale: 2, look: true });
    const t = tools(page);
    try {
      await t.tick();
      if (steps) await steps(t);
      await t.tick(1200);
      await page.screenshot({ animations: 'disabled', path: `${out}/${scheme}-${String(n).padStart(2, '0')}-${name}.png` });
    } catch (e) { bad++; console.log('could not reach', scheme, name, e.message.split('\n')[0]); }
    if (errors.length) { bad++; console.log(scheme, name, errors); }
    await context.close();
  }
}
await browser.close();
server.close();
console.log(`${SCREENS.length} screens, ${bad} problems`);
process.exit(bad ? 1 : 0);
