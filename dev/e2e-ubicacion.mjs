// Prueba de la ubicación al abrir la app, en tamaño de teléfono (npm run test:ubicacion).
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Capturas en /tmp/loc-*.png.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { const g = navigator.geolocation, w = g.watchPosition.bind(g); g.watchPosition = (ok, er, o) => { window.__pos = ok; return w(ok, er, o); }; });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail('error de JS: ' + e.message));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(() => window.__emuLogin({ sub: 'ana', email: 'ana@ejemplo.cl', email_verified: true, name: 'Ana Prueba' }));
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  let id; for (let i = 0; i < 50 && !id; i++) { id = await admin(async db => { const d = (await getDocs(collection(db, C + '/miembros'))).docs[0]; return d && d.id; }); await p.waitForTimeout(200); }
  if (await p.isVisible('#locw')) fail('la ventana de ubicación aparece antes de tener acceso');
  await admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol: 'publicador' }));

  const ready = async () => { await p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 }); await p.waitForFunction(() => window.__map && document.getElementById('load').hidden, null, { timeout: 30000 }); await p.waitForTimeout(2000); };
  const open = async () => { await p.goto('about:blank'); await p.goto(URL0); await ready(); };
  const set = v => p.evaluate(v => localStorage.setItem('senda-ubic', v), v), on = () => p.getAttribute('#locate', 'aria-pressed');
  const cam = () => p.evaluate(() => { const c = __map.getCenter(), q = __map.getPadding(); return { x: c.lng, y: c.lat, z: __map.getZoom(), pad: q.top + q.bottom + q.left + q.right, dots: __map.querySourceFeatures('me').length }; });
  await ready();
  const in14 = await p.evaluate(() => labelPt(__TT[14].geom));
  const near = { longitude: in14[0], latitude: in14[1], accuracy: 12 }, far = { longitude: -70.6, latitude: -33.42, accuracy: 12 };

  await p.waitForSelector('#locw [data-locgo]'); await p.screenshot({ path: '/tmp/loc-primera.png' });
  await p.click('[data-locno]'); await open();
  if (await p.isVisible('#locw') || await on() === 'true') fail('después de «Ahora no» la app vuelve a preguntar');
  step('la primera vez explica para qué es el permiso; con «Ahora no» no vuelve a preguntar');

  await set(''); await open(); await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation(near); await p.click('[data-locgo]');
  await p.waitForSelector('#toast:has-text("Estás en el territorio 14")'); await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/loc-activa.png' });
  step('«Activar ubicación» lleva el mapa a la persona y dice en qué territorio está');

  // brújula: se simula el teléfono mirando a `az`, levantado `pitch` grados y ladeado `lean`, y se mira cómo queda el haz en el mapa
  const beam = async (az, pitch, lean, scr = 0) => {
    const D = Math.PI / 180, mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((t, v, k) => t + v * B[k][j], 0)));
    const Z = t => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]], X = t => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]];
    const M = mul(mul(Z(-az * D), X(pitch * D)), Z((lean + scr) * D));
    // ángulos como los entrega el navegador (Z-X'-Y'', con gamma entre -90 y 90)
    let beta = Math.asin(Math.max(-1, Math.min(1, M[2][1]))), alpha, gamma;
    if (M[2][2] >= 0) { alpha = Math.atan2(-M[0][1], M[1][1]); gamma = Math.atan2(-M[2][0], M[2][2]); }
    else { alpha = Math.atan2(M[0][1], -M[1][1]); gamma = Math.atan2(M[2][0], -M[2][2]); beta = (beta >= 0 ? Math.PI : -Math.PI) - beta; }
    await p.evaluate(([al, be, ga, sc]) => {
      Object.defineProperty(screen.orientation, 'angle', { value: sc, configurable: true });
      dispatchEvent(new DeviceOrientationEvent('deviceorientationabsolute', { alpha: (al + 360) % 360, beta: be, gamma: ga, absolute: true }));
    }, [alpha / D, beta / D, gamma / D, scr]);
    // un solo aviso: el haz tiene que llegar igual; se espera a que deje de moverse
    const now = () => p.evaluate(() => __map.getLayoutProperty('me-beam', 'icon-rotate'));
    await p.waitForTimeout(700);
    for (let h = await now(), i = 0; i < 20; i++) { await p.waitForTimeout(500); const n = await now(); if (n === h) return n; h = n; }
    return now();
  };
  for (const [az, pitch, lean, scr, tol] of [[90, 0, 0, 0, 2], [0, 45, 0, 0, 2], [200, 60, 10, 0, 10], [90, 80, 10, 0, 10], [300, 80, -10, 0, 10], [45, 100, 0, 0, 2], [90, 50, 0, 90, 2], [270, 50, 0, 270, 2]]) {
    const h = await beam(az, pitch, lean, scr), d = Math.abs(((h - az + 540) % 360) - 180);
    console.log(`   mira a ${az}°, levantado ${pitch}°, ladeado ${lean}°, pantalla ${scr}°: haz a ${h.toFixed(1)}°`);
    if (d > tol) fail(`el haz se desvía ${d.toFixed(0)}°`);
  }
  if (await p.evaluate(() => !__map.queryRenderedFeatures({ layers: ['me-beam'] }).length)) fail('no se ve el haz de dirección');
  await p.screenshot({ path: '/tmp/loc-haz.png' });
  step('el haz apunta hacia donde mira la persona con el teléfono plano, levantado, ladeado u horizontal');

  // brújula corrida 45° a la derecha: se simulan sensores (20 por segundo) y un GPS que camina hacia `course`
  await p.evaluate(() => {
    Object.defineProperty(screen.orientation, 'angle', { value: 0, configurable: true }); window.__sim = { az: 90, err: 45 };
    const ev = (type, h, absolute) => dispatchEvent(new DeviceOrientationEvent(type, { alpha: (720 - h) % 360, beta: 50, gamma: 0, absolute }));
    setInterval(() => { const s = window.__sim; ev('deviceorientation', s.az + 133, false); if (s.err !== null) ev('deviceorientationabsolute', s.az + s.err, true); }, 50);
  });
  const haz = async () => { let h; for (let i = 0; i < 16; i++) { const n = await p.evaluate(() => __map.getLayoutProperty('me-beam', 'icon-rotate')); if (h !== undefined && Math.abs(n - h) < .3) return n; h = n; await p.waitForTimeout(400); } return h; };
  const cerca = (h, az) => Math.abs(((h - az + 540) % 360) - 180) < 6, sim = o => p.evaluate(o => Object.assign(window.__sim, o), o);
  const gps = async (course, n) => { for (let i = 0; i < n; i++) { await p.evaluate(([x, y, h]) => window.__pos({ coords: { longitude: x, latitude: y, accuracy: 8, heading: h, speed: 1.3 } }), [in14[0], in14[1] + i * 1e-6, course]); await p.waitForTimeout(150); } };
  await p.waitForTimeout(1500); let hz = await haz(); console.log(`   mira a 90° con la brújula corrida 45°: haz a ${hz.toFixed(0)}°`);
  if (!cerca(hz, 135)) fail('la simulación de la brújula corrida no funciona');
  await gps(90, 3); if (cerca(await haz(), 90)) fail('corrige con muy pocas lecturas del GPS');
  await gps(90, 4); await p.waitForTimeout(600); hz = await haz(); console.log(`   después de caminar unos segundos: haz a ${hz.toFixed(0)}°`);
  if (!cerca(hz, 90)) fail('caminar no corrige la brújula corrida');
  await sim({ az: 200, err: -40 }); await p.waitForTimeout(800); hz = await haz(); console.log(`   se da vuelta a 200° y la brújula ahora se corre a la izquierda: haz a ${hz.toFixed(0)}°`);
  if (!cerca(hz, 200)) fail('el haz sigue a la brújula corrida al darse vuelta');
  await sim({ err: null }); step('con la brújula corrida, caminar unos segundos corrige el haz y los giros siguen bien');
  await p.goto('about:blank'); await p.goto(URL0); await ready();

  // punto estable y aviso de poca precisión (lecturas simuladas, sin el GPS del navegador)
  await p.waitForSelector('#locate[aria-pressed=true]'); await p.waitForTimeout(800);
  const M = 1 / 111320, MX = M / Math.cos(in14[1] * Math.PI / 180);
  const lee = (dx, dy, accuracy, extra = {}) => p.evaluate(c => window.__pos({ coords: c }), { longitude: in14[0] + dx * MX, latitude: in14[1] + dy * M, accuracy, heading: null, speed: 0, ...extra });
  const punto = () => p.evaluate(([x, y, mx, my]) => { const f = __map.getSource('me').serialize().data.features[0]; return { x: (f.geometry.coordinates[0] - x) / mx, y: (f.geometry.coordinates[1] - y) / my, ...f.properties }; }, [in14[0], in14[1], MX, M]);
  let peor = 0; for (let i = 0; i < 12; i++) { await lee(i % 2 ? 6 : -6, 0, 8); await p.waitForTimeout(60); if (i > 3) peor = Math.max(peor, Math.abs((await punto()).x)); }
  console.log(`   quieto, con lecturas que saltan 6 m a cada lado: el punto se mueve hasta ${peor.toFixed(1)} m`);
  if (peor > 3) fail('el punto salta con cada lectura');
  await lee(80, 0, 8); if (Math.abs((await punto()).x) > 4) fail('una lectura absurda mueve el punto');
  await lee(80, 0, 8); await lee(80, 0, 8); if (Math.abs((await punto()).x - 80) > 4) fail('el punto no acepta un cambio real de lugar');
  for (let i = 1; i <= 10; i++) { await p.waitForTimeout(500); await lee(80, i * .65, 8, { heading: 0, speed: 1.3 }); }
  let pt = await punto(); console.log(`   caminando 6,5 m: el punto avanza ${pt.y.toFixed(1)} m`); if (Math.abs(pt.y - 6.5) > 2.5) fail('el punto se queda atrás al caminar');
  if (await p.evaluate(() => !!__map.getLayer('me-acc'))) fail('sigue el círculo de margen');
  if (pt.lo) fail('el punto sale gris con buena precisión');
  await lee(80, 6.5, 60); if (!(await punto()).lo) fail('el punto no se pone gris con poca precisión');
  await p.screenshot({ path: '/tmp/loc-gris.png' }); await p.waitForSelector('#toast:has-text("poco precisa")', { timeout: 12000 }); await p.screenshot({ path: '/tmp/loc-aviso.png' });
  await lee(80, 6.5, 8); if ((await punto()).lo) fail('el punto sigue gris al recuperar la precisión');
  await lee(80, 6.5, 2000); await p.waitForSelector('#toast:has-text("aproximada")', { timeout: 12000 });
  step('el punto no salta, sin círculo; con poca precisión se pone gris y avisa');
  await p.goto('about:blank'); await p.goto(URL0); await ready();

  // girar con dos dedos (toques reales del navegador), brújula y giro que se mantiene al elegir otro territorio
  const cdp = await ctx.newCDPSession(p), brg = () => p.evaluate(() => __map.getBearing());
  const still = () => p.waitForFunction(() => !__map.isMoving(), null, { timeout: 20000 });
  const twist = async deg => {
    const cx = 195, cy = 330, at = a => [0, Math.PI].map((o, id) => ({ x: cx + 90 * Math.cos(a + o), y: cy + 90 * Math.sin(a + o), id }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 15; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(deg * Math.PI / 180 * i / 15) }); await p.waitForTimeout(40); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await still();
  };
  if (await p.isVisible('#north')) fail('la brújula aparece con el norte arriba');
  await twist(60); let b = await brg(); console.log(`   giro de 60° con los dedos: mapa a ${b.toFixed(1)}°`);
  if (Math.abs(b) < 30 || b > 0) fail('el mapa no gira con los dedos: ' + b);
  if (!await p.isVisible('#north')) fail('no aparece la brújula con el mapa girado');
  await p.screenshot({ path: '/tmp/loc-girado.png' });
  await p.evaluate(() => { location.hash = '#territorio-20'; }); await p.waitForTimeout(500); await still(); await p.waitForTimeout(600);
  if (Math.abs(await brg() - b) > 1) fail('elegir un territorio endereza el mapa');
  const vis = await p.evaluate(() => { const g = __TT[20].geom, cs = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.flatMap(q => q[0]); return cs.every(q => { const s = __map.project(q); return s.x >= 0 && s.x <= innerWidth && s.y >= 0 && s.y <= innerHeight; }); });
  if (!vis) fail('el territorio elegido no cabe en la pantalla con el mapa girado');
  await p.screenshot({ path: '/tmp/loc-girado-t.png' });
  await p.click('#north'); await still(); if (Math.abs(await brg()) > .5 || await p.isVisible('#north')) fail('la brújula no vuelve a poner el norte arriba');
  await p.evaluate(() => { location.hash = ''; });
  step('dos dedos giran el mapa; elegir un territorio mantiene el giro y la brújula vuelve al norte');

  await open(); let c = await cam(); await p.screenshot({ path: '/tmp/loc-abrir.png' });
  if (await p.isVisible('#locw') || !c.dots || Math.abs(c.z - 17) > .2) fail('al volver a abrir no aparece la ubicación sola: ' + JSON.stringify(c));
  if (c.pad) fail('quedó un margen pegado al mapa: ' + c.pad);
  await ctx.setGeolocation(far); await open(); c = await cam();
  if (c.z > 15 || await on() !== 'true') fail('lejos de los territorios la app no debe mover el mapa: ' + JSON.stringify(c));
  step('con el permiso dado aparece sola al abrir; lejos de los territorios no mueve el mapa');

  await ctx.setGeolocation(near); await open(); await p.click('#locate'); await p.waitForTimeout(200);
  if (await on() !== 'false') fail('el botón no apaga la ubicación');
  await open(); if (await on() !== 'false') fail('la ubicación apagada se enciende sola al abrir');
  step('si la persona la apaga, queda apagada la próxima vez');

  await ctx.addInitScript(() => { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = async d => d.name === 'geolocation' ? { state: 'denied' } : q(d); });
  await set('1'); await open(); if (await p.isVisible('#locw') || await on() === 'true') fail('con el permiso bloqueado la app insiste al abrir');
  await p.click('#locate'); await p.waitForSelector('#locw ol'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/loc-bloqueada.png' });
  await p.keyboard.press('Escape'); if (await p.isVisible('#locw')) fail('Escape no cierra la ayuda');
  step('con el permiso bloqueado no insiste al abrir, y el botón explica cómo activarlo');
} catch (e) { fail(e.stack || e.message); }
await browser.close(); await env.cleanup();
