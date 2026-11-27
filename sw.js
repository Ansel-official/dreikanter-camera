/* Offline shell for Dreikanter Camera. Photos themselves live in IndexedDB. */
const CACHE = 'dreikanter-camera-v1.0.0';
const ASSETS = [
  './',
  './index.html',
  './styles/app.css',
  './styles/print.css',
  './manifest.webmanifest',
  './js/main.js',
  './js/ui/app.js',
  './js/ui/actions.js',
  './js/ui/icons.js',
  './js/core/state.js',
  './js/core/db.js',
  './js/core/gl.js',
  './js/core/lut.js',
  './js/core/color.js',
  './js/core/geometry.js',
  './js/core/exif.js',
  './js/core/plugins.js',
  './js/core/camera.js',
  './plugins/halftone.js',
  './plugins/dust.js',
  './plugins/frame.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './demo/tetons.jpg',
  './demo/tetons-thumb.jpg',
  './demo/saguaro.jpg',
  './demo/saguaro-thumb.jpg',
  './demo/earth.jpg',
  './demo/earth-thumb.jpg',
  './luts/dc-01-feld.cube',
  './luts/dc-02-lake.cube',
  './luts/dc-03-night.cube',
  './luts/dc-04-paper.cube',
  './luts/dc-05-mono.cube',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => cached || Response.error())),
  );
});
