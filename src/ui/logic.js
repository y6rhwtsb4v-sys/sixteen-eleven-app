// The one door to the logic modules.
export { parseEntry, parseMeal, matchMeal } from '../sentence.js';
export { normalPortion, asPortion } from '../foods.js';
export { lookupBarcode, searchBrands, OFF_CREDIT } from '../off.js';
export { suggestFoods } from '../photo.js';
export { maintenance, resting, trend, realBurn, NEED, SOURCES, ESTIMATE_NOTE } from '../estimate.js';

// Photo of a meal ships only if it proves good enough: until the module names foods, the row is not shown.
export const PHOTO_READY = () => !!globalThis.__nncPhoto;
