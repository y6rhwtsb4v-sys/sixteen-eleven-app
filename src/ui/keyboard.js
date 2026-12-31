// Keeps the bottom key on top of the keyboard. --kb is how much of the page the keyboard covers.
export function watchKeyboard() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  let native = 0, full = window.innerHeight, width = window.innerWidth;
  const apply = () => {
    const fromView = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    // The app's web view may or may not shrink itself; only add what it has not already given up.
    const fromNative = native ? Math.max(0, native - (full - window.innerHeight)) : 0;
    const kb = Math.round(Math.max(fromView, fromNative));
    root.style.setProperty('--kb', kb + 'px');
    root.classList.toggle('kb-up', kb > 60 || native > 0);
    if (window.scrollY) window.scrollTo(0, 0);
  };
  vv?.addEventListener('resize', apply);
  vv?.addEventListener('scroll', apply);
  // The web view may shrink before it says the keyboard is coming: remember the tallest it has been.
  window.addEventListener('resize', () => {
    if (window.innerWidth !== width) { width = window.innerWidth; full = window.innerHeight; } else full = Math.max(full, window.innerHeight);
    apply();
  });
  window.addEventListener('keyboardWillShow', ev => { native = ev.keyboardHeight || 0; apply(); });
  window.addEventListener('keyboardWillHide', () => { native = 0; apply(); });
  apply();
}
