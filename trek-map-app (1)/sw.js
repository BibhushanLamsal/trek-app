importScripts('config.js');
const SHELL = 'trek-shell-v3', MAP = 'trek-map';
const FILES = ['./', 'index.html', 'app.js', 'geo.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'vendor/maplibre-gl-csp.js', 'vendor/maplibre-gl-csp-worker.js', 'vendor/maplibre-gl.css'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  const list = await (await fetch('treks/list.json', { cache: 'reload' })).json();
  await cache.addAll([...FILES, 'treks/list.json', ...list.map(t => 'treks/' + t.file)]);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('trek-shell') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const url = e.request.url;
    const shell = await (await caches.open(SHELL)).match(url, { ignoreSearch: true });
    if (shell) return shell;
    const map = await caches.open(MAP), key = cacheKey(url);
    const saved = await map.match(key, { ignoreVary: true });
    // Style and tile index: prefer fresh, fall back to the saved copy (also on a very weak signal).
    if (saved && /\/styles\/|\/planet$/.test(url)) {
      try {
        const r = await fetch(e.request, { signal: AbortSignal.timeout(3000) });
        return r.ok ? r : saved;
      } catch { return saved; }
    }
    return saved || fetch(e.request);
  })());
});
