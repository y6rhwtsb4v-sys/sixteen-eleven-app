// Where the numbers come from, privacy, and licenses.
import { h } from './dom.js';
import { APP_NAME } from '../name.js';
import { SOURCES, ESTIMATE_NOTE } from './logic.js';

const part = (title, ...text) => [h('h3', { class: 'from' }, title), ...text.map(t => h('p', { class: 'para selectable' }, t))];

// A link the phone opens in Safari, shown by the site's name.
const link = (url, about) => h('a', { class: 'source', href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Read ${about} at ${new URL(url).hostname}` }, `Read it at ${new URL(url).hostname.replace(/^www\./, '')}`);
const USDA = 'https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28/';
const STANFORD = 'https://doi.org/10.3390/jpm7020003';

export function sourcesPage(ctx) {
  ctx.title('Where the numbers come from', { done: 'Done' });
  ctx.body.append(h('p', { class: 'para' }, 'Every number is one you typed, one read from your picture, one from a named source, or one worked out from those. Where something is unknown, it says so.'),
    ...part('Foods', 'USDA National Nutrient Database for Standard Reference, Release 28 (2015). Public domain. It is on your phone.'), link(USDA, 'about the USDA database'),
    ...part('Photos of food', "Your iPhone's own picture recognition suggests what the food is, on the phone. It gives names only: you choose the food and the portion, and the calories come from the food list."),
    ...part('Barcodes and brands', 'Open Food Facts, entered by volunteers, under the Open Database License (ODbL). Check it against the package.'), link('https://world.openfoodfacts.org', 'about Open Food Facts'),
    ...part('Burned calories', 'Your screenshot, Apple Health, or your typing. Trackers estimate: in a 2017 Stanford test of seven wristbands, even the most accurate was off by 27% on average.'), link(STANFORD, 'the wristband study'),
    ...part('Work it out for me, with only workouts or nothing tracked', `${SOURCES.maintenance.name}.`), link(SOURCES.maintenance.url, 'the National Academies report'),
    ...part('Work it out for me, with all active calories tracked', `${SOURCES.resting.name}.`), link(SOURCES.resting.url, 'the Mifflin and St Jeor paper'),
    h('p', { class: 'note' }, ESTIMATE_NOTE),
    ...part('What you really burn', `Average eaten minus the trend in your weight, at 7,700 calories per kg. That is a rule of thumb: it fits best for people with more body fat and overstates for lean people. ${SOURCES.realBurn.name}.`), link(SOURCES.realBurn.url, 'the Hall paper'));
}

export function privacyPage(ctx) {
  ctx.title('Privacy', { done: 'Done' });
  ctx.body.append(
    h('p', { class: 'para' }, `${APP_NAME} has no account, no ads and no analytics.`),
    ...part('What stays on your phone', "Your log, weights, saved meals and settings. Screenshots and photos, of labels or of your food, are read on the phone and aren't uploaded or kept in the log. Your phone's own backups may include the app's data."),
    ...part('When it goes online', "Only when you scan or type a barcode, or tap Search brands online. The barcode number or the words you typed are then sent to Open Food Facts. Nothing else about you is sent with them, though any website can see the address your connection comes from. Open Food Facts says it keeps its visit logs, with internet addresses, for up to three years."),
    ...part('Apple Health', 'Only if you connect it. The app reads active and resting energy, workouts and weight, as you allow. It never writes to Health.'),
    ...part('Backups and spreadsheets', 'A file you save goes only where you send it.'),
    ...part('Tips', 'If you leave a tip, Apple handles the payment. We get no name and no payment details.'));
}

export function licencesPage(ctx) {
  ctx.title('Licenses', { done: 'Done' });
  const text = h('pre', { class: 'licences selectable' }, 'Loading.');
  ctx.body.append(text);
  fetch('NOTICES.txt').then(r => (r.ok ? r.text() : Promise.reject())).then(t => { text.textContent = t; }).catch(() => { text.textContent = "The license texts couldn't be loaded."; });
}
