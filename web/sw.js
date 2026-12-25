'use strict';
// Cache only this game's resources, even on a shared github.io origin.
const prefix = 'orbipom:' + self.registration.scope + ':';
const cacheName = prefix + '11';
const files = [
  './index.html',
  './style.css',
  './manifest.json',
  './src/roguelike.js',
  './src/game.js',
  './src/achievements.js',
  './src/app.js',
  './src/vga.js',
  './assets/vga.png',
  './src/audio.js',
  './vendor/qrcode.min.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/bg-christmas.webp',
  './assets/bg-maple-onsen.webp',
  './assets/bg-glowwood.webp',
  './assets/bg-beach.webp',
  './assets/bg-clouds.webp',
  './assets/sky.webp',
  './assets/bg-aurora-rail.webp',
  './assets/bg-lantern-river.webp',
  './assets/title.webp',
  ...Array.from({ length: 9 }, (_, n) => './assets/p' + (n + 1) + '.webp'),
];
// BGM is cached on demand after first playback so initial install stays fast.
const runtimeFiles = ['./assets/bgm-xiangjianhuan.mp3'];
const full = (path) => new URL(path, self.registration.scope).href;
const known = new Set([...files, ...runtimeFiles].map(full));
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(cacheName).then((cache) =>
      Promise.all(
        files.map((f) =>
          fetch(new Request(f, { cache: 'no-cache' })).then((res) => {
            if (!res.ok) throw new Error('Precache failed: ' + f);
            return cache.put(full(f), res);
          }),
        ),
      ),
    ),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(prefix) && k !== cacheName).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const req = new URL(event.request.url);
  req.search = '';
  req.hash = '';
  const key = req.href === full('./') ? full('./index.html') : req.href;
  if (!known.has(key)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      try {
        const response = await fetch(event.request, { cache: 'no-cache' });
        if (response.ok) {
          try {
            await cache.put(key, response.clone());
          } catch {}
          return response;
        }
        return (await cache.match(key)) || response;
      } catch {
        return (await cache.match(key)) || Response.error();
      }
    })(),
  );
});
