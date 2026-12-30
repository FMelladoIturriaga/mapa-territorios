// Errores encontrados al revisar la app el 29 dic 2026: cada caso es uno que fallaba antes (npm run test:errores).
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Todos los nombres y direcciones son inventados.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

process.env.TZ = 'America/Santiago';
const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia', solo = process.argv[2];
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const lee = p => admin(async db => (await getDoc(doc(db, C + '/' + p))).data()), pon = (p, d) => admin(db => setDoc(doc(db, C + '/' + p), d));
const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { const r = await f(); if (r) return r; await new Promise(r => setTimeout(r, 120)); } return false; };
const fail = m => { console.error('✖', m); process.exitCode = 1; }, ok = (c, m) => { if (!c) throw new Error(m); };
const z = x => String(x).padStart(2, '0'), iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const HOY = new Date(); HOY.setHours(17, 40, 0, 0); const hoy = iso(HOY), utc = f => new Date(f + 'T00:00:00Z');
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function person(sub, rol, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce', timezoneId: 'America/Santiago', locale: 'es-CL', acceptDownloads: true, ...opt });
  await ctx.addInitScript(() => { try { if (localStorage.getItem('senda-ubic') === null) localStorage.setItem('senda-ubic', '0'); } catch (e) { /* about:blank */ } });
  await ctx.clock.setFixedTime(HOY);
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail(`${sub}: error de JS: ${e.message}`));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 40000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(s => window.__emuLogin({ sub: s, email: s + '@ejemplo.cl', email_verified: true, name: s }), sub);
  await p.click('#gbody [data-ask]', { timeout: 30000 });
  const id = await until(() => admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === sub)?.id), 20000);
  await rolDe(id, rol); await p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 }); await p.waitForFunction(() => document.getElementById('load').hidden && window.__map, null, { timeout: 40000 });
  return { ctx, p, id };
}
const rolDe = (id, rol) => admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol }));
const abre = async (p, t) => { await p.evaluate(t => { location.hash = '#territorio-' + t; }, t); await p.waitForSelector(`h2:has-text("Territorio ${t}")`); };
const a = (p, x) => p.click(`[data-a="${x}"]`), prog = async p => { await p.click('#menu'); await p.click('[data-d="prog"]'); await p.waitForSelector('#pg:not([hidden])'); };
const centro = (p, t) => p.evaluate(t => { const b = window.__TT[t].bb; return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2]; }, t);
const marca = (t, n, x = {}) => ({ k: 'b', t, n, st: 'done', d: hoy, note: '', ts: +HOY, ...x });

// el navegador de prueba escribe las fechas como mes, día y año, y la hora con AM o PM
const casos = {
  // --- marcas y puntos
  async notas() {
    const { p } = await person('notas', 'conductor'), c = await centro(p, 14);
    await pon('territorios/14', { m: { 'p-uno': { k: 'p', x: c[0], y: c[1], ty: 'volver', note: '', addr: '', fp: null, ts: 1 } } });
    await abre(p, 14); await p.click('[data-pin="p-uno"]'); await p.waitForSelector('#paddr');
    await p.evaluate(() => { for (const [i, v] of [['paddr', 'Inventada 123'], ['pnote', 'volver el sábado']]) { const e = document.getElementById(i); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    ok(await until(async () => (await lee('territorios/14')).m['p-uno'].note === 'volver el sábado'), 'la nota del punto no se guardó');
    ok((await lee('territorios/14')).m['p-uno'].addr === 'Inventada 123', 'se perdió la dirección al escribir la nota enseguida');
    await p.click('[data-closepin] >> nth=0'); await p.click('.blk[data-b="1"]');
    await p.evaluate(() => { const w = v => { document.querySelector('#mzcap [data-bnote]').click(); const e = document.getElementById('bnote'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; w('nota uno'); document.querySelector('#mzcap [data-bstep="1"]').click(); w('nota dos'); });
    ok(await until(async () => (await lee('territorios/14')).m['b-14-2']?.note === 'nota dos'), 'la nota de la manzana 2 no se guardó');
    ok((await lee('territorios/14')).m['b-14-1']?.note === 'nota uno', 'se perdió la nota de la manzana 1 al pasar rápido a la 2');
    return 'escribir rápido en dos campos o en dos manzanas guarda los dos textos';
  },
  async puntoMovido() {
    const { p } = await person('movido', 'conductor'), c = await centro(p, 9), v = { k: 'p', x: c[0], y: c[1], ty: 'volver', note: 'vieja', addr: '', fp: null, ts: 5 };
    await pon('territorios/8', { m: { 'p-dos': v, 'p-tres': v } }); // se anotaron cuando ese lugar todavía era del 8
    await abre(p, 9); await p.click('[data-pin="p-dos"]'); await p.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-delpin]').click(); }); // el segundo toque tiene que llegar antes de 3 s
    ok(await until(async () => !(await lee('territorios/8')).m['p-dos']), 'un punto anotado antes de cambiar los bordes no se puede borrar');
    await p.click('[data-pin="p-tres"]'); await p.click('[data-ty="perro"]');
    ok(await until(async () => (await lee('territorios/8')).m['p-tres'].ty === 'perro'), 'el cambio de ese punto se guardó como otro punto repetido');
    ok(!(await lee('territorios/9'))?.m['p-tres'], 'el punto quedó dos veces');
    return 'un punto se puede cambiar y borrar aunque después hayan cambiado los bordes';
  },
  async fechaTeclado() {
    const { p } = await person('fecha', 'conductor'); await pon('territorios/11', { m: { 'b-11-1': marca(11, 1) } });
    await abre(p, 11); await p.click('.blk[data-b="1"]'); await p.waitForSelector('#bd');
    const vs = []; await p.exposeFunction('__fecha', v => vs.push(v)); await p.evaluate(() => document.getElementById('mzcap').addEventListener('change', e => window.__fecha(e.target.value)));
    await p.focus('#bd'); await p.keyboard.type('12012026'); await p.keyboard.press('Enter');
    ok(await until(async () => (await lee('territorios/11')).m['b-11-1'].d === '2026-12-01'), `escribir la fecha con el teclado guardó «${(await lee('territorios/11')).m['b-11-1'].d}» (${vs})`);
    return 'la fecha de una manzana se puede escribir con el teclado';
  },
  // --- cuentas
  async invitacion() {
    const { p, id } = await person('invitado', 'publicador');
    await p.goto(URL0 + '&inv=abcdef123456'); await p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 });
    await admin(db => deleteDoc(doc(db, C + '/miembros/' + id))); await p.waitForSelector('#gate:not([hidden]) h1');
    ok(await until(async () => /Ya no tienes acceso/.test(await p.textContent('#gbody')), 4000), 'a quien se expulsa después de abrir un enlace de invitación le aparece «' + (await p.textContent('#gbody h1')) + '»');
    await p.waitForTimeout(500); ok(!(await lee('miembros/' + id)), 'la solicitud se envió sola después de expulsarlo');
    return 'expulsar a alguien que había abierto un enlace de invitación no crea otra solicitud sola';
  },
  async personas() {
    const [u, w] = await Promise.all([person('anciano', 'admin'), person('otro', 'publicador')]), p = u.p;
    await pon('miembros/solicita', { nombre: 'Solicita', email: 's@ejemplo.cl', foto: '', rol: 'pendiente', desde: 1 });
    await abre(p, 14); await p.click('#menu'); await p.keyboard.press('Escape');
    ok(await p.isHidden('#drawer'), 'Escape no cierra el menú'); ok(await p.locator('h2:has-text("Territorio 14")').count(), 'Escape con el menú abierto también cierra el territorio');
    await p.click('#menu'); await p.click('[data-d="people"]'); await p.selectOption('[data-req="solicita"]', 'conductor');
    await rolDe(w.id, 'conductor'); await p.waitForFunction(i => document.querySelector(`[data-uid="${i}"]`)?.value === 'conductor', w.id);
    ok(await p.inputValue('[data-req="solicita"]') === 'conductor', 'el nivel elegido para una solicitud vuelve a Publicador si cambia algo en la lista');
    await p.focus('[data-pclose]'); await p.keyboard.press('Tab');
    ok(!(await p.isVisible('#edbar')), 'Tab en Personas abre el editor de territorios por detrás');
    await rolDe(u.id, 'publicador'); ok(await until(() => p.isHidden('#people')), 'Personas sigue abierta para quien dejó de ser Anciano');
    await rolDe(u.id, 'admin'); await p.waitForSelector('[data-edmenu]'); await p.click('[data-edmenu]'); await p.waitForSelector('#edbar:not([hidden])');
    await rolDe(u.id, 'publicador'); ok(await until(() => p.isHidden('#edbar')), 'el editor sigue abierto para quien dejó de ser Anciano');
    return 'Personas: conserva el nivel elegido, Tab no abre el editor y todo se cierra al dejar de ser Anciano';
  },
  // --- mapa
  async mapa() {
    const { p } = await person('mapa', 'admin'), g = await p.evaluate(() => JSON.stringify(window.__TT[20].geom));
    const px = () => p.evaluate(() => { const i = window.__map.getImage('bn-20'); return i ? [...i.data.data.slice(0)].reduce((x, v, k) => (x * 31 + v * (k + 1)) % 1000003, 7) : 0; });
    await abre(p, 20); ok(await until(px), 'no hay dibujo para los números del 20'); const x0 = await px();
    await pon('formas/20', { g, c: '#112233', r: '#445566', s: '', por: 'x', ts: 1 }); await pon('formas/101', { g, c: '#112233', r: '#445566', s: '', por: 'x', ts: 1 });
    await p.waitForFunction(() => window.__TT[20].c === '#112233' && window.__TT[101]);
    ok(await until(async () => await px() !== x0, 4000), 'al cambiar el color de un territorio, los números de sus manzanas quedan con el color anterior');
    await p.fill('#q', '101'); ok(/Territorio 101/.test(await p.textContent('#res')), 'el buscador no encuentra un territorio de tres cifras');
    return 'el color nuevo llega a los números de las manzanas y se puede buscar un territorio de tres cifras';
  },
  async renumerar() {
    const { p } = await person('renumera', 'admin'), man = iso(new Date(+HOY + 864e5)), id = `${man}-0920-aaaa`, m = man.slice(0, 7);
    await pon('vueltas/30', { fin: '2026-11-20', ini: '', h: [{ i: '2026-11-01', f: '2026-11-20', c: ['X'] }], por: 'x', ts: 1 });
    const bl = await p.evaluate(() => window.__TT[30].bl); await pon('territorios/30', { m: Object.fromEntries(bl.map(n => [`b-30-${n}`, marca(30, n, { d: '2026-11-20' })])) });
    await pon('programa/' + m, { est: 'publicado', terr: [30, 31], s: { [id]: { f: man, h: '09:20', t: [30], l: '', ln: '', ld: '', lp: null, c: '', cn: 'X' } }, por: 'x', ts: 1 });
    await pon('datos/lugares', { m: { casa1: { n: 'Casa', d: '', p: null, ts: [29, 30] } }, por: 'x', ts: 1 });
    await abre(p, 30); await p.waitForSelector('#body:has-text("Terminado")'); await p.click('[data-edmenu]'); await p.click('#edbar [data-edmore]'); await p.click('#acts [data-edinfo]'); await p.fill('#ednum', '77'); await p.click('[data-edsave]'); await p.waitForSelector('h2:has-text("Territorio 77")');
    ok(await until(async () => (await lee('vueltas/77'))?.h.length === 1), 'al cambiar el número de un territorio se pierde su historial'); ok(await until(async () => !(await lee('vueltas/30')).h.length), 'el historial quedó también en el número viejo');
    ok(await until(async () => (await lee('programa/' + m)).s[id].t[0] === 77), 'las salidas por venir siguen con el número viejo'); ok(String((await lee('programa/' + m)).terr) === '31,77', 'los territorios del mes siguen con el número viejo');
    ok(await until(async () => String((await lee('datos/lugares')).m.casa1.ts) === '29,77'), 'el lugar de salida sigue con el número viejo');
    await p.waitForTimeout(500); const v = await lee('vueltas/77'); ok(v.h.length === 1 && v.fin === '2026-11-20' && !v.ini, 'cambiar el número anotó una vuelta que no existió: ' + JSON.stringify(v));
    return 'al cambiar el número de un territorio lo siguen su historial, sus salidas y su lugar';
  },
  async ubicacion() {
    const { p, ctx } = await person('ubica', 'publicador'); await ctx.grantPermissions(['geolocation'], { origin: 'http://localhost:8000' });
    const q = await p.evaluate(() => [14, 15].map(n => { const b = window.__TT[n].bb; return { longitude: (b[0][0] + b[1][0]) / 2, latitude: (b[0][1] + b[1][1]) / 2 }; }));
    /* como un GPS de verdad, que manda lecturas seguidas: un salto solo se cree cuando tres coinciden */
    const va = async (x, ms) => { for (let i = 0; i < 4; i++) { await ctx.setGeolocation({ ...x, latitude: x.latitude + i * 1e-6, accuracy: 5 }); await p.waitForTimeout(250); } await p.waitForTimeout(ms); };
    await va(q[0], 0); await p.click('#locate'); await p.waitForSelector('#toast:has-text("Estás en el territorio")'); await p.waitForTimeout(600);
    const w = { longitude: -70.72, latitude: -33.5 }; await va(w, 900); await va(q[1], 0);
    ok(await until(async () => /Entraste al territorio/.test(await p.textContent('#toast'))), 'no avisa que entraste a otro territorio si antes cruzaste una calle');
    return 'avisa al entrar a otro territorio aunque se cruce una calle entre los dos';
  },
  // --- programa
  async planYDia() {
    const [u, w] = await Promise.all([person('organiza', 'admin'), person('mira', 'publicador')]), id = `${hoy}-1820-aaaa`, r = { f: hoy, dia: utc(hoy), mes: hoy.slice(0, 7), h: '18:20', c: '', cn: 'Capitán Dos', l: 'casa1', ln: 'Casa Vieja', ld: '', lp: null, t: [14], por: 'x', uid: 'x', ts: 1 };
    await pon('realidad/' + id, r); await pon('programa/' + hoy.slice(0, 7), { est: 'publicado', terr: [14], s: { [id]: { f: hoy, h: '18:20', t: [14], l: 'casa1', ln: 'Casa Vieja', ld: '', lp: null, c: '', cn: 'Capitán Uno' } }, por: 'x', ts: 1 });
    const p = u.p; await prog(p); await p.waitForSelector('#pg:has-text("Capitán Dos")'); await a(p, 'sal:' + id); await a(p, 'diamas:' + id); await p.click('#acts button:has-text("Editar la salida")'); await a(p, 'etitle:lug'); await p.fill('#eq', 'Plaza Nueva'); await a(p, 'lugtx'); await a(p, 'guardasal');
    await until(async () => (await lee('programa/' + hoy.slice(0, 7))).s[id].ln === 'Plaza Nueva'); await prog(w.p); await a(w.p, 'sal:' + id);
    ok(await until(async () => /Lugar de salida\s+Plaza Nueva/.test(await w.p.innerText('#pgs'))), 'un anciano corrige el lugar el mismo día y todos siguen viendo el anterior'); ok((await w.p.innerText('#pgs')).includes('Capitán Dos'), 'al corregir el lugar se perdió quién dirige hoy');
    return 'lo que un anciano corrige el mismo día se ve aunque un capitán ya haya anotado algo';
  },
  async horario() {
    const { p } = await person('horario', 'admin'); await prog(p); await a(p, 'mas'); await p.click('#acts button:has-text("Datos del programa")'); await a(p, 'dtab:hor');
    await p.focus('[data-hora="6"]'); await p.keyboard.type('1025AM'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); /* el primer Tab llega al reloj del mismo campo */
    ok(await until(async () => (await lee('datos/horario'))?.m.d[6]?.length), 'la hora escrita con el teclado no se guardó'); const h = (await lee('datos/horario')).m.d[6]; ok(String(h) === '10:25', `escribir 10:25 con el teclado guardó ${h}`);
    await a(p, 'dtab:cap'); await a(p, 'edcap:'); await p.fill('#kn', 'Capitán Tres'); await p.focus('#kno'); await p.keyboard.type('01152027'); await p.keyboard.press('Tab'); await a(p, 'gcap');
    ok(await until(async () => Object.keys((await lee('datos/ausencias'))?.m || {}).length), 'el día en que no puede no se guardó'); const x = Object.values((await lee('datos/ausencias')).m)[0]; ok(String(x) === '2027-01-15', `el día en que no puede quedó como ${x}`);
    return 'horas y días se pueden escribir con el teclado';
  },
  async vacio() {
    const { p, id } = await person('vacio', 'conductor'), f = iso(new Date(+HOY - 864e5)); let baja = 0; p.on('download', () => baja++);
    await pon('datos/capitanes', { m: { c1: { n: 'Vacío', hab: [], uid: id } }, por: 'x', ts: 1 }); await pon('programa/' + f.slice(0, 7), { est: 'publicado', terr: [14], s: { [`${f}-0920-aaaa`]: { f, h: '09:20', t: [14], l: '', ln: '', ld: '', lp: null, c: 'c1', cn: 'Vacío' } }, por: 'x', ts: 1 });
    await until(() => p.isVisible('#salcap')); await prog(p); if (await p.locator('[data-a="quien:1"][aria-selected="false"]').count()) await a(p, 'quien:1');
    await a(p, 'mas'); await p.click('#acts button:has-text("A mi calendario")'); await p.waitForTimeout(700); ok(!baja, '«A mi calendario» descarga un archivo vacío cuando no quedan salidas');
    return '«A mi calendario» sin salidas por venir avisa en vez de descargar un archivo vacío';
  }
};
// de a uno y con la base limpia: varios mapas a la vez dejan sin procesador a los que esperan y fallan por tiempo
for (const n of Object.keys(casos).filter(n => !solo || solo.split(',').includes(n))) {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  await casos[n]().then(m => console.log('✔', m), e => fail(`${n}: ${e.message.split('\n').slice(0, 4).join(' ')}`));
  for (const c of browser.contexts()) await c.close();
}
await browser.close(); await env.cleanup(); process.exit();
