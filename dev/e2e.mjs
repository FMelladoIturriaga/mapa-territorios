// Prueba de punta a punta con el emulador de Firebase y dos navegadores (npm run test:e2e).
// Requiere la app servida en http://localhost:8000 (por ejemplo: python3 -m http.server 8000 desde la raíz).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL0 = 'http://localhost:8000/?emu=1';
const C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m);
const fail = m => { console.error('✖', m); process.exitCode = 1; };
const browser = await chromium.launch();
async function user(name, sub, link) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  p.on('pageerror', e => fail(`${name}: error de JS: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' || /Firestore|SYNC/.test(m.text())) console.log('  [' + name + ']', m.text().slice(0, 250)); });
  await p.addInitScript(n => { const t0 = Date.now(); document.addEventListener('terr-sync', e => console.log('SYNC', n, Date.now() % 100000, JSON.stringify(e.detail))); }, name);
  await p.goto(link || URL0);
  await p.waitForSelector('#gbody [data-login]', { timeout: 30000 });
  if (link && !/Te invitaron/.test(await p.textContent('#gbody'))) fail('la pantalla de entrada no menciona la invitación');
  await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(([n, s]) => window.__emuLogin({ sub: s, email: s + '@ejemplo.cl', email_verified: true, name: n }), [name, sub]);
  if (!link) { await p.waitForSelector('#gbody [data-ask]', { timeout: 20000 }); await p.click('#gbody [data-ask]'); }
  await p.waitForSelector('#gbody:has-text("Esperando aprobación")', { timeout: 20000 });
  return { ctx, p };
}
const uidOf = async email => { for (let i = 0; i < 50; i++) { const id = await admin(async db => { const d = (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().email === email); return d && d.id; }); if (id) return id; await new Promise(r => setTimeout(r, 200)); } throw new Error('no apareció ' + email); };
const blk = (p, n) => p.locator(`.blk[data-b="${n}"]`);
const hasClass = async (p, n, c) => (await blk(p, n).getAttribute('class')).includes(c);
const waitClass = (p, n, c, ms = 10000) => p.waitForFunction(([n, c]) => { const b = document.querySelector(`.blk[data-b="${n}"]`); return b && b.className.includes(c); }, [n, c], { timeout: ms });

try {
  await env.clearFirestore();
  await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const A = await user('Felipe Prueba', 'felipe');
  step('Felipe entra con Google, toca "Pedir acceso" y queda pendiente');
  const fu = await uidOf('felipe@ejemplo.cl');
  await admin(db => updateDoc(doc(db, C + '/miembros/' + fu), { rol: 'admin' }));
  await A.p.waitForSelector('#gate', { state: 'hidden', timeout: 15000 });
  step('al darle rol admin en la consola, su pantalla se abre sola');

  await A.p.click('#menu'); await A.p.click('[data-d="invite"]');
  await A.p.fill('#invname', 'Ana Prueba'); await A.p.click('[data-lv="conductor"]'); await A.p.click('[data-invmake]');
  const link = await A.p.inputValue('#invlink');
  step(`Felipe crea desde el menú una invitación de Capitán: ${link}`);
  const B = await user('Ana Prueba', 'ana', link);
  step('Ana abre el enlace, entra con Google y su solicitud se envía sola');
  await A.p.waitForSelector('[data-ok]', { timeout: 15000 });
  const au = await uidOf('ana@ejemplo.cl');
  if (await A.p.inputValue(`select[data-req="${au}"]`) !== 'conductor') fail('la solicitud no trae el nivel de la invitación');
  if (!/como Capitán/.test(await A.p.textContent('#plists'))) fail('la solicitud no dice "como Capitán"');
  await A.p.screenshot({ path: '/tmp/e2e-solicitud.png' });
  await A.p.click(`[data-ok="${au}"]`);
  await B.p.waitForSelector('#gate', { state: 'hidden', timeout: 15000 });
  if (!(await B.p.locator('#addpin').isVisible())) fail('Ana como Capitán no ve el botón de agregar punto');
  step('Felipe la acepta con un toque y a Ana se le abre la app como Capitán');
  if (await A.p.locator('#plists:has-text("Invitaciones sin usar")').count()) fail('la invitación usada sigue en la lista');
  await A.p.click('[data-pclose]');

  for (const x of [A, B]) { await x.p.evaluate(() => location.hash = '#territorio-14'); await x.p.waitForSelector('.blk[data-b="1"]', { timeout: 30000 }); }
  await A.p.click('.blk[data-b="1"]'); console.log('CLICK', Date.now() % 100000); await A.p.click('[data-st="done"]');
  const t0 = Date.now(); await waitClass(B.p, 1, 's-done');
  step(`Felipe marca la manzana 1 del T14 completa y Ana la ve en ${Date.now() - t0} ms`);
  await B.p.click('.blk[data-b="2"]'); await B.p.click('[data-st="half"]');
  await waitClass(A.p, 2, 's-half');
  step('Ana marca la manzana 2 a medias y Felipe la ve');

  // dibujar y editar territorios (solo ancianos)
  if (await B.p.locator('[data-edgeo]').count()) fail('una Capitana ve "Editar bordes"');
  await B.p.click('#menu'); if (await B.p.locator('[data-d="draw"]').count()) fail('una Capitana ve "Dibujar territorio nuevo"'); await B.p.keyboard.press('Escape');
  const geom14 = p => p.evaluate(() => JSON.stringify(window.__TT[14].geom));
  const g0 = await geom14(B.p);
  await A.p.click('[data-edgeo]'); await A.p.waitForSelector('#edbar:not([hidden])');
  await A.p.waitForTimeout(700);
  const v0 = await A.p.evaluate(() => { const r = window.__TT[14].geom.coordinates[0][0], c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(r); return [c.left + q.x, c.top + q.y]; });
  await A.p.mouse.move(v0[0], v0[1]); await A.p.mouse.down(); await A.p.mouse.move(v0[0] + 25, v0[1] + 15, { steps: 6 }); await A.p.mouse.move(v0[0] + 50, v0[1] + 30, { steps: 6 }); await A.p.mouse.up();
  await A.p.screenshot({ path: '/tmp/e2e-editar-bordes.png' });
  await A.p.click('[data-edsave]');
  await B.p.waitForFunction(g => JSON.stringify(window.__TT[14].geom) !== g, g0, { timeout: 15000 });
  step('Felipe arrastra una esquina del T14, guarda, y a Ana le cambia el borde al instante');
  await A.p.click('#menu'); await A.p.click('[data-d="draw"]'); await A.p.waitForSelector('#edbar:not([hidden])');
  const cv = await A.p.evaluate(() => { const c = window.__map.getCanvas().getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2 - 60]; });
  for (const [dx, dy] of [[-120, -80], [120, -90], [130, 70], [-110, 80]]) { await A.p.mouse.click(cv[0] + dx, cv[1] + dy); await A.p.waitForTimeout(150); }
  if (!/4 puntos/.test(await A.p.textContent('#edbar'))) fail('no se registraron los 4 toques: ' + await A.p.textContent('#edbar'));
  await A.p.screenshot({ path: '/tmp/e2e-dibujar.png' });
  await A.p.click('[data-edclose]'); await A.p.click('[data-edsave]');
  if (await A.p.inputValue('#ednum') !== '46') fail('el número sugerido no es 46');
  await A.p.fill('#edst', 'Calle Nueva, Pasaje Uno'); await A.p.screenshot({ path: '/tmp/e2e-guardar-nuevo.png' });
  await A.p.click('[data-edsave]');
  await B.p.waitForFunction(() => window.__TT[46] && window.__TT[46].s === 'Calle Nueva, Pasaje Uno', null, { timeout: 15000 });
  if (!(await B.p.locator('.tb[data-n="46"]').count()) && !(await B.p.evaluate(() => !!document.querySelector('.th')))) fail('Ana no ve el territorio 46 en la lista');
  step('Felipe dibuja el territorio 46 con 4 toques y Ana lo ve al instante');
  await A.p.waitForSelector('[data-eddel]'); await A.p.click('[data-eddel]'); await A.p.click('[data-eddel]');
  await B.p.waitForFunction(() => !window.__TT[46], null, { timeout: 15000 });
  await A.p.evaluate(() => location.hash = '#territorio-14'); await A.p.waitForSelector('[data-edorig]');
  await A.p.click('[data-edorig]'); await A.p.click('[data-edorig]');
  await B.p.waitForFunction(g => JSON.stringify(window.__TT[14].geom) === g, g0, { timeout: 15000 });
  step('Felipe borra el 46 y devuelve el T14 a su forma original; Ana lo ve igual');

  await A.p.click('#menu'); await A.p.click('[data-d="people"]');
  await A.p.selectOption(`select[data-uid="${au}"]`, 'publicador');
  await A.p.click('[data-pclose]');
  await B.p.waitForFunction(() => document.body.classList.contains('ro'), null, { timeout: 15000 });
  if (!(await B.p.locator('#addpin').isHidden())) fail('el botón de agregar punto sigue visible para publicador');
  await B.p.evaluate(() => location.hash = '#territorio-14'); await B.p.waitForSelector('.blk[data-b="3"]');
  await B.p.click('.blk[data-b="3"]');
  if (await B.p.locator('[data-st]').count()) fail('publicador ve botones para marcar'); else step('como Publicadora, Ana ya no ve botones para marcar ni agregar puntos');

  await A.p.evaluate(() => location.hash = '#territorio-14'); await A.p.waitForSelector('.blk[data-b="4"]');
  await A.ctx.setOffline(true);
  await A.p.evaluate(() => dispatchEvent(new Event('offline')));
  await A.p.click('.blk[data-b="4"]'); await A.p.click('[data-st="done"]');
  if (!(await hasClass(A.p, 4, 's-done'))) fail('sin conexión la marca no se ve en el propio teléfono');
  await A.p.waitForSelector('#net:not([hidden])', { timeout: 8000 });
  step(`sin conexión, Felipe marca la manzana 4 y ve el aviso: "${await A.p.textContent('#net')}"`);
  await A.p.waitForSelector('#offdlg:not([hidden])', { timeout: 8000 });
  step(`aparece la ventana "${await A.p.textContent('#offt')}": "${await A.p.textContent('#offp')}"`);
  await A.p.screenshot({ path: '/tmp/e2e-sin-internet.png' });
  await A.p.click('#offok');
  if (!(await A.p.locator('#offdlg').isHidden())) fail('"Entendido" no cerró la ventana');
  await B.p.waitForTimeout(1000);
  if (await hasClass(B.p, 4, 's-done')) fail('Ana recibió la marca aunque Felipe estaba sin conexión');
  await admin(db => setDoc(doc(db, C + '/territorios/14'), { m: { 'b-14-5': { k: 'b', t: 14, n: 5, st: 'done', d: '2026-12-11', ts: Date.now(), por: 'Otro hermano', uid: 'otro' } } }, { mergeFields: ['m.b-14-5'] }));
  await A.ctx.setOffline(false);
  await A.p.evaluate(() => dispatchEvent(new Event('online')));
  const t1 = Date.now(); await waitClass(B.p, 4, 's-done', 30000);
  step(`al volver la conexión, la marca llega sola a Ana (${Date.now() - t1} ms)`);
  await A.p.waitForSelector('#back:not([hidden])', { timeout: 30000 });
  const bt = await A.p.textContent('#backp');
  if (!/Se envió tu cambio/.test(bt) || !/Llegó 1 marca nueva/.test(bt)) fail('texto de conexión recuperada inesperado: ' + bt);
  else step(`a Felipe le aparece "Conexión recuperada": "${bt}"`);
  await A.p.waitForTimeout(400); await A.p.screenshot({ path: '/tmp/e2e-recuperada.png' });
  await A.p.waitForSelector('#back', { state: 'hidden', timeout: 9000 });
  step('el aviso se cierra solo');

  await A.p.click('#menu'); await A.p.click('[data-d="people"]');
  await A.p.click(`[data-out="${au}"]`); await A.p.click(`[data-out="${au}"]`);
  await B.p.waitForSelector('#gbody:has-text("Ya no tienes acceso")', { timeout: 15000 });
  step('Felipe expulsa a Ana (con confirmación) y a ella se le cierra la app al instante');
  await B.p.click('#gbody [data-ask]');
  await B.p.waitForSelector('#gbody:has-text("Esperando aprobación")', { timeout: 15000 });
  await A.p.waitForSelector(`[data-ok="${au}"]`, { timeout: 15000 });
  if (!/sin invitación/.test(await A.p.textContent('#plists'))) fail('la nueva solicitud debería decir "sin invitación"');
  await A.p.selectOption(`select[data-req="${au}"]`, 'publicador'); await A.p.click(`[data-ok="${au}"]`);
  await B.p.waitForSelector('#gate', { state: 'hidden', timeout: 15000 });
  if (!(await B.p.evaluate(() => document.body.classList.contains('ro')))) fail('Ana volvió sin quedar como publicadora');
  step('Ana vuelve a pedir acceso y Felipe la acepta como Publicadora');
  await A.p.click('[data-pclose]');

  await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 99 }));
  await A.p.waitForSelector('#upd:not([hidden])', { timeout: 10000 });
  await B.p.waitForSelector('#upd:not([hidden])', { timeout: 10000 });
  step('al subir la versión mínima, a ambos les aparece "Hay una actualización" bloqueando la app');
  await A.p.screenshot({ path: '/tmp/e2e-update.png' });
  await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  await A.p.click('#updgo');
  await A.p.waitForSelector('#upd', { state: 'hidden', timeout: 30000 });
  await A.p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 });
  step('al tocar Actualizar se recarga y sigue con la sesión abierta');
  await A.p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 30000 });
  await A.ctx.setOffline(true);
  await A.p.reload();
  await A.p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 });
  await A.p.evaluate(() => location.hash = '#territorio-14'); await waitClass(A.p, 4, 's-done', 30000);
  step('sin internet, la app abre igual desde el teléfono, con la sesión y las marcas guardadas');
  await A.ctx.setOffline(false);
  await A.p.evaluate(() => dispatchEvent(new Event('online')));
  await A.p.waitForSelector('#offdlg', { state: 'hidden', timeout: 30000 });
  const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  const q = await ph.newPage(); await q.goto(URL0); await q.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await q.waitForTimeout(1500);
  await q.screenshot({ path: '/tmp/e2e-login-phone.png' });
  await A.p.evaluate(() => location.hash = ''); await A.p.waitForTimeout(800); await A.p.screenshot({ path: '/tmp/e2e-home.png' });
  await A.p.setViewportSize({ width: 390, height: 844 });
  await A.p.click('#menu'); await A.p.waitForTimeout(400); await A.p.screenshot({ path: '/tmp/e2e-menu.png' });
  await A.p.click('[data-d="invite"]'); await A.p.fill('#invname', 'Hermano Soto'); await A.p.click('[data-lv="conductor"]'); await A.p.waitForTimeout(200); await A.p.screenshot({ path: '/tmp/e2e-invitar.png' });
  await A.p.click('[data-invmake]'); await A.p.waitForTimeout(300); await A.p.screenshot({ path: '/tmp/e2e-invitacion.png' });
  await A.p.click('[data-invdone]'); await A.p.waitForTimeout(300); await A.p.screenshot({ path: '/tmp/e2e-people.png', fullPage: true });
  await A.p.click('[data-pclose]');
  await B.p.setViewportSize({ width: 390, height: 844 });
  await B.p.reload(); await B.p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 });
  await B.p.evaluate(() => location.hash = '#territorio-14'); await B.p.waitForTimeout(2500); await B.p.click('.blk[data-b="1"]'); await B.p.waitForTimeout(500); await B.p.screenshot({ path: '/tmp/e2e-publicador.png' });
  if (await B.p.locator('[data-allst]').first().isVisible()) fail('al reabrir la app, la publicadora ve "Marcar todo completo"');
  await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 99 }));
  await B.p.waitForSelector('#upd:not([hidden])', { timeout: 10000 }); await B.p.waitForTimeout(300); await B.p.screenshot({ path: '/tmp/e2e-update-phone.png' });
  await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
} catch (e) { fail(e.stack || e.message); }
await browser.close();
await env.cleanup();
