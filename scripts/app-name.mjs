// The visible name of the app, from one place: src/name.js when it is there
// (APP_NAME, and SHORT_NAME for under the icon), else the constant below.
//   node scripts/app-name.mjs        full name
//   node scripts/app-name.mjs short  name under the icon
//   node scripts/app-name.mjs store  name in the App Store (30 characters at most)
const PLACEHOLDER = 'Eat Sum';
const STORE_NAME = 'Eat Sum: Calorie Counter';

let name = {};
try { name = await import('../src/name.js'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const full = name.APP_NAME || PLACEHOLDER;
const which = { short: name.SHORT_NAME || full, store: name.STORE_NAME || STORE_NAME };
process.stdout.write(which[process.argv[2]] || full);
