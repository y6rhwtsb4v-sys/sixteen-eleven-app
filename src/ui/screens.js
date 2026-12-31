// Every way into a sheet, in one place, so that screens can reach each other.
import { createAdd } from './add.js';
import { bigKey } from './parts.js';
import { toast } from './toast.js';

export function createScreens(app) {
  const screens = { toast, bigKey };
  screens.addFood = createAdd(app, screens);
  for (const name of ['burned', 'progress', 'settings', 'goal', 'firstRun', 'scan', 'photo', 'meal', 'mealActions', 'editFood', 'editBurn', 'editWorkout', 'saveDamaged']) {
    screens[name] ||= () => toast('Not built yet');
  }
  return screens;
}
