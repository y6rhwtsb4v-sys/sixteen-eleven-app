// Builds the app into dist/app/: a page, one script, one stylesheet, the number face, the food list and the
// reading files. It is loaded as files, from a local web server or from capacitor://localhost.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTest } from './build-test.mjs';
import { APP_NAME } from '../src/name.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...a) => path.join(root, ...a);
const read = f => fs.readFileSync(p(f), 'utf8');

// Library files carry comments and default download addresses that are never used (every path is given).
// Strip them, so the shipped code names no other server.
const unlink = s => s.replace(/\/\/# sourceMappingURL=\S+/g, '')
  .replace(/https:\/\/(cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)[^"'`\s)]*/g, 'blocked:');

const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' blob: data: https://world.openfoodfacts.org https://search.openfoodfacts.org",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const READER_TEXT = ['tesseract-core.wasm.js', 'tesseract-worker.min.js'];
const READER_BYTES = ['eng.traineddata.gz', 'zxing_reader.wasm'];

function notices(version) {
  const licence = f => read('vendor/licenses/' + f).trim();
  return [
    `${APP_NAME} ${version} uses the following data and software.`,
    'USDA National Nutrient Database for Standard Reference, Release 28 (2015). U.S. Department of Agriculture, Agricultural Research Service. Public domain.',
    'Open Food Facts: product data used for barcode lookups and brand searches, available under the Open Database Licence (ODbL).',
    'Tesseract.js, tesseract.js-core and Tesseract, with English language data: Apache License 2.0.',
    'zxing-wasm (MIT License), which contains ZXing-C++ (Apache License 2.0).',
    'Anybody typeface: SIL Open Font License 1.1.',
    'Capacitor: MIT License.',
    ...fs.readdirSync(p('vendor/licenses')).sort().map(f => `\n===== ${f} =====\n${licence(f)}`),
  ].join('\n\n') + '\n';
}

export async function buildAll() {
  const version = JSON.parse(read('package.json')).version;
  const out = p('dist/app');
  fs.rmSync(p('dist'), { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });

  const bundle = (await build({
    entryPoints: [p('src/main.js')], bundle: true, format: 'iife', target: 'safari15',
    write: false, legalComments: 'none', charset: 'utf8', define: { APP_VERSION: JSON.stringify(version) },
  })).outputFiles[0].text;
  const app = [unlink(read('vendor/tesseract.min.js')), unlink(read('vendor/zxing-reader.js')), bundle].join('\n;\n');

  const put = (name, content) => fs.writeFileSync(path.join(out, name), content);
  put('index.html', read('src/index.html').replace('__CSP__', () => CSP).replace('__NAME__', () => APP_NAME));
  put('app.js', app);
  put('style.css', read('src/style.css'));
  put('nnc-number.woff2', fs.readFileSync(p('vendor/fonts/nnc-number.woff2')));
  put('NOTICES.txt', notices(version));
  put('assets/foods.json', fs.readFileSync(p('src/generated/foods.json')));
  for (const name of READER_TEXT) put('assets/' + name, unlink(read('vendor/' + name)));
  for (const name of READER_BYTES) put('assets/' + name, fs.readFileSync(p('vendor', name)));

  await buildTest();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildAll();
