// Builds the single file, the hosted folder, the phone zip and the test bundle.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildTest } from './build-test.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...a) => path.join(root, ...a);
const read = f => fs.readFileSync(p(f), 'utf8');
const bin = f => fs.readFileSync(p(f));
const escScript = s => s.replace(/<\/script/gi, '<\\/script');

// Library files carry comments and default download addresses that are never used (every path is given).
// Strip them, so the shipped code names no other server.
const unlink = s => s.replace(/\/\/# sourceMappingURL=\S+/g, '')
  .replace(/https:\/\/(cdn\.jsdelivr\.net|fastly\.jsdelivr\.net|unpkg\.com)[^"'`\s)]*/g, 'blocked:');

const bundle = async () => (await build({ entryPoints: [p('src/main.js')], bundle: true, format: 'iife', target: 'es2020', minify: false, write: false, legalComments: 'none', charset: 'utf8' })).outputFiles[0].text;

const assets = {
  'tesseract-core.wasm.js': ['vendor/tesseract-core.wasm.js', 'text'],
  'tesseract-worker.min.js': ['vendor/tesseract-worker.min.js', 'text'],
  'eng.traineddata.gz': ['vendor/eng.traineddata.gz', 'bytes'],
  'zxing_reader.wasm': ['vendor/zxing_reader.wasm', 'bytes'],
  'foods.json': ['src/generated/foods.json', 'text'],
};
const assetBody = name => {
  const [file, type] = assets[name];
  return type === 'bytes' ? bin(file) : Buffer.from(unlink(read(file)), 'utf8');
};
const fonts = fs.readdirSync(p('vendor/fonts')).filter(f => f.endsWith('.woff2')).sort();
const fontFace = url => fonts.map(f => {
  const [, family, weight] = f.match(/^(.*)-latin-(\d+)-normal/);
  const name = family === 'archivo' ? 'Archivo' : 'Hanken Grotesk';
  return `@font-face{font-family:"${name}";font-style:normal;font-weight:${weight};font-display:swap;src:url(${url(f)}) format("woff2")}`;
}).join('\n');

const CSP_FILE = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src blob: data: https://world.openfoodfacts.org";
const CSP_SITE = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data: https://world.openfoodfacts.org; manifest-src 'self'; base-uri 'none'; form-action 'none'";

function notices() {
  const licence = f => read('vendor/licenses/' + f).trim();
  return [
    'Calorie Tracker 2.0 uses the following data and software.',
    'USDA National Nutrient Database for Standard Reference, Release 28 (2015). U.S. Department of Agriculture, Agricultural Research Service. Public domain.',
    'Open Food Facts: product data used for barcode lookups, available under the Open Database Licence (ODbL).',
    'Tesseract.js, tesseract.js-core and Tesseract, with English language data: Apache License 2.0.',
    'zxing-wasm (MIT License), which contains ZXing-C++ (Apache License 2.0).',
    'Archivo and Hanken Grotesk fonts: SIL Open Font License 1.1.',
    ...fs.readdirSync(p('vendor/licenses')).sort().map(f => `\n===== ${f} =====\n${licence(f)}`),
  ].join('\n\n') + '\n';
}

export async function buildAll() {
  execFileSync('node', [p('tools/build-foods.mjs')], { stdio: 'inherit' });
  if (!fs.existsSync(p('src/icons/icon-512.png'))) execFileSync('node', [p('tools/make-icons.mjs')], { stdio: 'inherit' });
  fs.rmSync(p('dist/site'), { recursive: true, force: true });
  fs.rmSync(p('dist/calorie-tracker-phone.zip'), { force: true });
  fs.mkdirSync(p('dist/site/assets'), { recursive: true });
  fs.mkdirSync(p('dist/site/icons'), { recursive: true });

  const app = [unlink(read('vendor/tesseract.min.js')), unlink(read('vendor/zxing-reader.js')), await bundle()].join('\n;\n');
  const css = read('src/style.css');
  const html = read('src/index.html');
  const fill = (csp, head, scripts) => html.replace('__CSP__', () => csp).replace('__HEAD__', () => head).replace('__SCRIPTS__', () => scripts);

  // one file
  const fileHead = `<style>\n${fontFace(f => 'data:font/woff2;base64,' + bin('vendor/fonts/' + f).toString('base64'))}\n${css}</style>`;
  const inline = Object.keys(assets).map(name => {
    const body = assetBody(name);
    return `<script type="text/plain" id="asset-${name}">${assets[name][1] === 'bytes' ? body.toString('base64') : escScript(body.toString('utf8'))}</script>`;
  }).join('\n');
  // The licence texts travel inside the file as well.
  const single = fill(CSP_FILE, fileHead, `${inline}\n<script type="text/plain" id="notices">${escScript(notices())}</script>\n<script>${escScript(app)}</script>`);
  fs.writeFileSync(p('dist/Calorie Tracker.html'), single);

  // hosted folder
  const files = {};
  const put = (name, content) => { files[name] = content; fs.mkdirSync(path.dirname(p('dist/site', name)), { recursive: true }); fs.writeFileSync(p('dist/site', name), content); };
  put('index.html', fill(CSP_SITE,
    '<link rel="stylesheet" href="style.css">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="icons/icon-192.png">\n<link rel="apple-touch-icon" href="icons/icon-180.png">\n<meta name="apple-mobile-web-app-title" content="Calories">\n<meta name="theme-color" media="(prefers-color-scheme: light)" content="#eceee6">\n<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0f120c">',
    '<script src="app.js"></script>'));
  put('app.js', app);
  put('style.css', fontFace(f => `"assets/${f}"`) + '\n' + css);
  put('manifest.webmanifest', JSON.stringify({
    name: 'Calorie Tracker', short_name: 'Calories', description: 'Food eaten and calories burned, kept on your own device.',
    id: './', start_url: './', scope: './', display: 'standalone', background_color: '#eceee6', theme_color: '#eceee6',
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2));
  for (const name of Object.keys(assets)) put('assets/' + name, assetBody(name));
  for (const f of fonts) put('assets/' + f, bin('vendor/fonts/' + f));
  for (const f of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'maskable-512.png']) put('icons/' + f, bin('src/icons/' + f));
  put('NOTICES.txt', notices());

  const names = Object.keys(files).sort();
  const hash = crypto.createHash('sha256');
  for (const n of names) hash.update(n).update(files[n]);
  hash.update(read('src/sw.js'));
  const sw = read('src/sw.js').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', () => JSON.stringify(names));
  fs.writeFileSync(p('dist/site/sw.js'), sw);

  execFileSync('zip', ['-q', '-r', '-X', p('dist/calorie-tracker-phone.zip'), '.'], { cwd: p('dist/site') });
  await buildTest();
  for (const f of ['dist/Calorie Tracker.html', 'dist/calorie-tracker-phone.zip', 'dist/site/app.js']) console.log(f.padEnd(34), fs.statSync(p(f)).size, 'bytes');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildAll();
