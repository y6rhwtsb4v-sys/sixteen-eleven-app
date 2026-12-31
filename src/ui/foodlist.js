// The bundled food list, loaded once.
import { getAsset } from '../assets.js';
import * as foods from '../foods.js';

let index = null, loading = null;
export function foodIndex() {
  if (index) return Promise.resolve(index);
  loading ||= getAsset('foods.json').then(text => (index = foods.buildIndex(JSON.parse(text)))).finally(() => { loading = null; });
  return loading;
}
export const indexNow = () => index;
