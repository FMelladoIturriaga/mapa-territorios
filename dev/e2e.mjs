// Prueba de punta a punta con el emulador de Firebase y dos navegadores (npm run test:e2e).
// Requiere la app servida en http://localhost:8000 (por ejemplo: python3 -m http.server 8000 desde la raíz).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';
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

  // marks saved only on the phone (old version, before accounts) go up by themselves
  await A.p.evaluate(() => localStorage.setItem('ocha-marcas-v1', JSON.stringify({ 'b-7-1': { k: 'b', t: 7, n: 1, st: 'done', d: '2026-12-01', note: 'antigua', ts: 1 } })));
  await A.p.reload(); await A.p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 });
  let up = false; for (let i = 0; i < 50 && !up; i++) { up = await admin(async db => { const d = (await getDocs(collection(db, C + '/territorios'))).docs.find(d => d.id === '7'); return !!(d && d.data().m && d.data().m['b-7-1']); }); if (!up) await new Promise(r => setTimeout(r, 200)); }
  if (!up) fail('la marca guardada solo en el teléfono no se subió sola');
  if (await A.p.evaluate(() => localStorage.getItem('ocha-marcas-v1'))) fail('la marca antigua sigue en el teléfono después de subirla');
  await A.p.click('#menu'); if (await A.p.locator('[data-d="migrate"]').count()) fail('el menú todavía tiene «Subir marcas»'); await A.p.keyboard.press('Escape');
  if (up) step('una marca guardada solo en el teléfono (versión antigua) se sube sola a la congregación, sin botón');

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
  if (await B.p.locator('[data-edmenu]').count()) fail('una Capitana ve el botón "Editar"');
  const edit = async () => { await A.p.click('[data-edmenu]'); await A.p.waitForSelector('#edbar:not([hidden])'); await A.p.waitForTimeout(700); await A.p.waitForFunction(() => !window.__map.isMoving()); };
  const menu = async (sel, n = 1) => { if (!(await A.p.locator('#edbar:not([hidden])').count())) await edit(); await A.p.click('#edbar [data-edmore]'); await A.p.waitForSelector('#acts:not([hidden]) ' + sel); for (let i = 0; i < n; i++) await A.p.click('#acts ' + sel); };
  const tapBorder = async n => { const xy = await A.p.evaluate(n => { const g = window.__TT[n].geom, r = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0], a = r[0], b = r[1], m = [a[0] + (b[0] - a[0]) * .3, a[1] + (b[1] - a[1]) * .3], c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(m); return [c.left + q.x, c.top + q.y]; }, n);
    await A.p.waitForSelector('#toast', { state: 'hidden', timeout: 8000 }); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('#edbar [data-terrdel]', { timeout: 5000 }); };
  await B.p.click('#menu'); if (await B.p.locator('[data-d="draw"]').count()) fail('una Capitana ve "Dibujar territorio nuevo"'); await B.p.keyboard.press('Escape');
  const geom14 = p => p.evaluate(() => JSON.stringify(window.__TT[14].geom));
  const g0 = await geom14(B.p);
  await edit(); await tapBorder(14);
  if (!/Borde del territorio/.test(await A.p.textContent('#edbar'))) fail('al tocar el borde no dice «Borde del territorio»');
  const v0 = await A.p.evaluate(() => { const r = window.__TT[14].geom.coordinates[0][0], c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(r); return [c.left + q.x, c.top + q.y]; });
  await A.p.mouse.move(v0[0], v0[1]); await A.p.mouse.down(); await A.p.mouse.move(v0[0] + 25, v0[1] + 15, { steps: 6 }); await A.p.mouse.move(v0[0] + 50, v0[1] + 30, { steps: 6 }); await A.p.mouse.up();
  await A.p.screenshot({ path: '/tmp/e2e-editar-bordes.png' });
  await A.p.click('[data-edsave]');
  await B.p.waitForFunction(g => JSON.stringify(window.__TT[14].geom) !== g, g0, { timeout: 15000 });
  step('Felipe arrastra una esquina del T14, guarda, y a Ana le cambia el borde al instante');
  await A.p.click('#menu'); await A.p.click('[data-d="draw"]'); await A.p.waitForSelector('#edbar:not([hidden])');
  const cv = await A.p.evaluate(() => { const c = window.__map.getCanvas().getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2 - 60]; });
  for (const [dx, dy] of [[-120, -80], [120, -90], [130, 70], [-110, 80]]) { await A.p.mouse.click(cv[0] + dx, cv[1] + dy); await A.p.waitForTimeout(150); }
  if (!/4 esquinas/.test(await A.p.textContent('#edbar'))) fail('no se registraron los 4 toques: ' + await A.p.textContent('#edbar'));
  if (await A.p.evaluate(() => (window.__map.getSource('fade').serialize().data.features || []).length)) fail('al dibujar un territorio nuevo vuelve la neblina'); else step('al dibujar un territorio nuevo no hay neblina en el mapa');
  await A.p.screenshot({ path: '/tmp/e2e-dibujar.png' });
  await A.p.click('[data-edclose]'); await A.p.click('[data-edsave]');
  if (await A.p.inputValue('#ednum') !== '46') fail('el número sugerido no es 46');
  await A.p.fill('#edst', 'Calle Nueva, Pasaje Uno'); await A.p.screenshot({ path: '/tmp/e2e-guardar-nuevo.png' });
  await A.p.click('[data-edsave]');
  await B.p.waitForFunction(() => window.__TT[46] && window.__TT[46].s === 'Calle Nueva, Pasaje Uno', null, { timeout: 15000 });
  if (!(await B.p.locator('.tb[data-n="46"]').count()) && !(await B.p.evaluate(() => !!document.querySelector('.th')))) fail('Ana no ve el territorio 46 en la lista');
  step('Felipe dibuja el territorio 46 con 4 toques y Ana lo ve al instante');
  await A.p.waitForSelector('[data-edmenu]'); await edit();
  const in46 = await A.p.evaluate(() => { const g = window.__TT[46].geom, r = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0], m = [(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2], c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(m); return [c.left + q.x, c.top + q.y]; });
  await A.p.mouse.click(in46[0], in46[1]);
  if (!(await A.p.locator('#edbar [data-terrdel]').count())) fail('al tocar dentro del territorio (sin manzanas) no se selecciona el territorio'); else step('tocar dentro del territorio, donde no hay manzanas, selecciona el territorio');
  await A.p.click('[data-terrdel]');
  if (!/otra vez para borrar el territorio 46/.test(await A.p.textContent('#edbar'))) fail('el 🗑 del editor no pide confirmación');
  await A.p.click('[data-terrdel]');
  await B.p.waitForFunction(() => !window.__TT[46], null, { timeout: 15000 });
  await A.p.evaluate(() => location.hash = '#territorio-14'); await A.p.waitForSelector('[data-edmenu]');
  await edit(); await A.p.click('#edbar [data-edmore]'); await A.p.waitForSelector('#acts:not([hidden]) [data-terrdel]');
  if (await A.p.locator('#acts [data-edorig]').count()) fail('el menú ⋯ tiene «Volver a la forma original»');
  await A.p.keyboard.press('Escape');
  if (await A.p.locator('#acts').isVisible()) fail('Escape no cierra el menú ⋯');
  if (await A.p.locator('#edbar').isHidden()) fail('Escape en el menú ⋯ también cerró el editor');
  await A.p.click('[data-edcancel]'); await A.p.waitForSelector('#edbar', { state: 'hidden' });
  await admin(db => deleteDoc(doc(db, C + '/formas/14')));
  await B.p.waitForFunction(g => JSON.stringify(window.__TT[14].geom) === g, g0, { timeout: 15000 });
  step('Felipe borra el 46 desde el 🗑 del editor (con segundo toque); Escape en el menú ⋯ cierra solo el menú');

  // editar manzanas (solo ancianos): renumerar con validación, dibujar una nueva y volver a las originales
  const bl14 = p => p.evaluate(() => window.__TT[14].bl.join(','));
  const bl0 = await bl14(B.p);
  // Tab entra y sale del editor; con cambios sin guardar pregunta antes
  await A.p.focus('body'); await A.p.keyboard.press('Tab'); await A.p.waitForSelector('#edbar:not([hidden])', { timeout: 5000 }).catch(() => fail('Tab no abre el editor del territorio elegido'));
  await A.p.waitForTimeout(500); await A.p.keyboard.press('Tab'); await A.p.waitForSelector('#edbar', { state: 'hidden', timeout: 5000 }).catch(() => fail('Tab sin cambios no sale del editor'));
  await A.p.waitForTimeout(1200); await A.p.keyboard.press('Tab'); await A.p.waitForSelector('#edbar:not([hidden])'); await A.p.waitForTimeout(500);
  await A.p.click('[data-mznew]'); await A.p.keyboard.press('Tab');
  await A.p.waitForSelector('#acts:not([hidden]) [data-tabquit]', { timeout: 3000 }).catch(() => fail('Tab con cambios no pregunta si guardar'));
  if (!/Guardar los cambios/.test(await A.p.textContent('#acts'))) fail('la pregunta no dice «¿Guardar los cambios?»');
  await A.p.click('#acts [data-tabstay]'); if (await A.p.locator('#edbar').isHidden()) fail('«Seguir editando» cerró el editor');
  await A.p.keyboard.press('Tab'); await A.p.waitForSelector('#acts:not([hidden]) [data-tabquit]'); await A.p.click('#acts [data-tabquit]');
  await A.p.waitForSelector('#edbar', { state: 'hidden', timeout: 5000 }).catch(() => fail('«Salir sin guardar» no cerró el editor'));
  if ((await bl14(A.p)) !== bl0) fail('«Salir sin guardar» guardó la manzana nueva');
  step('con el T14 elegido, Tab abre el editor y Tab lo cierra; con cambios pregunta «¿Guardar los cambios?» (Seguir editando / Salir sin guardar)');
  await A.p.waitForTimeout(1200);
  await A.p.click('[data-edmenu]'); await A.p.waitForSelector('#edbar:not([hidden])'); await A.p.waitForTimeout(700);
  const lab = n => A.p.evaluate(n => { const b = blocksOf(14).find(b => b.n === n), c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(b.p); return [c.left + q.x, c.top + q.y]; }, n);
  let xy = await lab(2); await A.p.mouse.click(xy[0], xy[1]);
  await A.p.waitForSelector('[data-mznumedit]');
  if (!/Manzana 2/.test(await A.p.textContent('[data-mznumedit]'))) fail('al tocar la manzana 2 no aparece "Manzana 2"');
  await A.p.click('[data-mznumedit]'); await A.p.waitForSelector('#mznum');
  await A.p.fill('#mznum', '3');
  if (!(await A.p.locator('[data-mznumok]').isDisabled())) fail('deja confirmar el número 3 repetido');
  if (!/Ya hay una manzana 3/.test(await A.p.textContent('#mznumerr'))) fail('no avisa que la manzana 3 ya existe');
  if (!(await A.p.locator('[data-edsave]').isDisabled())) fail('deja guardar con dos manzanas 3');
  await A.p.screenshot({ path: '/tmp/e2e-mz-repetida.png' });
  step('Felipe intenta llamar 3 a la manzana 2: la app avisa "Ya hay una manzana 3" y no deja guardar');
  await A.p.fill('#mznum', '20');
  if (await A.p.locator('#mznumerr').count() && !(await A.p.locator('#mznumerr').isHidden())) fail('el aviso sigue con un número libre');
  await A.p.click('[data-mznumok]'); await A.p.keyboard.press('Escape');
  xy = await lab(3); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('#edbar [data-mzdel]');
  await A.p.click('[data-mzdel]'); await A.p.screenshot({ path: '/tmp/e2e-mz-borrar.png' });
  if (!/otra vez para borrar la manzana 3/.test(await A.p.textContent('#edbar'))) fail('el 🗑 de la manzana no pide confirmación');
  await A.p.click('[data-mzdel]');
  if (!/Toca algo para editarlo/.test(await A.p.textContent('#edbar'))) fail('la manzana 3 no se quitó');
  await A.p.click('[data-edundo]'); await A.p.keyboard.press('Escape');
  step('Felipe quita la manzana 3 con el 🗑 de la cápsula (segundo toque) y la recupera con Deshacer');

  // selección múltiple: apagada al abrir, rectángulo, tocar para sumar, mover juntos, quitar varios
  xy = await lab(4); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-mznumedit]');
  if (await A.p.getAttribute('[data-edseltog]', 'aria-pressed') !== 'false') fail('la selección no parte apagada');
  await A.p.click('[data-edseltog]');
  if (await A.p.getAttribute('[data-edseltog]', 'aria-pressed') !== 'true') fail('el botón de selección no se enciende');
  const verts = () => A.p.evaluate(() => { const c = window.__map.getCanvas().getBoundingClientRect(), d = window.__map.getSource('edv')._data; return (d.geojson || d).features.map(f => { const q = window.__map.project(f.geometry.coordinates); return { x: c.left + q.x, y: c.top + q.y, s: f.properties.s, ll: f.geometry.coordinates }; }); });
  let vs = await verts(); const nv = vs.length;
  const bx = [Math.min(...vs.map(v => v.x)) - 45, Math.min(...vs.map(v => v.y)) - 45, Math.max(...vs.map(v => v.x)) + 45, Math.max(...vs.map(v => v.y)) + 45];
  await A.p.mouse.move(bx[0], bx[1]); await A.p.mouse.down(); await A.p.mouse.move((bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2, { steps: 4 });
  if (!(await A.p.locator('#selbox').count())) fail('no se dibuja el rectángulo de selección');
  await A.p.mouse.move(bx[2], bx[3], { steps: 4 }); await A.p.screenshot({ path: '/tmp/e2e-sel-rect.png' }); await A.p.mouse.up();
  vs = await verts();
  if (vs.filter(v => v.s === 1).length !== nv) fail(`el rectángulo no eligió los ${nv} puntos: ${vs.filter(v => v.s === 1).length}`);
  if (!new RegExp(`${nv} puntos`).test(await A.p.textContent('#edbar .edcap'))) fail('la cápsula no dice cuántos puntos hay elegidos');
  await A.p.click('[data-eddelms]');
  if ((await verts()).length !== nv) fail('dejó quitar todos los puntos de la manzana');
  await A.p.mouse.click(Math.max(bx[0] - 60, 20), (bx[1] + bx[3]) / 2); await A.p.waitForTimeout(200);
  if ((await verts()).some(v => v.s === 1)) fail('tocar el mapa vacío no suelta la selección');
  vs = await verts(); await A.p.mouse.click(vs[0].x, vs[0].y); await A.p.mouse.click(vs[2].x, vs[2].y);
  if (!/1 punto/.test(await A.p.textContent('#edbar .edcap'))) fail('un clic sin Shift no deja elegido solo ese punto');
  await A.p.mouse.click(vs[0].x, vs[0].y); await A.p.keyboard.down('Shift'); await A.p.mouse.click(vs[1].x, vs[1].y); await A.p.mouse.click(vs[2].x, vs[2].y);
  if (!/3 puntos/.test(await A.p.textContent('#edbar .edcap'))) fail('Shift + clic no suma puntos');
  await A.p.mouse.click(vs[2].x, vs[2].y); await A.p.keyboard.up('Shift');
  if (!/2 puntos/.test(await A.p.textContent('#edbar .edcap'))) fail('tocar dos puntos no los elige a ambos');
  const ll0 = [vs[0].ll, vs[1].ll];
  const iman = await A.p.getAttribute('[data-edsnaptog]', 'aria-pressed') === 'true'; if (iman) await A.p.click('[data-edsnaptog]');
  const cx = vs.reduce((a, v) => a + v.x, 0) / vs.length, cy = vs.reduce((a, v) => a + v.y, 0) / vs.length, mx = (vs[0].x + vs[1].x) / 2, my = (vs[0].y + vs[1].y) / 2, k = 12 / Math.hypot(cx - mx, cy - my);
  await A.p.mouse.move(vs[1].x, vs[1].y); await A.p.mouse.down(); await A.p.mouse.move(vs[1].x + (cx - mx) * k, vs[1].y + (cy - my) * k, { steps: 5 }); await A.p.mouse.up();
  if (iman) await A.p.click('[data-edsnaptog]');
  vs = await verts();
  const dd = i => [vs[i].ll[0] - ll0[i][0], vs[i].ll[1] - ll0[i][1]];
  if (Math.abs(dd(0)[0]) < 1e-6 || Math.abs(dd(0)[0] - dd(1)[0]) > 2e-6 || Math.abs(dd(0)[1] - dd(1)[1]) > 2e-6) fail('al arrastrar uno no se movieron los dos juntos: ' + JSON.stringify([dd(0), dd(1)]));
  await A.p.screenshot({ path: '/tmp/e2e-sel-mover.png' });
  await A.p.click('[data-eddelms]');
  if (nv >= 5 && (await verts()).length !== nv - 2) fail('el 🗑 no quitó los 2 puntos elegidos');
  if (nv >= 5) await A.p.click('[data-edundo]');
  await A.p.click('[data-edundo]');
  vs = await verts(); if (vs.length !== nv || JSON.stringify(vs[0].ll) !== JSON.stringify(ll0[0])) fail('Deshacer no devolvió los puntos');
  await A.p.click('[data-edseltog]'); await A.p.keyboard.press('Escape'); await A.p.keyboard.press('Escape');
  step(`Felipe enciende la selección, encierra los ${nv} puntos de la manzana 4 con un rectángulo (no deja quitarlos todos), con clic elige uno y con Shift + clic suma o quita, mueve 2 juntos y los quita; Deshacer lo recupera`);

  // manzana con un toque: apagada al abrir; sin calles avisa; con calles alrededor la manzana toma la orilla
  xy = await lab(4); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-edwandtog]');
  if (await A.p.getAttribute('[data-edwandtog]', 'aria-pressed') !== 'false') fail('la manzana con un toque no parte apagada');
  await A.p.click('[data-edwandtog]');
  if (await A.p.getAttribute('[data-edwandtog]', 'aria-pressed') !== 'true') fail('el botón de manzana con un toque no se enciende');
  if (await A.p.locator('#mznum').count()) { await A.p.keyboard.press('Escape'); await A.p.waitForTimeout(100); }
  if (!/Toca dentro de una manzana/.test(await A.p.textContent('#edbar'))) fail('no explica cómo usar la manzana con un toque');
  await A.p.evaluate(() => { document.getElementById("toast").textContent = ""; }); await A.p.mouse.click(Math.max(bx[0] - 60, 20), (bx[1] + bx[3]) / 2); await A.p.waitForTimeout(150);
  if (!/Acércate|no se ven calles/.test(await A.p.textContent('#toast'))) fail('sin calles no avisa: ' + await A.p.textContent('#toast'));
  const cam = await A.p.evaluate(() => { const m = window.__map; return { center: m.getCenter().toArray(), zoom: m.getZoom() }; });
  const b4 = await A.p.evaluate(async () => {
    const m = window.__map, b = blocksOf(14).find(b => b.n === 4), r = (b.g.type === 'Polygon' ? b.g.coordinates : b.g.coordinates[0])[0];
    const xs = r.map(p => p[0]), ys = r.map(p => p[1]), kx = Math.cos(-33.485 * Math.PI / 180) * 111320, ky = 110540, ex = 4 / kx, ey = 4 / ky, fx = 40 / kx, fy = 40 / ky;
    const x0 = Math.min(...xs) - ex, x1 = Math.max(...xs) + ex, y0 = Math.min(...ys) - ey, y1 = Math.max(...ys) + ey;
    const L = c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
    if (m.getLayer('rf-U')) m.removeLayer('rf-U');
    m.addSource('e2e-calles', { type: 'geojson', data: { type: 'FeatureCollection', features: [L([[x0 - fx, y0], [x1 + fx, y0]]), L([[x0 - fx, y1], [x1 + fx, y1]]), L([[x0, y0 - fy], [x0, y1 + fy]]), L([[x1, y0 - fy], [x1, y1 + fy]])] } });
    m.addLayer({ id: 'rf-U', type: 'line', source: 'e2e-calles', paint: { 'line-width': 2 } });
    m.jumpTo({ center: b.p, zoom: 17 }); await new Promise(r => { m.once('idle', r); setTimeout(r, 3000); });
    // a spot inside the block, away from its number (a tap on the number opens the number)
    const inR = (p, r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) o = !o; return o; };
    const c = m.getCanvas().getBoundingClientRect(), lq = m.project(b.p); let tap = null, bd = 0;
    for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const p = [x0 + ex + (x1 - x0 - 2 * ex) * i / 8, y0 + ey + (y1 - y0 - 2 * ey) * j / 8]; if (!inR(p, r)) continue; const q = m.project(p), d = Math.hypot(q.x - lq.x, q.y - lq.y); if (d > bd && d < 60) { bd = d; tap = [c.left + q.x, c.top + q.y]; } }
    return { bb: [x0 + ex, y0 + ey, x1 - ex, y1 - ey], tap, bd };
  });
  await A.p.evaluate(() => { document.getElementById("toast").textContent = ""; });
  if (!b4.tap || b4.bd < 25) fail('no hay dónde tocar la manzana 4 lejos de su número'); xy = b4.tap;
  await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForTimeout(200);
  if (!/Manzana 4 ajustada/.test(await A.p.textContent('#toast'))) fail('el toque no ajustó la manzana 4: ' + await A.p.textContent('#toast'));
  vs = await verts();
  const bb = b4.bb, far = vs.filter(v => v.ll[0] < bb[0] - 2e-5 || v.ll[0] > bb[2] + 2e-5 || v.ll[1] < bb[1] - 2e-5 || v.ll[1] > bb[3] + 2e-5);
  if (vs.length < 4 || far.length) fail(`la manzana no quedó en la orilla de las calles: ${vs.length} puntos, ${far.length} fuera`);
  await A.p.screenshot({ path: '/tmp/e2e-un-toque.png' });
  await A.p.click('[data-edundo]');
  if ((await verts()).length !== nv) fail('Deshacer no devolvió la manzana 4');
  await A.p.click('[data-edwandtog]'); await A.p.keyboard.press('Escape'); await A.p.keyboard.press('Escape');
  await A.p.evaluate(c => { const m = window.__map; m.removeLayer('rf-U'); m.removeSource('e2e-calles'); m.jumpTo(c); }, cam);
  step('Felipe enciende "manzana con un toque": sin calles a la vista le avisa; con calles alrededor, un toque deja la manzana 4 en la orilla, y Deshacer la devuelve');

  // sumar un pedazo: con la manzana 4 elegida, el botón de la cápsula deja dibujar otro pedazo con el mismo número
  xy = await lab(4); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-mzext]');
  if (await A.p.locator('#mznum').count()) { await A.p.keyboard.press('Escape'); await A.p.waitForTimeout(100); }
  await A.p.click('[data-mzext]');
  if (!/pedazo nuevo de la manzana 4/.test(await A.p.textContent('#edbar'))) fail('no explica cómo dibujar el pedazo nuevo');
  const pc = await A.p.evaluate(() => { const b = window.__TT[14].bb, c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2]); return [c.left + q.x, c.top + q.y]; });
  for (const [dx, dy] of [[-20, -15], [20, -15], [20, 15], [-20, 15]]) { await A.p.mouse.click(pc[0] + dx, pc[1] + dy); await A.p.waitForTimeout(120); }
  await A.p.mouse.click(pc[0] - 20, pc[1] - 15); await A.p.waitForTimeout(150);
  const ext = await A.p.evaluate(() => { const d = window.__map.getSource('edp')._data, l = window.__map.getSource('edl')._data; return { polys: (d.geojson || d).features.filter(f => f.geometry.type === 'Polygon').length, lab: (l.geojson || l).features.some(f => f.properties.n === '4' && f.properties.s === 1) }; });
  if (ext.polys !== 2) fail(`la manzana 4 no quedó con 2 pedazos: ${ext.polys}`);
  if (!ext.lab) fail('el número 4 desapareció al sumar el pedazo');
  if ((await verts()).length !== nv + 4) fail('el pedazo nuevo no tiene sus 4 esquinas');
  if (!/Manzana <\/span><b>4/.test(await A.p.innerHTML('#edbar .edcap'))) fail('la cápsula no volvió a la manzana 4 al cerrar el pedazo');
  await A.p.screenshot({ path: '/tmp/e2e-pedazo.png' });
  for (let k = 0; k < 6; k++) await A.p.keyboard.press('Control+z');
  if ((await verts()).length !== nv) fail('Deshacer no quitó el pedazo nuevo');
  await A.p.keyboard.press('Escape'); await A.p.keyboard.press('Escape');
  step('Felipe elige la manzana 4, toca «Sumar otro pedazo», dibuja 4 esquinas y la manzana queda en 2 pedazos con un solo número; Ctrl+Z lo quita');
  await A.p.click('[data-mznew]');
  const ctr = await A.p.evaluate(() => { const b = window.__TT[14].bb, c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2]); return [c.left + q.x, c.top + q.y]; });
  for (const [dx, dy] of [[-30, -25], [30, -25], [30, 25], [-30, 25]]) { await A.p.mouse.click(ctr[0] + dx, ctr[1] + dy); await A.p.waitForTimeout(150); }
  await A.p.click('[data-edclose]');
  await A.p.waitForSelector('[data-mznumedit]');
  if (!/Manzana 2\b/.test(await A.p.textContent('[data-mznumedit]'))) fail('el número sugerido para la manzana nueva no es 2 (el que quedó libre): ' + await A.p.textContent('[data-mznumedit]'));
  await A.p.click('[data-mznumedit]'); await A.p.fill('#mznum', '99'); await A.p.click('[data-mznumok]'); await A.p.keyboard.press('Escape');
  await A.p.screenshot({ path: '/tmp/e2e-mz-nueva.png' });
  await A.p.click('[data-edsave]');
  if (await A.p.locator('#edbar .edmsg.warn').count()) { await A.p.screenshot({ path: '/tmp/e2e-mz-aviso.png' }); await A.p.click('[data-edsave]'); }
  await B.p.waitForFunction(() => { const b = window.__TT[14].bl; return b.includes(20) && b.includes(99) && b.includes(3) && !b.includes(2); }, null, { timeout: 15000 });
  await waitClass(B.p, 20, 's-half');
  await A.p.waitForTimeout(800); await A.p.screenshot({ path: '/tmp/e2e-mz-bordes.png' });
  step('Felipe cambia la manzana 2 por 20 y dibuja la 99; Ana las ve al instante y la marca "a medias" sigue en la 20');
  await A.p.waitForSelector('[data-edmenu]');
  await admin(db => deleteDoc(doc(db, C + '/manzanas/14')));
  await B.p.waitForFunction(b => window.__TT[14].bl.join(',') === b, bl0, { timeout: 15000 });
  step('las manzanas del T14 vuelven a las originales desde la consola y Ana lo ve');

  // mover y centrar números (manzana y territorio)
  const scr = (p, ll) => p.evaluate(ll => { const c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(ll); return [c.left + q.x, c.top + q.y]; }, ll);
  const dragTo = async (a, dx, dy) => { await A.p.mouse.move(a[0], a[1]); await A.p.mouse.down(); await A.p.mouse.move(a[0] + dx / 2, a[1] + dy / 2, { steps: 5 }); await A.p.mouse.move(a[0] + dx, a[1] + dy, { steps: 5 }); await A.p.mouse.up(); await A.p.waitForTimeout(300); };
  const saveEd = async () => { await A.p.click('[data-edsave]'); await A.p.waitForTimeout(300); if (await A.p.locator('#edbar:not([hidden]) .edmsg.warn').count()) await A.p.click('[data-edsave]'); await A.p.waitForSelector('#edbar', { state: 'hidden' }); };
  const p1 = await B.p.evaluate(() => blocksOf(14).find(b => b.n === 1).p);
  await edit(); xy = await lab(1); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-mznumedit]');
  await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('#mznum');
  step('tocar el número de la manzana seleccionada abre el cambio de número');
  await A.p.keyboard.press('Escape');
  await dragTo(xy, 45, 35); await A.p.screenshot({ path: '/tmp/e2e-num-mover.png' });
  await saveEd();
  await B.p.waitForFunction(p => { const b = blocksOf(14).find(b => b.n === 1); return b.m === 1 && JSON.stringify(b.p) !== JSON.stringify(p); }, p1, { timeout: 15000 });
  step('Felipe arrastra el número de la manzana 1 y Ana lo ve en su nuevo lugar');
  await edit(); xy = await lab(1); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-mznumedit]');
  await menu('[data-numcenter]'); await saveEd();
  await B.p.waitForFunction(() => { const b = blocksOf(14).find(b => b.n === 1); return !b.m; }, null, { timeout: 15000 });
  step('«Centrar número» devuelve el número de la manzana 1 al medio y Ana lo ve');
  const tl0 = await B.p.evaluate(() => JSON.stringify(window.__TT[14].lp));
  if (tl0 !== 'null') fail('el T14 ya trae número movido: ' + tl0);
  await edit(); await tapBorder(14);
  const tlp = await A.p.evaluate(() => window.__map.getSource('edl').serialize().data.features.find(f => f.properties.t === 1).geometry.coordinates);
  await dragTo(await scr(A.p, tlp), -50, 40); await A.p.screenshot({ path: '/tmp/e2e-num-territorio.png' });
  await saveEd();
  await B.p.waitForFunction(() => !!window.__TT[14].lp, null, { timeout: 15000 });
  const tlB = await B.p.evaluate(() => window.__map.getSource('tl').serialize().data.features.find(f => f.properties.n === 14).geometry.coordinates);
  const lpB = await B.p.evaluate(() => window.__TT[14].lp);
  if (JSON.stringify(tlB) !== JSON.stringify(lpB)) fail('el número del T14 no se dibuja donde quedó');
  step('Felipe arrastra el número del territorio 14 y Ana lo ve ahí');
  await edit(); await menu('[data-numcenter]'); await A.p.waitForTimeout(150);
  if (!/Primero toca una manzana/.test(await A.p.textContent('#toast'))) fail('«Centrar número» sin nada elegido no pide elegir una manzana o el borde');
  if (!(await A.p.locator('#acts[hidden]').count())) fail('el menú no se cerró al pedir elegir algo');
  await tapBorder(14); await menu('[data-numcenter]'); await saveEd();
  await B.p.waitForFunction(() => !window.__TT[14].lp, null, { timeout: 15000 });
  step('«Centrar número» sin nada elegido pide tocar una manzana o el borde; con el borde elegido, centra el número del territorio');
  // límites: el número no sale de su manzana; las manzanas no salen del territorio
  await edit(); xy = await lab(4); await A.p.mouse.click(xy[0], xy[1]); await A.p.waitForSelector('[data-mznumedit]');
  await dragTo(xy, 400, -300); await saveEd();
  await B.p.waitForFunction(() => { const b = blocksOf(14).find(b => b.n === 4); const inR = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; }; const P = b.g.type === 'Polygon' ? [b.g.coordinates] : b.g.coordinates; return b.m === 1 && P.some(pl => inR(b.p, pl[0])); }, null, { timeout: 15000 });
  step('al arrastrar el número de la manzana 4 muy afuera, queda en el borde de adentro de la manzana');
  await edit(); await tapBorder(14);
  const c0 = await A.p.evaluate(() => { const r = window.__TT[14].geom.coordinates[0][0], c = window.__map.getCanvas().getBoundingClientRect(), q = window.__map.project(r); return [c.left + q.x, c.top + q.y]; });
  const gs = await geom14(B.p); await dragTo(c0, 60, 10); await A.p.screenshot({ path: '/tmp/e2e-achicar.png' });
  await saveEd();
  await B.p.waitForFunction(gs => { const T = window.__TT[14].geom, P = T.type === 'Polygon' ? [T.coordinates] : T.coordinates, ar = m => m.reduce((a, pl) => a + Math.abs(pl[0].reduce((s, p, i, r) => i ? s + (r[i - 1][0] - p[0]) * (r[i - 1][1] + p[1]) : s, 0) / 2), 0);
    if (JSON.stringify(window.__TT[14].geom) === gs) return false; const bs = blocksOf(14).filter(b => b.g); return bs.length && bs.every(b => { const g = b.g.type === 'Polygon' ? [b.g.coordinates] : b.g.coordinates; const a = ar(g); return a > 0 && ar(polygonClipping.intersection(g, P)) >= a * 0.995; }); }, gs, { timeout: 15000 });
  step('Felipe achica el T14 arrastrando una esquina hacia adentro: las manzanas se recortan solas y ninguna queda fuera');
  await admin(db => deleteDoc(doc(db, C + '/formas/14'))); await admin(db => deleteDoc(doc(db, C + '/manzanas/14')));
  for (const x of [A, B]) await x.p.waitForFunction(b => window.__TT[14].bl.join(',') === b && !window.__TT[14].edited, bl0, { timeout: 15000 });

  // número, calles y color; cambiar número; borrar y recuperar
  await menu('[data-edinfo]'); await A.p.waitForSelector('#ednum');
  await A.p.fill('#ednum', '13');
  if (!/Ya existe el territorio 13/.test(await A.p.textContent('#ednumerr'))) fail('no avisa que el territorio 13 ya existe');
  if (!(await A.p.locator('[data-edsave]').isDisabled())) fail('deja guardar con el número 13 repetido');
  await A.p.screenshot({ path: '/tmp/e2e-t-repetido.png' });
  step('Felipe intenta cambiar el T14 al número 13: la app avisa que ya existe y no deja guardar');
  await A.p.fill('#ednum', '50'); await A.p.click('[data-edsave]');
  await B.p.waitForFunction(() => window.__TT[50] && !window.__TT[14], null, { timeout: 15000 });
  if (await B.p.evaluate(() => window.__TT[50].bl.join(',')) !== bl0) fail('las manzanas no se fueron con el territorio');
  await B.p.evaluate(() => location.hash = '#territorio-50'); await waitClass(B.p, 1, 's-done');
  step('Felipe cambia el T14 al número 50; Ana ve el 50 con las mismas manzanas y la manzana 1 sigue completa');
  await A.p.waitForSelector('[data-edmenu]'); await menu('[data-edinfo]'); await A.p.waitForSelector('#ednum');
  await A.p.fill('#ednum', '14'); await A.p.click('[data-edsave]');
  await B.p.waitForFunction(() => window.__TT[14] && !window.__TT[50], null, { timeout: 15000 });
  await B.p.evaluate(() => location.hash = '#territorio-14'); await waitClass(B.p, 1, 's-done');
  step('y lo devuelve al 14: todo vuelve igual');
  await A.p.evaluate(() => location.hash = '#territorio-45'); await A.p.waitForSelector('[data-edmenu]');
  await menu('[data-terrdel]', 2);
  await B.p.waitForFunction(() => !window.__TT[45], null, { timeout: 15000 });
  await A.p.waitForSelector('[data-restore="45"]', { timeout: 10000 });
  await A.p.screenshot({ path: '/tmp/e2e-borrados.png' });
  await A.p.click('[data-restore="45"]');
  await B.p.waitForFunction(() => !!window.__TT[45], null, { timeout: 15000 });
  step('Felipe borra el T45 (original) para todos y lo recupera desde la lista; Ana lo ve desaparecer y volver');

  // el enfoque sigue a la pantalla: mover el mapa a otro territorio lo enfoca sin mover la cámara; alejarse muestra todos
  await A.p.evaluate(() => location.hash = '#territorio-14'); await A.p.waitForFunction(() => location.hash === '#territorio-14'); await A.p.waitForTimeout(1500);
  const cam15 = await A.p.evaluate(async () => { const m = window.__map, b = window.__TT[15].bb; m.jumpTo({ center: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], zoom: 17.2 }); await new Promise(r => setTimeout(r, 600)); return m.getZoom(); });
  await A.p.waitForFunction(() => location.hash === '#territorio-15', null, { timeout: 4000 }).catch(() => fail('al llevar la pantalla al T15 sigue enfocado otro: ' + 'hash'));
  if (Math.abs((await A.p.evaluate(() => window.__map.getZoom())) - cam15) > .01) fail('al cambiar de territorio la cámara se movió sola');
  await A.p.evaluate(async () => { const m = window.__map; m.jumpTo({ zoom: 13 }); await new Promise(r => setTimeout(r, 600)); });
  await A.p.waitForFunction(() => !location.hash, null, { timeout: 4000 }).catch(() => fail('al alejarse sigue enfocado un territorio'));
  if (Math.abs((await A.p.evaluate(() => window.__map.getZoom())) - 13) > .01) fail('al alejarse la cámara saltó a otra vista');
  step('con el T14 enfocado, Felipe mueve el mapa al T15 y el enfoque pasa solo al 15 sin mover la cámara; al alejarse se ven todos, sin saltos');
  await B.p.evaluate(() => location.hash = '#territorio-14'); await B.p.waitForSelector('.blk[data-b="3"]');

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
  // al abrir, el mapa dibuja los bordes cambiados en Senda (no los originales), aunque lleguen mientras el mapa carga
  await A.p.waitForFunction(() => window.__map && window.__map.loaded() && Object.values(window.__TT).some(t => t.edited), null, { timeout: 20000 }).catch(() => fail('después de recargar no hay territorios cambiados para revisar'));
  await A.p.waitForTimeout(800);
  const drawn = await A.p.evaluate(() => { const d = window.__map.getSource('terr')._data, D = d.geojson || d; return Object.values(window.__TT).filter(t => t.edited).map(t => { const f = D.features.find(f => f.properties.n === t.n); return [t.n, !!f && JSON.stringify(f.geometry.coordinates) === JSON.stringify(t.geom.coordinates)]; }); });
  if (drawn.some(x => !x[1])) fail('al abrir, el mapa dibuja la forma original de: ' + drawn.filter(x => !x[1]).map(x => x[0]).join(', '));
  step(`al abrir, el mapa dibuja ${drawn.length === 1 ? 'el territorio cambiado' : `los ${drawn.length} territorios cambiados`} con su forma guardada`);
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
