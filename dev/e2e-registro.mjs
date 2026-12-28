// Prueba del registro de entradas (npm run test:registro). Requiere la app servida en http://localhost:8000,
// igual que test:e2e. Capturas en /tmp/reg-*.png.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc, Timestamp } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

process.env.TZ = 'America/Santiago'; // la misma zona que los navegadores de la prueba
const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const ents = () => admin(async db => (await getDocs(collection(db, C + '/entradas'))).docs.map(d => ({ id: d.id, ...d.data() })));
const until = async (f, ms = 10000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)); } return false; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const person = async (sub, name, rol, opt = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', timezoneId: 'America/Santiago', locale: 'es-CL', ...opt });
  await ctx.addInitScript(() => localStorage.setItem('senda-ubic', '0'));
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail('error de JS: ' + e.message));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(u => window.__emuLogin(u), { sub, email: sub + '@ejemplo.cl', email_verified: true, name });
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  let id; await until(async () => id = await admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === name)?.id));
  if ((await ents()).some(e => e.uid === id)) fail('se anotó a alguien que todavía no tiene acceso');
  await admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol })); await p.waitForSelector('#gate', { state: 'hidden' });
  return { ctx, p, id };
};
const age = (p, id, min) => p.evaluate(([k, t]) => localStorage.setItem(k, t), ['senda-vez-' + id, Date.now() - min * 6e4]);
const vis = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const ana = await person('ana', 'Ana Prueba', 'publicador'), n = async () => (await ents()).filter(e => e.uid === ana.id).length;
  if (!await until(async () => await n() === 1)) fail('no se anotó la primera entrada');
  const e = (await ents())[0]; if (e.nombre !== 'Ana Prueba' || Math.abs(e.ts.toMillis() - Date.now()) > 6e4 || 'h' in e) fail('la entrada quedó mal: ' + JSON.stringify(e));
  await ana.p.reload(); await ana.p.waitForSelector('#gate', { state: 'hidden' }); await ana.p.waitForTimeout(1500);
  if (await n() !== 1) fail('volver enseguida se anotó como otra entrada');
  await vis(ana.p, true); await age(ana.p, ana.id, 31); await vis(ana.p, false);
  if (!await until(async () => await n() === 2)) fail('volver después de 30 minutos no se anotó');
  step('se anota al abrir y al volver después de 30 minutos; antes es la misma entrada');

  await vis(ana.p, true); await ana.ctx.setOffline(true); await age(ana.p, ana.id, 40); await vis(ana.p, false); await ana.p.waitForTimeout(1500);
  if (await n() !== 2) fail('sin internet no debería llegar nada todavía');
  await ana.ctx.setOffline(false);
  if (!await until(async () => (await ents()).some(e => e.uid === ana.id && e.h), 30000)) fail('la entrada sin internet no llegó al reconectar');
  await ana.p.click('#menu'); if (await ana.p.isVisible('[data-d="reg"]')) fail('un publicador ve la opción del registro');
  if (/entradas|registro/i.test(await ana.p.innerText('body'))) fail('la app le menciona el registro a un publicador');
  step('sin internet llega al reconectar; un publicador no ve el registro');

  const luis = await person('luis', 'Luis Prueba', 'admin'); await luis.p.click('#menu'); await luis.p.waitForSelector('[data-d="copia"]');
  if (await luis.p.isVisible('[data-d="reg"]')) fail('un anciano ve la opción del registro');
  step('un anciano tampoco ve el registro');

  const t = (d, h, m) => { const x = new Date(Date.now() - d * 864e5); x.setHours(h, m, 0, 0); return Timestamp.fromDate(x); };
  await admin(async db => {
    for (const [i, nombre, rol] of [['marcos', 'Marcos Díaz', 'conductor'], ['pedro', 'Pedro Lara', 'publicador']]) await setDoc(doc(db, C + '/miembros/' + i), { nombre, email: '', foto: '', rol, desde: 1 });
    for (const [i, [uid, nombre, ts]] of [['marcos', 'Marcos Díaz', t(1, 19, 20)], ['marcos', 'Marcos Díaz', t(1, 9, 5)], [luis.id, 'Luis Prueba', t(1, 8, 40)], ['fue', 'Rosa <b>Vega</b>', t(4, 17, 48)], ['marcos', 'Marcos Díaz', t(29, 12, 0)], ['marcos', 'Marcos Díaz', t(32, 12, 0)], ['fue', 'Rosa Vega', t(60, 12, 0)]].entries()) await setDoc(doc(db, C + '/entradas/s' + i), { uid, nombre, ts });
  });
  const dev = await person('fel', 'Felipe Prueba', 'dev'), p = dev.p;
  if (!await until(async () => { const x = await ents(); return !x.some(e => ['s5', 's6'].includes(e.id)) && x.some(e => e.id === 's4'); })) fail('no se borraron solas las de más de 30 días');
  step('al abrir el Dev se borran las de más de 30 días y quedan las demás');

  await p.waitForFunction(() => document.getElementById('load').hidden); await p.click('#menu'); await p.click('[data-d="reg"]'); await p.waitForSelector('#rgl h3');
  await p.waitForFunction(() => /Pedro|Marcos/.test(document.getElementById('rgl').textContent)); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/reg-dia.png' });
  let x = await p.innerText('#rgl'); for (const w of ['Hoy, ', 'Ayer, ', '3 personas', '2 personas', '19:20', 'Rosa <b>Vega</b>', 'Ya no es miembro']) if (!x.includes(w)) fail('falta en «Por día»: ' + w);
  await p.click('#rgl summary:has-text("Marcos")'); if (!(await p.innerText('#rgl details[open]')).includes('09:05')) fail('al tocar a la persona no se ven todas sus horas');
  await vis(ana.p, true); await age(ana.p, ana.id, 45); const n0 = await n(); await vis(ana.p, false);
  if (!await until(async () => (await p.innerText('#rgl')).includes(`${n0 + 1} entradas`))) fail('el panel no se actualiza solo');
  if (!await p.isVisible('#rgl details[open]')) fail('al actualizarse se cerró el detalle abierto'); await p.screenshot({ path: '/tmp/reg-detalle.png' });
  await p.click('[data-rgby="persona"]'); x = await p.innerText('#rgl'); await p.screenshot({ path: '/tmp/reg-persona.png' });
  for (const w of ['Última entrada', '3 entradas en 30 días', 'Pedro Lara', 'Sin entradas']) if (!x.includes(w)) fail('falta en «Por persona»: ' + w);
  await p.keyboard.press('Escape'); if (await p.isVisible('#rg')) fail('Escape no cierra el panel');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.click('#menu'); await p.click('[data-d="reg"]'); await p.waitForSelector('#rgl h3'); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/reg-pc.png' });
  await admin(db => updateDoc(doc(db, C + '/miembros/' + dev.id), { rol: 'admin' })); await p.waitForSelector('#rg', { state: 'hidden' });
  step('el panel muestra por día y por persona, se actualiza solo y se cierra si deja de ser Dev');
} catch (e) { fail(e.message); } finally { await browser.close(); await env.cleanup(); }
