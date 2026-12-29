// Quien ya no tiene ficha (expulsado, rechazado o que nunca pidió acceso) no se queda en la pantalla de carga al reabrir
// (npm run test:expulsado). Requiere la app servida en http://localhost:8000, igual que test:e2e.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { const r = await f(); if (r) return r; await new Promise(r => setTimeout(r, 150)); } return null; };
const browser = await chromium.launch();
const says = (p, t) => p.waitForSelector(`#gate:not([hidden]) #gbody h1:has-text("${t}")`);
const opened = p => p.waitForSelector('#gate', { state: 'hidden' });
const ref = (db, u) => doc(db, C + '/miembros/' + u.id);
const role = (u, rol) => admin(db => updateDoc(ref(db, u), { rol }));
const kick = u => admin(db => deleteDoc(ref(db, u)));
async function person(sub) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('senda-ubic', '0'); } catch (e) { /* about:blank */ } });
  const p = await ctx.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => fail(`${sub}: error de JS: ${e.message}`));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]'); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(s => window.__emuLogin({ sub: s, email: s + '@ejemplo.cl', email_verified: true, name: s }), sub);
  await says(p, 'Pide acceso');
  return { ctx, p, sub };
}
async function ask(u) {
  await u.p.click('#gbody [data-ask]'); await says(u.p, 'Esperando aprobación');
  u.id = await until(() => admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === u.sub)?.id));
}
const casos = {
  async abierta() {
    const u = await person('abierta'); await ask(u); await role(u, 'publicador'); await opened(u.p);
    await kick(u); await says(u.p, 'Ya no tienes acceso');
    await u.p.reload(); await says(u.p, 'Pide acceso');
    await u.p.reload(); await says(u.p, 'Pide acceso');
    await ask(u); await role(u, 'conductor'); await opened(u.p); await u.p.reload(); await opened(u.p);
    step('expulsado con la app abierta: al reabrir puede pedir acceso, y aceptado vuelve a entrar');
  },
  async cerrada() {
    const u = await person('cerrada'); await ask(u); await role(u, 'publicador'); await opened(u.p);
    await u.p.goto('about:blank'); await kick(u);
    await u.p.goto(URL0); await says(u.p, 'Ya no tienes acceso');
    await u.p.goto(URL0 + '&inv=abcdef123456'); await says(u.p, 'Esperando aprobación');
    step('expulsado con la app cerrada: una invitación nueva envía su solicitud');
  },
  async rechazada() {
    const u = await person('rechazada'); await ask(u); await kick(u); await says(u.p, 'Solicitud no aceptada');
    await u.p.reload(); await says(u.p, 'Pide acceso');
    step('solicitud rechazada: al reabrir puede pedir acceso');
  },
  async sinpedir() {
    const u = await person('sinpedir'); await u.p.reload(); await says(u.p, 'Pide acceso');
    step('entró y no pidió acceso: al reabrir puede pedirlo');
  }
};
await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
await Promise.all(Object.entries(casos).map(([n, f]) => f().catch(e => fail(`${n}: ${e.message.split('\n').slice(0, 3).join(' ')}`))));
await browser.close(); await env.cleanup(); process.exit();
