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
