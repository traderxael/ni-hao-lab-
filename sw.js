/* NiHao Lab · Service Worker: la app funciona sin internet tras la 1ª visita */
const CACHE = 'nihao-v10';
const HANZI_WRITER_ORIGIN = 'https://cdn.jsdelivr.net';
const HANZI_WRITER_SCRIPT = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3.5.0/dist/hanzi-writer.min.js';
const HANZI_WRITER_INTEGRITY = 'sha384-p2WzfM2NW1JYnm3bFTXjUZyzgPx3NMnP4qIJN5M+PqItIAWRvwKyM7f/ZdFLFUad';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'store.js',
  'vocab.js',
  'cultura.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-180.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(async cache => {
      await cache.addAll(ASSETS);
      try {
        const response = await fetch(HANZI_WRITER_SCRIPT, {
          mode: 'cors',
          integrity: HANZI_WRITER_INTEGRITY,
          credentials: 'omit',
          referrerPolicy: 'no-referrer'
        });
        if (response.ok) await cache.put(HANZI_WRITER_SCRIPT, response);
      } catch (_) { /* La app principal se instala aunque falle la guía externa. */ }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(async keys => {
      const current = await caches.open(CACHE);
      for (const key of keys.filter(key => key.startsWith('nihao-v') && key !== CACHE)) {
        const previous = await caches.open(key);
        for (const request of await previous.keys()) {
          const url = new URL(request.url);
          if (url.origin === HANZI_WRITER_ORIGIN &&
              url.pathname.startsWith('/npm/hanzi-writer-data@2.0/') &&
              url.pathname.endsWith('.json') && !(await current.match(request))) {
            const response = await previous.match(request);
            if (response) await current.put(request, response);
          }
        }
        await caches.delete(key);
      }
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const requestUrl = new URL(e.request.url);
  const sameOrigin = requestUrl.origin === location.origin;
  const hanziResource = requestUrl.origin === HANZI_WRITER_ORIGIN &&
    (requestUrl.href === HANZI_WRITER_SCRIPT || requestUrl.pathname.includes('/hanzi-writer-data@'));
  if (!sameOrigin && !hanziResource) return; // Google Fonts etc.: directo a red, sin caché
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        if (res && res.ok && (sameOrigin || res.type === 'cors')) {
          const cp = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, cp));
        }
        return res;
      }).catch(() => sameOrigin ? caches.match('index.html') : Promise.reject(new Error('Sin conexión')));
    })
  );
});
