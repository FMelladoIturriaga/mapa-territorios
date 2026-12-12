// Service worker: guarda la app y el mapa en el teléfono para que abra rápido y funcione sin internet.
// Al publicar una versión nueva, sube BUILD aquí, en index.html y en version.json (node dev/version.mjs lo hace).
// Si cambian los archivos del mapa (*.json), sube también DATA.
const BUILD = 22, APP = 'app-' + BUILD, DATA = 'datos-2', FONTS = 'fuentes';
const APP_FILES = ['./', 'index.html', 'firebase-config.js', 'fb.js', 'maplibre-gl.js', 'maplibre-gl.css', 'clip.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const DATA_FILES = ['glyphs.json', 'terr.json', 'fade.json', 'base.json', 'mz.json', 'bld.json'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const app = await caches.open(APP);
    await app.addAll(APP_FILES.map(u => new Request(u, { cache: 'reload' })));
    const data = await caches.open(DATA);
    for (const u of DATA_FILES) if (!(await data.match(u))) await data.add(new Request(u, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![APP, DATA, FONTS].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const timeout = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    const file = url.pathname.split('/').pop() || 'index.html';
    if (file === 'version.json' || file === 'sw.js') return; // siempre desde internet
    // La página y la configuración: primero internet (para tener siempre lo último), si no hay, la copia guardada.
    if (req.mode === 'navigate' || file === 'index.html' || file === 'firebase-config.js') {
      e.respondWith((async () => {
        const c = await caches.open(APP);
        try {
          const r = await timeout(fetch(req, { cache: 'no-cache' }), 4000);
          if (r.ok) c.put(req.mode === 'navigate' ? 'index.html' : req, r.clone());
          return r;
        } catch (err) {
          return (await c.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true })) || Response.error();
        }
      })());
      return;
    }
    // Todo lo demás (mapa, librerías, íconos): la copia guardada, y si no está, internet.
    e.respondWith((async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) (await caches.open(file.endsWith('.json') ? DATA : APP)).put(req, r.clone());
      return r;
    })());
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const c = await caches.open(FONTS), hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })());
  }
});
