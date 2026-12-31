// "Tip sum": three tips sold by the App Store. A tip unlocks nothing, and nothing else in the app mentions it.
import { h } from './dom.js';
import { row } from './parts.js';
import { APP_NAME } from '../name.js';
import { native, onTipDone, haptic } from '../native.js';

const TIPS = [['banana', 'A banana'], ['coffee', 'A coffee'], ['burrito', 'A burrito']].map(([k, name]) => [`com.tyrellpowe.nononsensecal.tip.${k}`, name]);
const SAID = {
  done: 'Thank you. Really.',
  pending: 'Waiting for approval. Thank you already.',
  failed: "The App Store didn't answer. Nothing was charged.",
};

// A page for the settings sheet. Prices are the store's own words.
export function tipPage() {
  let prices = null, asked = false, said = null, busy = false;
  return ctx => {
    ctx.title('Tip sum.', { done: 'Done' });
    const sheet = ctx.sheet;
    const redraw = () => { if (!sheet.closed && sheet.body.querySelector('[data-tip]')) sheet.refresh(); };
    ctx.onLeave(onTipDone(() => { said = 'done'; redraw(); }));
    const buy = async id => {
      if (busy) return;
      busy = true;
      let result = 'failed';
      try { result = (await native.tip({ id }))?.result || 'failed'; } catch { /* said below */ }
      busy = false;
      if (!SAID[result]) return; // cancelled
      said = result;
      if (result === 'done') haptic('success');
      redraw();
    };
    const none = prices && !prices.size;
    ctx.body.append(
      h('p', { class: 'para', 'data-tip': true, role: said ? 'status' : null }, said ? SAID[said]
        : `${APP_NAME} is free and nothing is locked. If it earns its place on your phone, you can tip the person who made it. A tip unlocks nothing.`),
      ...(none ? [h('p', { class: 'note', role: 'status' }, "The App Store isn't answering right now.")]
        : TIPS.filter(([id]) => !prices || prices.has(id)).map(([id, name]) => row({
          title: name, value: prices ? h('b', null, prices.get(id)) : null, onclick: prices ? () => buy(id) : undefined,
        }))));
    if (!asked) {
      asked = true;
      // the plugin answers { tips: [...] }, the browser stand-in a plain list
      const got = list => { prices = new Map((Array.isArray(list) ? list : list?.tips ?? []).filter(t => t?.price && TIPS.some(([id]) => id === t.id)).map(t => [t.id, String(t.price)])); redraw(); };
      native.tips().then(got, () => got([]));
    }
  };
}
