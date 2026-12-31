// Bump VERSION on each release. Scope the cache so multiple GitHub Pages apps can coexist.
const VERSION = '2026.12-r7';
const PREFIX = 'koto-shell-' + self.registration.scope + '-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './index.html', './style.css', './manifest.webmanifest', './app.js', './engine.js',
  './icons.js', './words.js', './kanji.js', './grammar.js', './chunks.js', './reading.js', './scenes.js',
  './assets/fuji.webp', './assets/mobile.webp', './assets/kyoto.webp', './assets/objects.webp', './assets/crane.png',
  './assets/dm-sans-400.woff', './assets/dm-sans-700.woff', './assets/lora-700.woff',
  './assets/lora-400.woff', './assets/icon-180.png', './assets/icon-192.png', './assets/icon-512.png'
];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const store = await caches.open(CACHE);
    await store.addAll(FILES.map(file => new Request(file, {cache: 'reload', credentials: 'same-origin'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  const relative = url.href.slice(self.registration.scope.length).split('?')[0];
  const path = (relative === '' || relative === 'index.html') ? './index.html' : './' + relative;
  if(!FILES.includes(path)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(path)) || fetch(request)));
});
self.addEventListener('message', event => {
  if(event.data !== 'CHECK') return;
  event.waitUntil((async () => {
    const store = await caches.open(CACHE);
    const keys = await store.keys();
    event.ports[0]?.postMessage({ready:keys.length >= FILES.length, version:VERSION});
  })());
});
