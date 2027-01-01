/*
 * SIMOOM service worker (filled in at build time).
 * - The app shell is stored at install, so the game opens offline and a visit never mixes files from two versions.
 * - A new version installs in the background and waits; the page asks it to take over ("skip") and then reloads.
 * - The files of the version before this one are kept, so a tab still running it keeps working until it reloads.
 */
const BUILD = '1a9ce5f05b43af52';
const SHELL = 'simoom-shell-' + BUILD;
const STATIC = 'simoom-assets-402ef80dcf3a0762';
const FONTS = 'simoom-fonts-1';
const FILES = ["./","assets/dist-DBbeKMVV.js","assets/index-91-azDgn.css","assets/index-BpoAbAHN.js","assets/p2p-BS70A7DL.js","assets/server-CgnxJ2dl.js","assets/simoom-chess-DVK1kjR_.woff2","icon-192.png","icon-512.png","icon.svg","manifest.webmanifest"];
/** Big scene files (models, engine, opening names): fetched in the background after the first visit so the game works offline. */
const WARM = ["data/openings.json","engine/COPYING.txt","engine/stockfish-19-lite-single.js","engine/stockfish-19-lite-single.wasm","models/b_bishop.glb","models/b_king.glb","models/b_knight.glb","models/b_pawn.glb","models/b_queen.glb","models/b_rook.glb","models/obelisk.glb","models/ray.glb","models/rib.glb","models/w_bishop.glb","models/w_king.glb","models/w_knight.glb","models/w_pawn.glb","models/w_queen.glb","models/w_rook.glb"];
const SCOPE = new URL(self.registration.scope);
const abs = (u) => new URL(u, SCOPE).href;
const INDEX = abs('./');

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(FILES.map((u) => new Request(abs(u), { cache: 'reload' })));
      if (!self.registration.active) await self.skipWaiting(); // first install: there is no older version to protect
    })(),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      // Cache names come back in the order they were made: the shell made just before this one belongs to the version
      // that other open tabs may still be running.
      const names = await caches.keys();
      const previous = names.filter((k) => k.startsWith('simoom-shell-') && k !== SHELL).pop();
      const keep = new Set([SHELL, STATIC, FONTS, previous]);
      for (const k of names) if (k.startsWith('simoom-') && !keep.has(k)) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('message', (e) => {
  if (e.data === 'skip') self.skipWaiting();
  else if (e.data && e.data.type === 'warm') e.waitUntil(warm(e.data.fonts));
});

/** Store what the first visit loaded before this worker was in control: the scene files, and the font files the page reports. */
async function warm(fonts) {
  const put = async (cache, url) => {
    if (await cache.match(url)) return;
    const res = await fetch(url);
    if (res.status === 200 && res.type === 'basic') await cache.put(url, res);
  };
  try {
    const assets = await caches.open(STATIC);
    for (const u of WARM) await put(assets, abs(u));
    const store = await caches.open(FONTS);
    for (const raw of Array.isArray(fonts) ? fonts.slice(0, 200) : []) {
      const url = new URL(String(raw), SCOPE);
      if (url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname + 'assets/') && url.pathname.endsWith('.woff2'))
        await put(store, url.href);
    }
  } catch {
    /* offline or out of space: the next visit tries again */
  }
}

async function stored(name, req) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200 && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
  return res;
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  const path = url.pathname.slice(SCOPE.pathname.length);
  if (path === 'version.json' || path === 'sw.js') return; // always from the network: this is how updates are noticed
  if (req.mode === 'navigate') {
    if (path === '' || path === 'index.html') e.respondWith(caches.match(INDEX, { cacheName: SHELL }).then((hit) => hit || fetch(req)));
    return;
  }
  if (/^(models|engine|data)\//.test(path)) e.respondWith(stored(STATIC, req));
  else if (/^assets\/.*\.woff2$/.test(path))
    e.respondWith(caches.match(req, { cacheName: SHELL }).then((hit) => hit || stored(FONTS, req)));
  else e.respondWith(shell(req));
});
/** A file of the app itself: this version's copy, else the previous version's (asked for by a tab that has not reloaded yet). */
async function shell(req) {
  const hit = await caches.match(req, { cacheName: SHELL });
  if (hit) return hit;
  for (const k of await caches.keys()) {
    if (!k.startsWith('simoom-shell-') || k === SHELL) continue;
    const old = await caches.match(req, { cacheName: k });
    if (old) return old;
  }
  return fetch(req);
}
