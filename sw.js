/* Iron Tracker — офлайн-кеш. Меняй версию при обновлении файлов. */
const CACHE = 'iron-tracker-v29';
const ASSETS = [
  './',
  './index.html',
  './theme-init.js',
  './counter.js',
  './goatcounter.js',
  './style.css',
  './app.js',
  './library.js',
  './programs.js',
  './manifest.webmanifest',
  './golos-cyrillic-400.woff2',
  './golos-cyrillic-500.woff2',
  './golos-cyrillic-700.woff2',
  './golos-latin-400.woff2',
  './golos-latin-500.woff2',
  './golos-latin-700.woff2',
  './unbounded-cyrillic-600.woff2',
  './unbounded-latin-600.woff2',
  './jbmono-cyrillic-400.woff2',
  './jbmono-cyrillic-500.woff2',
  './jbmono-cyrillic-700.woff2',
  './jbmono-latin-400.woff2',
  './jbmono-latin-500.woff2',
  './jbmono-latin-700.woff2',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './media-3c3505bf7c02d2bb1aee.webp',
  './media-11ee91be9ff2f5a49c3a.webp',
  './media-3c4b025bdc8d824824b3.webp',
  './media-1f079e15d0d99f1b7967.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // HTML — сначала сеть (обновления прилетают сразу), офлайн — из кеша
  const isHtml = event.request.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('.html');

  if (isHtml) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // CSS/JS/шрифты — сначала сеть, если упало — кеш (чтобы правки не залипали)
  const isCode = /\.(css|js|woff2)$/.test(url.pathname);
  if (isCode) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // картинки и прочее — сначала кеш
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {}));
        }
        return response;
      });
    })
  );
});
