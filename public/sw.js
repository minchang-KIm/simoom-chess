// Offline play: page is network-first, everything else is cache-first and refreshed in the background.
const C = 'simoom-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)); } return r; });
  e.respondWith(e.request.mode === 'navigate' ? net.catch(() => caches.match(e.request)) : caches.match(e.request).then((h) => { if (h) net.catch(() => {}); return h || net; }));
});
