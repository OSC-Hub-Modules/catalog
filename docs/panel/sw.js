const version = "77d530b5e4950cf4";
const files = ["index.html","favicon.svg","manifest.webmanifest","icon-192.png","icon-512.png","assets/index-CSKPVLPO.css","assets/index-C0ads621.js"];
const scope = self.registration.scope;
const cachePrefix = `osc-hub-shell:${scope}:`;
const cacheName = cachePrefix + version;
const shell = new URL('index.html', scope).href;
const staticFiles = new Set(files.map(file => new URL(file, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...staticFiles])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const address = url.origin + url.pathname;
  if (event.request.mode === 'navigate' && (address === scope || address === shell)) {
    event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then(cache => cache.match(shell))));
  } else if (staticFiles.has(address)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(address) || fetch(event.request)));
  }
});
