// Wires the screens together.
import { createApp } from './ui/app.js';
import { createDay } from './ui/day.js';
import { createScreens } from './ui/screens.js';
import { watchKeyboard } from './ui/keyboard.js';
import { foodIndex } from './ui/foodlist.js';
import { todayKey } from './dates.js';

async function start() {
  const app = createApp();
  watchKeyboard();
  // Lets :active work on the phone.
  document.addEventListener('touchstart', () => {}, { passive: true });
  document.addEventListener('dragover', ev => ev.preventDefault());
  document.addEventListener('drop', ev => ev.preventDefault());
  await app.load();
  const screens = createScreens(app);
  const day = createDay(app, screens);
  document.getElementById('app').append(day.el);
  app.onRender(day.render);
  app.render({ animate: false });
  // The food list is read ahead, so the first "+ Food" opens as fast as the second.
  setTimeout(() => foodIndex().catch(() => {}), 1000);

  // Left open overnight, "today" moves on. In the background, make sure the log is written.
  let lastToday = todayKey();
  const wake = () => {
    const now = todayKey();
    if (now !== lastToday) {
      if (app.sel === lastToday) app.sel = now;
      lastToday = now;
      app.render({ animate: false });
      app.syncNow();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { app.save(); return; }
    wake();
    app.syncNow();
  });
  window.addEventListener('pagehide', () => app.save());
  window.addEventListener('focus', wake);
  setInterval(wake, 30000);
  // Another tab of the browser version changed the log.
  window.addEventListener('storage', ev => { if (ev.key === 'calorie-tracker-2') app.load().then(() => app.render()); });

  document.documentElement.dataset.ready = 'true';
  // Not over a message about a log that couldn't be read.
  if (!app.state.settings.seenFirstRun && !app.damaged && !app.recovered && !app.saveFailed) screens.firstRun();
  app.syncNow();
}
start();
