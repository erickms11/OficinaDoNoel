const CACHE_NAME = 'oficina-do-noel-v11';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/logo.png',
  './assets/floor_tile.png',
  './assets/day_win.jpg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './src/main.js',
  './src/game.js',
  './src/gallery3d.js',
  './src/config.js',
  './src/iso.js',
  './src/audio.js',
  './src/ui.js',
  './src/sprites.js',
  './src/models3d.js',
  './src/renderer3d.js',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/addons/loaders/GLTFLoader.js',
  './vendor/three/addons/utils/SkeletonUtils.js',
  './vendor/three/addons/utils/BufferGeometryUtils.js',
  './vendor/three/addons/environments/RoomEnvironment.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Heavy immutable assets (.glb, .mp3, .jpg, .png): Cache-First for instant reloads & offline play
  if (/\.(glb|mp3|ogg|wav|jpg|jpeg|png|webp)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  // App shell (HTML/CSS/JS): Network-First bypassing HTTP cache so updates ALWAYS arrive immediately
  event.respondWith(
    fetch(req, { cache: 'no-store' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
