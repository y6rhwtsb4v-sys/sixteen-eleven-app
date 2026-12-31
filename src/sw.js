// Keeps the whole app on the device so it opens with no network. VERSION and FILES are filled in by the build.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'calorie-tracker-' + VERSION;
const PAGE = 'index.html';

// A browser refuses a redirected response as the answer to a page load, and many hosts redirect
// /index.html to /. So only clean copies are kept or handed out.
async function clean(response) {
  if (!response.redirected) return response;
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers });
}

async function install() {
  // Fetch everything first: if any file fails, this version is not stored and never takes over.
  const got = await Promise.all(FILES.map(async file => {
    const response = await fetch(new Request(file, { cache: 'reload' }));
    if (!response.ok) throw new Error('could not store ' + file);
    return [file, await clean(response)];
  }));
  const cache = await caches.open(CACHE);
  for (const [file, response] of got) {
    if (file === PAGE) await cache.put('./', response.clone());
    await cache.put(file, response);
  }
}

self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('calorie-tracker-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => { if (event.data === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const navigation = event.request.mode === 'navigate' && url.href.startsWith(self.registration.scope);
    const hit = navigation ? await cache.match(PAGE) : await cache.match(event.request, { ignoreSearch: true });
    if (hit) return hit;
    return navigation ? clean(await fetch(url.href)) : fetch(event.request);
  }));
});
