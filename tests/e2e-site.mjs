// The hosted folder, over http://localhost: installs, keeps working with the server gone, and updates.
// Run against a plain file server and against one that redirects /index.html to / (as many hosts do).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { root, chromium } from './harness.mjs';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', wasm: 'application/wasm', woff2: 'font/woff2', txt: 'text/plain' };
const fixture = path.join(root, 'fixtures/fitness/dark_rings.png');
const step = text => console.log('ok  ' + text);

function serve(dir, redirect, port = 0) {
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (redirect && url.pathname === '/index.html') { res.writeHead(307, { Location: '/' }); res.end(); return; }
    const file = path.join(dir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({
    port: server.address().port,
    stop: () => new Promise(done => { sockets.forEach(s => s.destroy()); server.close(done); }),
  })));
}

async function readImage(page) {
  await page.locator('.bottom [data-act="fitness"]').click();
  await page.locator('#fitness-body input[type="file"]').setInputFiles(fixture);
  await page.locator('#fitness-body .footer .live').waitFor({ timeout: 120000 });
  const values = await page.locator('#fitness-body .reading input[inputmode]').evaluateAll(list => list.map(i => i.value));
  assert.deepEqual(values, ['512', '2,134']);
}

async function scenario(redirect) {
  console.log(`\n== ${redirect ? 'server that redirects /index.html to /' : 'plain server'} ==`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-site-'));
  fs.cpSync(path.join(root, 'dist/site'), dir, { recursive: true });
  let server = await serve(dir, redirect);
  const port = server.port, base = `http://localhost:${port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const problems = [], requests = [];
  context.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (/Content Security|Refused to/i.test(m.text())) problems.push(m.text()); });
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00'));

  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  step('first visit: page loads and the service worker takes over');
  await page.locator('[data-act="settings"]').first().click();
  await page.getByLabel('Daily calorie goal').fill('2000');
  await page.getByRole('button', { name: 'Save goal' }).click();

  for (const url of [base, base + 'index.html', base + '?from=homescreen']) {
    const response = await page.goto(url);
    assert.ok(response.ok(), url);
    assert.match(await page.locator('#label').innerText(), /2,000/);
  }
  step('second visit online (/, /index.html and with a query) loads');

  await server.stop();
  await context.setOffline(true);
  for (const url of [base, base + 'index.html']) {
    await page.goto(url);
    assert.match(await page.locator('#label').innerText(), /2,000/);
  }
  step('server stopped and offline: the app opens, the log is there');
  await readImage(page);
  await page.locator('#fitness-close').click();
  step('offline: read dark_rings.png (512 active, 2,134 total)');

  // a new build
  fs.appendFileSync(path.join(dir, 'app.js'), '\n;document.documentElement.dataset.build="2";\n');
  const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
  fs.writeFileSync(path.join(dir, 'sw.js'), sw.replace(/const VERSION = '[^']+'/, "const VERSION = 'test-build-2'"));
  server = await serve(dir, redirect, port);
  await context.setOffline(false);
  await page.goto(base);
  await page.locator('#update').waitFor({ state: 'visible', timeout: 30000 });
  assert.match(await page.locator('#update').innerText(), /A new version is ready/);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.build), undefined);
  step('changed build: "A new version is ready" appears, old version still running');
  await Promise.all([page.waitForEvent('load'), page.locator('#update-now').click()]);
  await page.waitForFunction(() => document.documentElement.dataset.build === '2');
  assert.match(await page.locator('#label').innerText(), /2,000/);
  const caches = await page.evaluate(() => window.caches.keys());
  assert.deepEqual(caches, ['calorie-tracker-test-build-2']);
  step('Reload: new version runs, saved log still there, old stored copy removed');
  await server.stop();
  await context.setOffline(true);
  await page.goto(base);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.build), '2');
  step('the new version also opens offline');

  const outside = requests.filter(u => !u.startsWith(base) && !/^(data|blob):/.test(u));
  console.log(`requests: ${requests.length}, to anywhere else: ${outside.length}`, outside);
  console.log('page errors and policy violations:', problems);
  assert.equal(outside.length, 0);
  assert.equal(problems.length, 0);
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

// manifest, icons and the phone zip
async function files() {
  console.log('\n== manifest, icons, zip ==');
  const site = path.join(root, 'dist/site');
  const manifest = JSON.parse(fs.readFileSync(path.join(site, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name && manifest.start_url === './' && manifest.scope === './');
  for (const icon of [...manifest.icons, { src: 'icons/icon-180.png', sizes: '180x180' }]) {
    const png = fs.readFileSync(path.join(site, icon.src));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
  step('manifest is valid and every icon has the stated size');
  const list = execFileSync('unzip', ['-Z1', path.join(root, 'dist/calorie-tracker-phone.zip')]).toString().split('\n').filter(n => n && !n.endsWith('/')).sort();
  const want = fs.readdirSync(site, { recursive: true }).filter(n => fs.statSync(path.join(site, n)).isFile()).sort();
  assert.deepEqual(list, want);
  assert.ok(list.includes('index.html'));
  step(`zip holds the ${list.length} files of dist/site, index.html at the top`);
}

await files();
await scenario(false);
await scenario(true);
console.log('\nPASS e2e-site');
