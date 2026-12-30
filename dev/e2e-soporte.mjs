// Prueba del soporte (npm run test:soporte): revisión, reporte, avisos automáticos y panel del Dev.
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Capturas en /tmp/sop-*.png. Nombres inventados.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)); } return false; };
const inf = () => admin(async db => (await getDocs(collection(db, C + '/soporte'))).docs.map(d => ({ id: d.id, ...d.data() })));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const abre = async (name, errs = true) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +process.env.ESCALA || 1, reducedMotion: 'reduce', timezoneId: 'America/Santiago', locale: 'es-CL' });
  await ctx.addInitScript(() => localStorage.setItem('senda-ubic', '0')); const p = await ctx.newPage(); p.setDefaultTimeout(15000); if (errs) p.on('pageerror', e => fail(name + ', error de JS: ' + e.message));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin); return { ctx, p };
};
const entra = async (q, sub, name, rol) => {
  const { p } = q; await p.evaluate(u => window.__emuLogin(u), { sub, email: sub + '@ejemplo.cl', email_verified: true, name });
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  await until(async () => q.id = await admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === name)?.id));
  await admin(db => updateDoc(doc(db, C + '/miembros/' + q.id), { rol })); await p.waitForSelector('#gate', { state: 'hidden' }); await p.waitForFunction(() => document.getElementById('load').hidden, null, { timeout: 40000 }); return q;
};
const menu = async (p, d) => { await p.click('#menu'); await p.click(`[data-d="${d}"]`); }, foto = (p, n) => p.screenshot({ path: `${process.env.FOTOS || '/tmp'}/sop-${n}.png` });
const con = async (p, sel, t, m) => { if (!await until(async () => (await p.innerText(sel).catch(() => '')).includes(t))) fail(`${m || 'falta'}: «${t}» en ${sel} → ${(await p.innerText(sel).catch(() => '(no está)')).slice(0, 500).replace(/\n/g, ' | ')}`); };
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const [pepe, fel] = await Promise.all([abre('Pepe', false), abre('Felipe')]);
  await pepe.p.click('#atasco'); await con(pepe.p, '#sp', 'No hay una cuenta abierta'); await con(pepe.p, '#sp', 'Copia el informe'); if (await pepe.p.isVisible('#sp [data-sp="envia"]')) fail('sin cuenta se ofrece enviar'); await pepe.p.keyboard.press('Escape');
  step('en la pantalla de entrada se puede revisar qué falla, aunque no haya cuenta');

  await Promise.all([entra(pepe, 'pepe', 'Pepe Prueba', 'publicador'), entra(fel, 'fel', 'Felipe Prueba', 'dev')]); let p = pepe.p;
  if ((await inf()).length) fail('entrar normalmente generó avisos: ' + JSON.stringify((await inf()).map(x => x.que)));
  await p.click('#menu'); if (await p.isVisible('[data-d="sop"]')) fail('un publicador ve «Soporte»'); await p.click('[data-d="ayuda"]');
  await con(p, '#spl', 'Al día'); for (const t of ['Internet', 'Servidor de la congregación', 'Publicador', 'Mapa', 'Ubicación']) await con(p, '#spl', t); if (await p.locator('#spl .mal').count()) fail('algo sale mal sin fallas: ' + await p.innerText('#spl')); await foto(p, 'revision');
  await p.fill('#sptx', 'Marqué una <b>manzana</b> y no se guardó'); await p.click('[data-sp="envia"]'); await con(p, '#sp', 'Enviado. Gracias'); await p.keyboard.press('Escape'); if (await p.isVisible('#sp')) fail('Escape no cierra');
  step('una persona revisa su teléfono y envía un reporte');

  // --- fallas que se avisan solas: un error de la app y un guardado rechazado
  await p.evaluate(() => { setTimeout(() => { throw new Error('Falla inventada'); }, 0); });
  if (!await until(async () => (await inf()).some(x => x.tipo === 'auto' && x.que.includes('Falla inventada')))) fail('el error no llegó solo'); await p.evaluate(() => { setTimeout(() => { throw new Error('Falla inventada'); }, 0); }); await p.waitForTimeout(6500);
  if ((await inf()).filter(x => x.que.includes('Falla inventada')).length !== 1) fail('la misma falla se avisó más de una vez');
  await p.evaluate(() => FBX.setDoc(FBX.doc(__store.db, 'congregaciones/ochagavia/territorios/14'), { m: {} }).catch(() => {}));
  if (!await until(async () => (await inf()).some(x => x.tipo === 'auto' && x.que.includes('No se pudo guardar territorios/14')))) fail('el guardado rechazado no se avisó'); step('un error de la app y un guardado rechazado se avisan solos, una vez cada uno');

  // --- sin internet queda anotado
  await pepe.ctx.setOffline(true); await p.waitForTimeout(3500); if (await p.isVisible('#offok')) await p.click('#offok'); await menu(p, 'ayuda'); await con(p, '#spl', 'no hay internet'); await p.keyboard.press('Escape'); await pepe.ctx.setOffline(false); await p.waitForTimeout(1500);
  const D = await p.evaluate(() => DIA.lee().map(x => x.m).join('|')); for (const t of ['Abrió Senda', 'Mapa listo', 'Entró a la congregación', 'Se fue el internet', 'Volvió el internet']) if (!D.includes(t)) fail('falta en el diario: ' + t); step('los cortes de internet quedan en el diario del equipo');

  // --- el Dev
  p = fel.p; await p.waitForSelector('.mdot:not([hidden])'); await menu(p, 'sop'); await con(p, '#sp', 'Por revisar (3)'); await con(p, '#sp', '«Marqué una <b>manzana</b> y no se guardó»'); await con(p, '#sp', 'no tiene permiso'); await foto(p, 'lista');
  await p.click('#sp .ri:has-text("no tiene permiso")'); await con(p, '#sp', 'Causa probable'); await con(p, '#sp .di3', 'permission-denied'); await con(p, '#sp .di3', 'Falla inventada'); await foto(p, 'detalle');
  await p.evaluate(() => { navigator.clipboard.writeText = t => { window.__cp = t; return Promise.resolve(); }; }); await p.click('[data-sp="copia"]'); const t = await p.evaluate(() => window.__cp || ''); for (const w of ['INFORME DE SENDA', 'Pepe Prueba (publicador)', 'Causa probable', 'DIARIO', 'permission-denied']) if (!t.includes(w)) fail('falta en el informe copiado: ' + w);
  await p.click('[data-sp="listo"]'); await con(p, '#sp', 'Por revisar (2)'); await p.click('[data-sp="listos"]'); await con(p, '#sp', 'no tiene permiso'); step('el Dev ve cada falla con su causa probable, la copia y la marca como resuelta');
  await admin(db => updateDoc(doc(db, C + '/miembros/' + fel.id), { rol: 'admin' })); await p.waitForSelector('#sp', { state: 'hidden' }); await p.click('#menu'); if (await p.isVisible('[data-d="sop"]')) fail('un anciano ve «Soporte»'); step('si deja de ser Dev, el panel se cierra');
} catch (e) { fail(e.message); } finally { await browser.close(); await env.cleanup(); }
process.exit(process.exitCode || 0);
