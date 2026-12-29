// Offline-Cache: sofort aus dem Cache antworten, im Hintergrund aktualisieren.
// Neue Versionen erscheinen dadurch beim übernächsten Öffnen.
const CACHE = 'kreuzwort-4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'generator.js', 'words.json', 'manifest.webmanifest', 'logo.svg',
  'apple-touch-icon.png', 'checkstdu-180.png', 'checkstdu-192.png', 'checkstdu-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Nur eigene alte Caches löschen: auf github.io teilen sich alle Projekte eine Domain.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('kreuzwort-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request.url, { cache: 'no-cache' })
      .then(r => { if (r.ok) return cache.put(e.request, r.clone()).then(() => r); return r; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  })());
});
