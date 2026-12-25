// Offline működés: telepítéskor minden fájl a gyorsítótárba kerül, utána onnan indul az app.
// FONTOS: ha bármelyik fájl változik, növeld a VERSION értékét, különben a telefon a régit futtatja.

const VERSION = 'v2';
const PREFIX = 'monster-naplo-';
const CACHE = PREFIX + VERSION;

const FILES = [
  './',
  './css/style.css',
  './js/app.js',
  './js/backup.js',
  './js/charts.js',
  './js/dates.js',
  './js/db.js',
  './js/dom.js',
  './js/image.js',
  './js/recap-view.js',
  './js/stats-view.js',
  './js/stats.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = request.mode === 'navigate' ? './' : request;
      return (await cache.match(key, { ignoreSearch: true })) ?? fetch(request);
    }),
  );
});
