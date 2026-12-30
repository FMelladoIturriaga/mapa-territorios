// Prueba de la jornada en curso (npm run test:jornada): el capitán comparte dónde está y todos lo ven solo mientras dura.
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Capturas en /tmp/jor-*.png. Nombres inventados.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

process.env.TZ = 'America/Santiago';
const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia', TEMA = process.env.TEMA || 'dark';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const lee = p => admin(async db => (await getDoc(doc(db, C + '/' + p))).data());
const until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)); } return false; };
const z = x => String(x).padStart(2, '0'), iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const person = async (sub, name, rol, geo) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +process.env.ESCALA || 1, reducedMotion: 'reduce', timezoneId: 'America/Santiago', locale: 'es-CL' });
  await ctx.addInitScript(t => { localStorage.setItem('senda-ubic', '0'); localStorage.setItem('senda-tema', t); }, TEMA);
  if (geo) { await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation(geo); }
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail(name + ', error de JS: ' + e.message));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(u => window.__emuLogin(u), { sub, email: sub + '@ejemplo.cl', email_verified: true, name });
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  let id; await until(async () => id = await admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === name)?.id));
  await admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol })); await p.waitForSelector('#gate', { state: 'hidden' }); await p.waitForFunction(() => window.__map && document.getElementById('load').hidden, null, { timeout: 40000 });
  return { ctx, p, id };
};
const a = (p, x) => p.click(`[data-a="${x}"]`), foto = (p, n) => p.screenshot({ path: `${process.env.FOTOS || '/tmp'}/jor-${n}.png` });
const con = async (p, sel, t, m) => { if (!await until(async () => (await p.innerText(sel).catch(() => '')).toLowerCase().includes(t.toLowerCase()))) fail(`${m || 'falta'}: «${t}» en ${sel} → ${(await p.innerText(sel).catch(() => '(no está)')).slice(0, 300).replace(/\n/g, ' | ')}`); };
const curso = p => p.evaluate(() => __map.getSource('jor').serialize().data.features.map(f => f.properties.n));
const recarga = async p => { await p.reload(); await p.waitForSelector('#gate', { state: 'hidden' }); await p.waitForFunction(() => window.__map && document.getElementById('load').hidden, null, { timeout: 40000 }); };
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const [cap, pub] = await Promise.all([person('vera', 'Carlos Vera', 'conductor', { longitude: -70.67, latitude: -33.49, accuracy: 9 }), person('pepe', 'Pepe Prueba', 'publicador')]);
  const c14 = await cap.p.evaluate(() => labelPt(__TT[14].geom)); await cap.ctx.setGeolocation({ longitude: c14[0], latitude: c14[1], accuracy: 9 });
  if (await pub.p.evaluate(() => { document.getElementById('menu').click(); const r = !!document.querySelector('[data-d="jor"]'); document.getElementById('scrim').click(); return r; })) fail('un publicador puede empezar una jornada');

  // --- sale del programa: la salida de ahora es del capitán
  const h = new Date(Date.now() + 6e5), f = iso(h), sid = `${f}-${z(h.getHours())}${z(h.getMinutes())}-aaaa`;
  await admin(async db => { await setDoc(doc(db, C + '/datos/capitanes'), { m: { cv: { n: 'C. Vera', uid: cap.id, hab: [] } }, por: 'x', ts: 1 });
    await setDoc(doc(db, C + '/programa/' + f.slice(0, 7)), { est: 'publicado', terr: [14], s: { [sid]: { f, h: `${z(h.getHours())}:${z(h.getMinutes())}`, t: [14], l: '', ln: 'Casa Molina', ld: '', lp: [c14[0] + .001, c14[1]], c: 'cv', cn: 'C. Vera' } }, por: 'x', ts: 1 }); });
  await con(cap.p, '#salcap', 'Empezar jornada'); if ((await pub.p.innerText('#salcap').catch(() => '')).includes('Empezar jornada')) fail('al publicador se le ofrece empezar');
  await a(cap.p, 'jor:' + sid); await con(cap.p, '#pgs', 'El recorrido no se guarda'); await foto(cap.p, 'empezar');
  if (await lee('jornadas/' + cap.id)) fail('comparte antes de confirmar'); if (await pub.p.locator('.capm').count()) fail('se ve al capitán antes de empezar');
  await a(cap.p, 'jya'); await con(cap.p, '#salcap', 'Todos ven dónde estás');
  await pub.p.waitForSelector('.capm'); await con(pub.p, '#salcap', 'Territorio 14 · C. Vera'); if (String(await curso(pub.p)) !== '14') fail('no se destaca el territorio en curso'); await foto(pub.p, 'publicador');
  step('el capitán empieza su jornada; el publicador ve su ícono y el territorio en curso');

  await a(pub.p, 'jver:' + cap.id); await pub.p.waitForTimeout(1500); await foto(pub.p, 'capitan');
  // --- se mueve antes de los 20 s y se queda quieto: esa ubicación igual tiene que llegar
  const a0 = await pub.p.evaluate(() => document.querySelector('.capm').style.transform), p0 = (await lee('jornadas/' + cap.id)).p;
  await cap.ctx.setGeolocation({ longitude: c14[0] + .0006, latitude: c14[1] + .0004, accuracy: 9 });
  if (!await until(async () => String((await lee('jornadas/' + cap.id)).p) !== String(p0), 26000)) fail('no se envió la nueva ubicación');
  if (!await until(() => pub.p.evaluate(a => document.querySelector('.capm').style.transform !== a, a0))) fail('el ícono no se movió'); step('el capitán camina y su ícono se mueve en los demás teléfonos');

  // --- cambia de territorio, y vuelve a abrir la app
  await a(cap.p, 'jor:'); await foto(cap.p, 'opciones'); await a(cap.p, 'jterr'); await cap.p.click('#pgs .tqs [data-a="eterr:15"]'); await con(pub.p, '#salcap', 'Territorio 15'); if (!await until(async () => String(await curso(pub.p)) === '15')) fail('el territorio destacado no cambió');
  if (!await until(async () => String((await lee('realidad/' + sid))?.t) === '15')) fail('el cambio no quedó en la salida');
  await Promise.all([recarga(cap.p), recarga(pub.p)]); await pub.p.waitForSelector('.capm'); await con(cap.p, '#salcap', 'Todos ven dónde estás', 'al volver a abrir no sigue la jornada');
  step('cambia de territorio y todos lo ven; al volver a abrir Senda la jornada sigue');

  // --- ubicación antigua, y término
  await admin(db => updateDoc(doc(db, C + '/jornadas/' + cap.id), { ts: new Date(Date.now() - 12 * 6e4) })); await con(pub.p, '#salcap', 'hace 12 minutos'); if (!await pub.p.locator('.capm.vi').count()) fail('una ubicación antigua se ve como si fuera de ahora');
  await a(cap.p, 'jfin'); await con(cap.p, '#pg', '¿Cómo salió?'); if (!await until(async () => !(await lee('jornadas/' + cap.id)))) fail('la jornada no se borró'); if (!await until(async () => !(await pub.p.locator('.capm').count()) && !(await curso(pub.p)).length)) fail('al terminar sigue visible');
  step('una ubicación antigua se nota; al terminar desaparece para todos y no queda guardada');

  // --- sin programa, desde el menú; si se olvida de terminar, termina sola
  await cap.p.keyboard.press('Escape'); await admin(db => setDoc(doc(db, C + '/programa/' + f.slice(0, 7)), { est: 'borrador', terr: [], s: {}, por: 'x', ts: 1 })); await cap.p.waitForTimeout(500);
  await cap.p.click('#menu'); await cap.p.click('[data-d="jor"]'); await con(cap.p, '#pgs', 'Elige el territorio'); await a(cap.p, 'jterr'); await cap.p.click('#pgs .tqs [data-a="eterr:20"]'); await a(cap.p, 'jya'); await con(pub.p, '#salcap', 'Territorio 20'); await pub.p.waitForSelector('.capm');
  await admin(db => updateDoc(doc(db, C + '/jornadas/' + cap.id), { fin: new Date(Date.now() + 2000) }));
  if (!await until(async () => !(await pub.p.locator('.capm').count()), 40000)) fail('pasada la hora de término sigue visible'); if (!await until(async () => !(await lee('jornadas/' + cap.id)), 40000)) fail('al vencer no se borró'); step('sin programa también se puede; si se olvida de terminarla, termina sola');

  // --- sin permiso de ubicación, y salir de la cuenta
  await cap.ctx.clearPermissions(); await recarga(cap.p); await cap.p.evaluate(() => { navigator.geolocation.watchPosition = (ok, er) => { setTimeout(() => er({ code: 1 }), 50); return 1; }; });
  await cap.p.click('#menu'); await cap.p.click('[data-d="jor"]'); await a(cap.p, 'jterr'); await cap.p.click('#pgs .tqs [data-a="eterr:20"]'); await a(cap.p, 'jya'); await con(cap.p, '#salcap', 'Sin permiso de ubicación'); await con(pub.p, '#salcap', 'Todavía no llega su ubicación'); if (await pub.p.locator('.capm').count()) fail('hay ícono sin ubicación');
  await cap.p.click('#menu'); await cap.p.click('[data-d="logout"]'); if (!await until(async () => !(await lee('jornadas/' + cap.id)))) fail('al salir de la cuenta la jornada siguió'); step('sin permiso se ve solo el territorio; al salir de la cuenta la jornada termina');
} catch (e) { fail(e.message); } finally { await browser.close(); await env.cleanup(); }
process.exit(process.exitCode || 0);
