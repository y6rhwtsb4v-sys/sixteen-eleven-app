// Puts the app's name into the listing text and the two web pages, and checks Apple's limits.
//   node store/build-text.mjs
// writes store/build/metadata (for the upload lane) and store/site (to publish).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const name = which => execFileSync('node', [path.join(here, '../scripts/app-name.mjs'), which], { encoding: 'utf8' });
const style = fs.readFileSync(path.join(here, 'text/site/style.css'), 'utf8');
const words = { '{APP_NAME}': name('full'), '{STORE_NAME}': name('store') };
const fill = text => text.replace(/\{APP_NAME\}|\{STORE_NAME\}/g, k => words[k]).replace('{STYLE}', () => style);

const LIMITS = { name: 30, subtitle: 30, promotional_text: 170, description: 4000, keywords: 100, review_notes: 4000 };
const out = path.join(here, 'build/metadata');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'en-US'), { recursive: true });
fs.mkdirSync(path.join(out, 'review_information'), { recursive: true });
let bad = 0;
for (const [field, limit] of Object.entries(LIMITS)) {
  const text = fill(fs.readFileSync(path.join(here, `text/en-US/${field}.txt`), 'utf8')).trim();
  const length = field === 'keywords' ? Buffer.byteLength(text) : [...text].length;
  console.log(`${field}: ${length}/${limit}`);
  if (length > limit) bad++;
  if (['name', 'subtitle', 'keywords'].includes(field) && /\bfree\b|[$£€]/i.test(text)) { console.log(`${field} names a price`); bad++; }
  const file = field === 'review_notes' ? 'review_information/notes.txt' : `en-US/${field}.txt`;
  fs.writeFileSync(path.join(out, file), text + '\n');
}
// the pages' addresses go in once the owner has published them
for (const [field, env] of [['privacy_url', 'PRIVACY_URL'], ['support_url', 'SUPPORT_URL']]) {
  if (process.env[env]) fs.writeFileSync(path.join(out, `en-US/${field}.txt`), process.env[env] + '\n');
}
fs.mkdirSync(path.join(here, 'site'), { recursive: true });
for (const page of ['privacy.html', 'support.html']) {
  fs.writeFileSync(path.join(here, 'site', page), fill(fs.readFileSync(path.join(here, 'text/site', page), 'utf8')));
}
if (bad) process.exit(1);
