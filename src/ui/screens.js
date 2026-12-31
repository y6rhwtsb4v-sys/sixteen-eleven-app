// Every way into a sheet, in one place, so that screens can reach each other.
import { createAdd } from './add.js';
import { createMeal } from './meal.js';
import { createEditors } from './edit.js';
import { createBurned } from './burned.js';
import { bigKey } from './parts.js';
import { toast } from './toast.js';

export function createScreens(app) {
  const screens = { toast, bigKey };
  screens.addFood = createAdd(app, screens);
  screens.meal = createMeal(app);
  screens.burned = createBurned(app);
  Object.assign(screens, createEditors(app));
  for (const name of ['progress', 'settings', 'goal', 'firstRun', 'scan', 'photo', 'saveDamaged']) {
    screens[name] ||= () => toast('Not built yet');
  }
  return screens;
}
