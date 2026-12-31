// Shared by the browser tests: a blank file:// page with the test-only engine bundle and the reading files inline.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const { chromium } = createRequire('/opt/npm-tools/node_modules/')('playwright');

export async function openEngine(bundle = path.join(root, 'dist-test/engine.js')) {
  const esc = s => s.replace(/<\/script/gi, '<\\/script');
  const v = name => fs.readFileSync(path.join(root, 'vendor', name));
  const asset = (name, body) => `<script type="text/plain" id="asset-${name}">${body}</script>`;
  const html = '<!doctype html><meta charset="utf-8"><title>engine</title>'
    + asset('tesseract-core.wasm.js', esc(v('tesseract-core.wasm.js').toString('utf8')))
    + asset('tesseract-worker.min.js', esc(v('tesseract-worker.min.js').toString('utf8')))
    + asset('eng.traineddata.gz', v('eng.traineddata.gz').toString('base64'))
    + asset('zxing_reader.wasm', v('zxing_reader.wasm').toString('base64'))
    + `<script>${esc(v('tesseract.min.js').toString('utf8'))}</script><script>${esc(v('zxing-reader.js').toString('utf8'))}</script>`
    + `<script>${esc(fs.readFileSync(bundle, 'utf8'))}</script>`;
  const dir = fs.mkdtempSync('/tmp/ct-engine-');
  fs.writeFileSync(path.join(dir, 'engine.html'), html);
  const browser = await chromium.launch();
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(path.join(dir, 'engine.html')).href);
  return { browser, page, errors, close: async () => { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
export const dataUrl = file => `data:image/${file.endsWith('png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(file).toString('base64')}`;
