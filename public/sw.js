/* PulseCam app-shell cache. Model weights are stored in their own Cache Storage
   buckets by the on-device AI engines and are never placed in this shell cache. */
const CACHE_NAME = 'pulsecam-shell-v1';
const APP_SHELL = ['/', '/manifest.webmanifest', '/heart.svg', '/pulsecam-192.png', '/pulsecam-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    // Pre-cache the hashed Vite entry JS/CSS on the first online visit so
    // the app shell can open offline without requiring a second refresh.
    const htmlResponse = await fetch('/');
    if (htmlResponse.ok) {
      await cache.put('/', htmlResponse.clone());
      const html = await htmlResponse.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((match) => match[1]);
      await Promise.all(assets.map(async (asset) => {
        try {
          const response = await fetch(asset);
          if (response.ok) await cache.put(asset, response);
        } catch { /* A failed asset fetch will be retried on next online visit. */ }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('pulsecam-shell-') && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('/', response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match('/');
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.svg') || url.pathname.endsWith('.webmanifest') || url.pathname.endsWith('.png')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
