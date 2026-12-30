// Offline-Cache mit Versionen. Nicht von Hand ändern: "node tools/release.js" trägt die Prüfsummen ein.
// Ändert sich eine Datei, lädt das iPad die neue Version komplett und tauscht sie auf einmal aus.
const FILES = {
  'index.html': 'dcfccc1f7f082c96',
  'style.css': 'a433e4d485534146',
  'phone.css': '8c4c7588307cb954',
  'app.js': '4d7cf3eeb99e3cca',
  'ink.js': '813a5f1d1d8e5596',
  'generator.js': 'acc93f86be83f927',
  'recognizer.js': 'c78efb999aeded9e',
  'model.bin': 'e4d9fa97cbb7cc06',
  'words.json': 'fd6ec38464505065',
  'news.json': '27a87fc91869b14c',
  'manifest.webmanifest': 'bba30bb8c8bb28b9',
  'logo.svg': '07176db5d336faa7',
  'apple-touch-icon.png': 'ad45dcef9f77c580',
  'checkstdu-180.png': 'ad45dcef9f77c580',
  'checkstdu-192.png': 'd447c1e845d11884',
  'checkstdu-512.png': '8ef8b3c753bf157f'
};
const PREFIX = 'kreuzwort-';
const CACHE = PREFIX + Object.values(FILES).join('').replace(/(.{4}).{12}/g, '$1');

async function load(cache, path, sum) {
  const res = await fetch(path, { cache: 'reload' });
  if (!res.ok) throw new Error(path + ' ' + res.status);
  const hash = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  const hex = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  // Passt eine Datei noch nicht (halb verteiltes Update), bricht die Installation ab und die alte Version bleibt.
  if (!hex.startsWith(sum)) throw new Error('Falsche Version: ' + path);
  await cache.put(path === 'index.html' ? './' : path, res);
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(cache => Promise.all(Object.entries(FILES).map(([path, sum]) => load(cache, path, sum))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Nur eigene alte Caches löschen: auf github.io teilen sich alle Projekte eine Domain.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const home = e.request.mode === 'navigate';
  e.respondWith(caches.open(CACHE)
    .then(cache => cache.match(home ? './' : e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
