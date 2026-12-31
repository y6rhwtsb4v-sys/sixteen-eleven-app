// A sheet: a <dialog> drawn from the bottom, with pages that can be pushed and popped inside it.
// It follows the finger down and closes past a quarter of its height.
import { h, icon, clear, nextId } from './dom.js';
import { textButton } from './parts.js';
import { toastHostChanged } from './toast.js';

export function openSheet(first, { onClose, name = '' } = {}) {
  const grab = h('div', { class: 'grab', 'aria-hidden': 'true' });
  const head = h('div', { class: 'sheet-head' });
  const body = h('div', { class: 'sheet-body' });
  const foot = h('div', { class: 'sheet-foot' });
  const panel = h('div', { class: 'panel', tabindex: '-1' }, grab, head, body, foot);
  const dialog = h('dialog', { class: 'sheet', 'data-sheet': name }, panel);
  const stack = [];
  const opener = document.activeElement;
  let closed = false, leave = [];

  function show(entry, direction) {
    for (const fn of leave.splice(0)) fn();
    const id = nextId('sheet-title');
    const ctx = {
      sheet, head, body, foot,
      onLeave: fn => leave.push(fn),
      // The usual head: back, a title, and the way out.
      title(text, { done = 'Cancel', back = stack.length > 1 } = {}) {
        const title = h('h2', { id }, text);
        dialog.setAttribute('aria-labelledby', id);
        dialog.removeAttribute('aria-label');
        clear(head, back ? backButton() : null, title, textButton(done, () => sheet.close()));
      },
      // A head with no title: back and Cancel.
      plain(label, { done = 'Cancel', back = stack.length > 1 } = {}) {
        dialog.removeAttribute('aria-labelledby');
        dialog.setAttribute('aria-label', label);
        clear(head, back ? backButton() : null, h('span', { class: 'sp' }), textButton(done, () => sheet.close()));
      },
    };
    clear(head); clear(body); clear(foot);
    head.className = 'sheet-head';
    body.scrollTop = 0;
    entry.render(ctx);
    body.scrollTop = entry.scroll || 0;
    if (direction && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    toastHostChanged();
  }
  const backButton = () => h('button', { class: 'ib', type: 'button', 'aria-label': 'Back', onclick: () => sheet.pop() }, icon('left'));

  const sheet = {
    dialog, body,
    get closed() { return closed; },
    push(render) {
      if (stack.length) stack[stack.length - 1].scroll = body.scrollTop;
      stack.push({ render });
      show(stack[stack.length - 1], 1);
    },
    replace(render) {
      stack[Math.max(0, stack.length - 1)] = { render };
      show(stack[stack.length - 1], 1);
    },
    pop(levels = 1) {
      if (stack.length <= levels) return sheet.close();
      stack.splice(stack.length - levels, levels);
      show(stack[stack.length - 1], -1);
    },
    refresh() { const e = stack[stack.length - 1]; e.scroll = body.scrollTop; show(e, 0); },
    close() {
      if (closed) return;
      closed = true;
      for (const fn of leave.splice(0)) fn();
      document.activeElement?.blur?.();
      dialog.classList.add('closing');
      const done = () => {
        if (!dialog.isConnected) return;
        dialog.close();
        dialog.remove();
        toastHostChanged();
        if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
      else { panel.addEventListener('transitionend', done, { once: true }); setTimeout(done, 320); }
      onClose?.();
    },
  };

  dialog.addEventListener('cancel', ev => { ev.preventDefault(); if (stack.length > 1) sheet.pop(); else sheet.close(); });
  dialog.addEventListener('click', ev => { if (ev.target === dialog) sheet.close(); });
  drag(panel, body, sheet);
  document.body.append(dialog);
  // showModal gives the panel the focus, and WebKit scrolls to whatever has it, a moment later. So the panel
  // takes the focus in its final place, unseen, and the slide from below starts two frames on.
  dialog.classList.add('placing');
  dialog.showModal();
  panel.focus({ preventScroll: true });
  sheet.push(first);
  // With a field in focus the phone holds the page still until its keyboard is up, and the slide would be
  // lost in an empty screen. That sheet is simply there, and the keyboard is what moves. (Pages may focus
  // their field in a microtask, so this looks one microtask later.)
  queueMicrotask(() => {
    if (document.activeElement !== panel && panel.contains(document.activeElement)) dialog.classList.replace('placing', 'still');
    else requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.remove('placing')));
  });
  return sheet;
}

// Drag down to close. A scrolled list keeps the finger until it is back at its top.
function drag(panel, body, sheet) {
  let start = null, dy = 0, t0 = 0;
  const begin = (x, y, target) => {
    if (target.closest('input, select, textarea')) return;
    if (body.contains(target)) {
      for (let el = target; el && el !== panel; el = el.parentElement) if (el.scrollTop > 0) return;
    }
    start = { x, y, on: false };
    dy = 0;
    t0 = performance.now();
  };
  const move = (x, y, ev) => {
    if (!start) return;
    const down = y - start.y;
    if (!start.on) {
      if (down < 0 || Math.abs(x - start.x) > Math.abs(down)) { if (Math.abs(down) > 8 || Math.abs(x - start.x) > 8) start = null; return; }
      if (down < 8) return;
      start.on = true;
      panel.classList.add('dragging');
    }
    if (ev.cancelable) ev.preventDefault();
    dy = Math.max(0, down);
    panel.style.transform = `translateY(${dy}px)`;
  };
  const end = () => {
    if (!start) return;
    const was = start.on;
    start = null;
    if (!was) return;
    panel.classList.remove('dragging');
    panel.style.transform = '';
    const fast = dy > 40 && dy / (performance.now() - t0) > 0.6;
    if (dy > panel.offsetHeight / 4 || fast) sheet.close();
  };
  panel.addEventListener('touchstart', ev => { if (ev.touches.length === 1) begin(ev.touches[0].clientX, ev.touches[0].clientY, ev.target); }, { passive: true });
  panel.addEventListener('touchmove', ev => move(ev.touches[0].clientX, ev.touches[0].clientY, ev), { passive: false });
  panel.addEventListener('touchend', end);
  panel.addEventListener('touchcancel', end);
  // With a mouse, the grabber and the head are the handle.
  panel.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'mouse' || !ev.target.closest('.grab, .sheet-head') || ev.target.closest('button')) return;
    begin(ev.clientX, ev.clientY, ev.target);
    const mm = e => move(e.clientX, e.clientY, e);
    const up = () => { end(); removeEventListener('pointermove', mm); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mm);
    addEventListener('pointerup', up);
  });
}
