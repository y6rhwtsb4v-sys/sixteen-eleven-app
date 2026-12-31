// Every way into a sheet, in one place, so that screens can reach each other.
import { createAdd } from './add.js';
import { createMeal } from './meal.js';
import { createEditors } from './edit.js';
import { createBurned } from './burned.js';
import { createScan } from './scan.js';
import { createSettings } from './settings.js';
import { createProgress } from './progress.js';
import { createFirstRun } from './firstrun.js';
import { bigKey } from './parts.js';
import { toast } from './toast.js';

export function createScreens(app) {
  const screens = { toast, bigKey };
  screens.addFood = createAdd(app, screens);
  screens.meal = createMeal(app);
  screens.burned = createBurned(app);
  Object.assign(screens, createEditors(app), createScan(app), createProgress(app), createFirstRun(app));
  Object.assign(screens, createSettings(app, screens));
  return screens;
}
