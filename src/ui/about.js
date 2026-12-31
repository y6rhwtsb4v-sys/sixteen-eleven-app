// Where the numbers come from, privacy, and licences.
import { h } from './dom.js';
import { APP_NAME } from '../name.js';
import { SOURCES, ESTIMATE_NOTE } from './logic.js';

const part = (title, ...text) => [h('h3', { class: 'from' }, title), ...text.map(t => h('p', { class: 'para selectable' }, t))];

export function sourcesPage(ctx) {
  ctx.title('Where the numbers come from', { done: 'Done' });
  ctx.body.append(h('p', { class: 'para' }, 'Every number is one you typed, one read from your picture, one from a named source, or one worked out from those. Where something is unknown, it says so.'),
    ...part('Foods', 'USDA National Nutrient Database for Standard Reference, Release 28 (2015). Public domain. It is on your phone.'),
    ...part('Barcodes and brands', 'Open Food Facts, entered by volunteers, under the Open Database Licence (ODbL). Check it against the package.'),
    ...part('Burned calories', 'Your screenshot, Apple Health, or your typing. Trackers estimate: in a 2017 Stanford test of seven wristbands, even the most accurate was off by 27% on average.'),
    ...part('Work it out for me, with only workouts or nothing tracked', `${SOURCES.maintenance.name}. ${SOURCES.maintenance.url}`),
    ...part('Work it out for me, with all active calories tracked', `${SOURCES.resting.name}. ${SOURCES.resting.url}`),
    h('p', { class: 'note' }, ESTIMATE_NOTE),
    ...part('What you really burn', `Average eaten minus the trend in your weight, at 7,700 calories per kg. That is a rule of thumb: it fits best for people with more body fat and overstates for lean people. ${SOURCES.realBurn.name}. ${SOURCES.realBurn.url}`));
}

export function privacyPage(ctx) {
  ctx.title('Privacy', { done: 'Done' });
  ctx.body.append(
    h('p', { class: 'para' }, `${APP_NAME} has no account, no ads, no purchases and no analytics.`),
    ...part('What stays on your phone', "Your log, weights, saved meals and settings. Screenshots and photos are read on the phone and aren't uploaded or kept in the log. Your phone's own backups may include the app's data."),
    ...part('When it goes online', "Only when you scan or type a barcode, or tap Search brands online. The barcode number or the words you typed are then sent to Open Food Facts. Nothing else about you is sent with them, though any website can see the address your connection comes from."),
    ...part('Apple Health', 'Only if you connect it. The app reads active and resting energy, workouts and weight, as you allow. It never writes to Health.'),
    ...part('Backups and spreadsheets', 'A file you save goes only where you send it.'));
}

export function licencesPage(ctx) {
  ctx.title('Licences', { done: 'Done' });
  const text = h('pre', { class: 'licences selectable' }, 'Loading.');
  ctx.body.append(text);
  fetch('NOTICES.txt').then(r => (r.ok ? r.text() : Promise.reject())).then(t => { text.textContent = t; }).catch(() => { text.textContent = "The licence texts couldn't be loaded."; });
}
