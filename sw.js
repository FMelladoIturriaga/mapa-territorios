// Service worker: guarda la app y el mapa en el teléfono para que abra rápido y funcione sin internet.
// Al publicar una versión nueva, sube BUILD aquí, en index.html y en version.json (node dev/version.mjs lo hace).
// Si cambian los archivos del mapa (*.json), sube también DATA.
const BUILD = 55, APP = 'app-' + BUILD, DATA = 'datos-2', FONTS = 'fuentes', CALLES = 'calles';
const APP_FILES = ['./', 'index.html', 'firebase-config.js', 'fb.js', 'maplibre-gl.js', 'maplibre-gl.css', 'clip.js', 'offset.js', 'programa.js', 'programa.css', 'soporte.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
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
    for (const k of await caches.keys()) if (![APP, DATA, FONTS, CALLES].includes(k)) await caches.delete(k);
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
    // Calles propias de la zona (se arman cada noche desde OpenStreetMap). El índice trae la versión: primero
    // internet, y si cambió, se bajan los cuadritos nuevos en silencio. Cada cuadrito se guarda con su versión.
    if (url.pathname.includes('/calles/')) {
      e.respondWith((async () => {
        const c = await caches.open(CALLES);
        if (file === 'indice.json') {
          try {
            const r = await timeout(fetch(req, { cache: 'no-cache' }), 5000);
            if (r.ok) { const a = r.clone(), b = r.clone(); e.waitUntil(a.json().then(q => propias(q, b)).catch(() => {})); }
            return r;
          } catch (err) { return (await c.match(INDICE)) || Response.error(); }
        }
        const hit = await c.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      })());
      return;
    }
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
    // Al publicar una versión, la primera vez la página ya es la nueva y este service worker todavía es el anterior:
    // si la página pide un archivo de otra versión (?v=), va a internet para no mezclar las dos.
    const otra = url.searchParams.has('v') && +url.searchParams.get('v') !== BUILD;
    e.respondWith((async () => {
      if (otra) try { const r = await fetch(req); if (r.ok) return r; } catch (err) { /* sin internet: la copia guardada */ }
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) (await caches.open(file.endsWith('.json') ? DATA : APP)).put(req, r.clone());
      return r;
    })());
    return;
  }
  // Calles de OpenFreeMap (OpenStreetMap, se actualizan cada semana). Cada versión tiene su propia dirección:
  // los cuadritos se guardan tal cual, y la lista de la versión actual se renueva sola cuando hay internet.
  if (url.hostname === 'tiles.openfreemap.org') {
    if (url.pathname === '/planet') {
      e.respondWith((async () => {
        const c = await caches.open(CALLES);
        try {
          const r = await timeout(fetch(req), 5000);
          if (r.ok) { const a = r.clone(), b = r.clone(); e.waitUntil(a.json().then(tj => zona(tj, b)).catch(() => {})); }
          return r;
        } catch (err) { return (await c.match(OMT)) || Response.error(); }
      })());
      return;
    }
    if (url.pathname.endsWith('.pbf')) {
      e.respondWith((async () => {
        const c = await caches.open(CALLES), hit = await c.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) c.put(req, r.clone());
        return r;
      })());
    }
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

// Solo la zona de la congregación (con un margen) se guarda para usar sin señal; nada de otras comunas.
// Cuando sale una versión nueva del mapa se bajan esos ~40 cuadritos en silencio y recién entonces se borran los viejos.
const OMT = 'https://tiles.openfreemap.org/planet', ZONA = [-70.6815, -33.4938, -70.6562, -33.4763];
let bajando = null;
function zona(tj, resp) {
  if (bajando) return bajando;
  bajando = (async () => {
    const c = await caches.open(CALLES), tpl = tj && tj.tiles && tj.tiles[0];
    if (!tpl) return;
    const old = await c.match(OMT), oldTpl = old ? ((await old.json()).tiles || [])[0] : null;
    const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
    const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
    const want = [], hasta = (await c.match(INDICE)) ? 11 : 14; // de z12 en adelante la zona ya viene de las calles propias
    for (let z = 0; z <= hasta; z++) {
      const m = z >= 12 ? 1 : 0;
      for (let x = tx(ZONA[0], z) - m; x <= tx(ZONA[2], z) + m; x++)
        for (let y = ty(ZONA[3], z) - m; y <= ty(ZONA[1], z) + m; y++) want.push(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    }
    for (const u of want) {
      if (await c.match(u)) continue;
      const r = await fetch(u);
      if (!r.ok) throw new Error('cuadrito ' + r.status);
      await c.put(u, r);
    }
    await c.put(OMT, resp);
    if (oldTpl && oldTpl !== tpl) {
      const base = tpl.slice(0, tpl.indexOf('{z}'));
      for (const k of await c.keys()) if (k.url.endsWith('.pbf') && !k.url.startsWith(base)) await c.delete(k);
    }
  })().finally(() => { bajando = null; });
  return bajando;
}

// Las calles propias: los mismos cuadritos z12-14 de la zona, armados por Senda. Al cambiar la versión se bajan todos
// y recién entonces se borran los de la versión anterior (y los de OpenFreeMap que ya no hacen falta).
const INDICE = new URL('calles/indice.json', self.registration.scope).href;
let bajandoP = null;
function propias(q, resp) {
  if (bajandoP) return bajandoP;
  bajandoP = (async () => {
    if (!q || !q.v || !q.r) return;
    const c = await caches.open(CALLES), v = '?v=' + q.v;
    for (const [z, [x0, x1, y0, y1]] of Object.entries(q.r))
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const u = new URL(`calles/${z}/${x}/${y}.pbf${v}`, self.registration.scope).href;
          if (await c.match(u)) continue;
          const r = await fetch(u);
          if (!r.ok) throw new Error('cuadrito ' + r.status);
          await c.put(u, r);
        }
    await c.put(INDICE, resp);
    for (const k of await c.keys()) {
      const u = new URL(k.url);
      if (u.pathname.includes('/calles/') && u.pathname.endsWith('.pbf') && u.search !== v) await c.delete(k);
      if (u.hostname === 'tiles.openfreemap.org' && +u.pathname.split('/').slice(-3)[0] >= 12) await c.delete(k);
    }
  })().finally(() => { bajandoP = null; });
  return bajandoP;
}
