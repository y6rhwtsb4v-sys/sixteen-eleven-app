// One line of news at the bottom, with Undo when something can be taken back.
import { h } from './dom.js';

let el = null, timer = null;
const host = () => [...document.querySelectorAll('dialog[open]:not(.closing)')].pop() || document.body;

export function toast(message, { undo } = {}) {
  hide();
  el = h('div', { class: 'toast', role: 'status' }, h('span', null, message),
    undo ? h('button', { type: 'button', onclick: () => { hide(); undo(); } }, 'Undo') : null);
  host().append(el);
  timer = setTimeout(hide, undo ? 6000 : 3500);
}
export function hide() {
  clearTimeout(timer);
  el?.remove();
  el = null;
}
// A sheet opened or closed: the message moves to whatever is now on top.
export function toastHostChanged() {
  if (el && el.parentElement !== host()) host().append(el);
}
