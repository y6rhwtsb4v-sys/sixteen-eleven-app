// The page shown while a picture is being read, and the one reader that does it.
import { h } from './dom.js';
import { textButton } from './parts.js';
import { createReader, hasSimd, TOO_OLD } from '../reader.js';
import { loadImage, vision, CANNOT_OPEN } from '../native.js';

// Push a progress page that runs `work(img, reader, options, hash)`; it replaces itself with what that returns.
export function readPicture(sheet, path, { title, work, failed }) {
  let reader = null, abort = new AbortController(), dead = false;
  const stop = () => { dead = true; abort.abort(); reader?.close(); reader = null; };
  sheet.push(ctx => {
    ctx.title(title);
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Reading progress' });
    const what = h('p', { class: 'note', role: 'status' }, 'Getting ready');
    ctx.body.append(what, bar, textButton('Stop reading', () => { stop(); sheet.pop(); }, { class: 'txt block-link' }));
    ctx.onLeave(() => { if (!done) stop(); });
  });
  let done = false;
  (async () => {
    try {
      const [{ img, hash }, seen] = await Promise.all([loadImage(path), vision(path)]);
      if (dead) return;
      if (!hasSimd()) throw Object.assign(new Error(TOO_OLD), { userMessage: TOO_OLD });
      reader = createReader();
      const next = await work(img, reader, {
        vision: seen, signal: abort.signal,
        onProgress: (f, t) => { const b = sheet.body.querySelector('progress'); if (b) { b.value = f; const p = sheet.body.querySelector('[role="status"]'); if (p.textContent !== t) p.textContent = t; } },
      }, hash);
      if (dead || sheet.closed) return;
      done = true;
      reader?.close();
      sheet.replace(next);
    } catch (e) {
      if (dead || sheet.closed || e?.name === 'AbortError') return;
      console.error(e);
      done = true;
      reader?.close();
      sheet.replace(failed(e.userMessage || CANNOT_OPEN));
    }
  })();
}
