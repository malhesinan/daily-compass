// Daily Compass service worker: makes the app's files load fast and open offline (to the "Try again" screen).
// - Page (HTML): network first, fall back to the cached copy when offline.
// - Static files (JS/CSS/icons/Google Fonts/the Supabase library in vendor/): cache first (app filenames change on every build).
// - Supabase API calls are not touched. No app data is ever stored here: it lives only in Supabase.
const CACHE = 'daily-compass-v11';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
// The Supabase library: one of the app's own files, loaded by meshari-auth.js from beside itself (same name there).
// index.html does not name it, so it is added to the cache here.
const OWN_LIB = './vendor/supabase-js-2.120.0.js';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const html = await (await fetch('./', { cache: 'no-store' })).text();
    const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((m) => m[1])
      .filter((u) => !u.startsWith('http'));
    await cache.put('./', new Response(html, { headers: { 'Content-Type': 'text/html' } }));
    await cache.addAll(assets.map((u) => new Request(u, { cache: 'reload' })));
    // Kept apart so that a missing file can never stop a new version from installing.
    await cache.add(new Request(OWN_LIB, { cache: 'reload' })).catch(() => {});
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin && !FONT_HOSTS.includes(url.hostname)) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      // no-cache: skip the browser's 10-minute HTTP cache (GitHub Pages) so a new deploy shows up on the next open.
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});
