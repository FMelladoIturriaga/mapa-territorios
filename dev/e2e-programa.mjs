// Prueba del programa mensual (npm run test:programa). Requiere la app servida en http://localhost:8000,
// igual que test:e2e. Capturas en /tmp/prog-*.png. Todos los nombres y direcciones son inventados.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

process.env.TZ = 'America/Santiago'; // la misma zona que los navegadores de la prueba
const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const lee = p => admin(async db => (await getDoc(doc(db, C + '/' + p))).data());
const until = async (f, ms = 10000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 120)); } return false; };
const z = x => String(x).padStart(2, '0'), iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const HOY = new Date(); HOY.setHours(17, 40, 0, 0); // todos los navegadores creen que son las 17:40 de hoy
const hoy = iso(HOY), mes = hoy.slice(0, 7), sig = iso(new Date(HOY.getFullYear(), HOY.getMonth() + 1, 1)).slice(0, 7);
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], nMes = m => { const x = MES[+m.slice(5) - 1]; return x[0].toUpperCase() + x.slice(1); };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const person = async (sub, name, rol, opt = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'America/Santiago', locale: 'es-CL', ...opt });
  await ctx.addInitScript(() => localStorage.setItem('senda-ubic', '0')); await ctx.clock.setFixedTime(HOY);
  const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => fail(name + ', error de JS: ' + e.message));
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(u => window.__emuLogin(u), { sub, email: sub + '@ejemplo.cl', email_verified: true, name });
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  let id; await until(async () => id = await admin(async db => (await getDocs(collection(db, C + '/miembros'))).docs.find(d => d.data().nombre === name)?.id));
  await admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol })); await p.waitForSelector('#gate', { state: 'hidden' }); await p.waitForFunction(() => document.getElementById('load').hidden, null, { timeout: 30000 });
  return { ctx, p, id };
};
const a = (p, x) => p.click(`[data-a="${x}"]`), menu = async p => { await p.click('#menu'); await p.click('[data-d="prog"]'); await p.waitForSelector('#pg:not([hidden])'); };
const toque = async (p, t) => { await p.click(`#acts button:has-text("${t}")`); }, foto = (p, n) => p.screenshot({ path: `/tmp/prog-${n}.png` });
const con = async (p, sel, t, m) => { if (!await until(async () => (await p.innerText(sel).catch(() => '')).includes(t))) fail(`${m || 'falta'}: «${t}» en ${sel} → ${(await p.innerText(sel).catch(() => '(no está)')).slice(0, 300).replace(/\n/g, ' | ')}`); };
const cierraP = async p => { for (let i = 0; i < 6 && await p.isVisible(':is(#pg,#pgs):not([hidden])'); i++) await p.keyboard.press('Escape'); };
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const [ana, vera, pub] = await Promise.all([person('ana', 'Ana Prueba', 'admin'), person('vera', 'Carlos Vera', 'conductor'), person('pepe', 'Pepe Prueba', 'publicador')]);

  // --- datos que se anotan una vez
  let p = ana.p; await menu(p);
  await a(p, 'mas'); await toque(p, 'Datos del programa'); await con(p, '#pg', 'Anota desde dónde salen');
  const calle = await p.evaluate(async () => { const b = await (await fetch('base.json')).json(); const [[x0, y0], [x1, y1]] = window.__TT[5].bb, f = b.hn.features.find(f => { const [x, y] = f.geometry.coordinates; return f.properties.s && f.properties.h && x > x0 && x < x1 && y > y0 && y < y1; }); return { d: `${f.properties.s} ${f.properties.h}`, p: f.geometry.coordinates }; });
  await a(p, 'edlug:'); await p.fill('#ln', 'Casa Molina'); await p.fill('#ld', calle.d); await p.click('#lsug [data-a="sug:0"]'); await con(p, '#pg', 'Ubicado en el mapa'); await foto(p, 'lugar');
  if (!await p.locator('#pg .mini .on').count()) fail('no marcó los territorios cercanos'); await a(p, 'glug'); await con(p, '#pg', 'Casa Molina');
  await a(p, 'edlug:'); await p.fill('#ln', 'Salón del Reino'); await p.fill('#ld', 'Calle Inventada 100'); await a(p, 'ubicar'); await p.waitForSelector('#elige'); await foto(p, 'ubicar'); await p.waitForTimeout(500); await p.mouse.click(195, 420); await p.waitForSelector('#pg:not([hidden])'); await con(p, '#pg', 'Ubicado en el mapa'); await a(p, 'glug');
  await a(p, 'edlug:'); await p.fill('#ln', 'Repetida'); await p.fill('#ld', calle.d); await a(p, 'glug'); await p.waitForSelector('#acts:not([hidden])'); await con(p, '#acts', 'Ya existe «Casa Molina»'); await toque(p, 'Usar Casa Molina');
  if (Object.keys((await lee('datos/lugares')).m).length !== 2) fail('una dirección repetida creó otro lugar'); await foto(p, 'lugares');
  await a(p, 'dtab:cap');
  for (const [n, hab] of [['R. Soto', ['1-0920', '2-0920', '3-0920']], ['C. Vera', ['4-0920', '5-0920', '1-1820', '2-1820']], ['E. Mora', ['4-1820']]]) { await a(p, 'edcap:'); await p.fill('#kn', n); for (const k of hab) await a(p, 'hab:' + k); if (n === 'C. Vera') await p.selectOption('#ku', { label: 'Carlos Vera' }); if (n === 'R. Soto') await foto(p, 'capitan'); await a(p, 'gcap'); await con(p, '#pg', n); }
  await foto(p, 'capitanes'); await a(p, 'dtab:hor'); await con(p, '#pg', 'Lunes'); await foto(p, 'horario');
  await p.locator('[data-hora="6"]').evaluate(e => { e.value = '10:00'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await con(p, '#pg', '10:00'); if (!await until(async () => (await lee('datos/horario'))?.m.d[6]?.[0] === '10:00')) fail('la hora del sábado no se guardó');
  step('lugares, capitanes y horario se anotan una vez; la dirección repetida ofrece usar el que ya existe');

  // --- armar el mes que viene
  await a(p, 'atras'); for (let i = 0; i < 6 && !(await p.innerText('#pg')).includes(nMes(sig) + ' '); i++) await a(p, 'sem:1'); await a(p, 'armar'); await con(p, '#pg', 'Senda sugiere primero'); await foto(p, 'territorios');
  let g; if (!await until(async () => g = await lee('programa/' + sig))) fail('no se creó el borrador'); if (g.est !== 'borrador' || !g.terr.length) fail('el borrador quedó mal');
  const fuera = g.terr[0]; await a(p, 'terr:' + fuera); await a(p, 'siguiente'); await con(p, '#pg', 'Publicar'); await until(async () => Object.keys((g = await lee('programa/' + sig)).s).length); await foto(p, 'salidas');
  const S = () => Object.entries(g.s).map(([id, s]) => ({ id, ...s })).sort((x, y) => (x.f + x.h).localeCompare(y.f + y.h)), dow = f => new Date(f + 'T12:00').getDay();
  if (S().some(s => s.t.includes(fuera))) fail('repartió un territorio que se quitó'); if (S().some(s => dow(s.f) === 3 && s.h === '18:20')) fail('hay salida el miércoles en la tarde'); if (!S().some(s => dow(s.f) === 6 && s.h === '10:00')) fail('falta la salida del sábado');
  for (const s of S()) { const q = { '1-09:20': 'R. Soto', '4-09:20': 'C. Vera', '4-18:20': 'E. Mora' }[`${dow(s.f)}-${s.h}`]; if (q && s.cn !== q) fail(`el ${s.f} ${s.h} quedó ${s.cn || 'nadie'} y no ${q}`); }
  const vistos = []; for (const s of S()) if (vistos[vistos.length - 1] !== s.t[0]) vistos.push(s.t[0]); if (new Set(vistos).size !== vistos.length) fail('un territorio quedó partido en días separados: ' + vistos); if (S().some(s => !s.ln)) fail('hay salidas sin lugar');
  for (const q of [vera, pub]) { await menu(q.p); for (let i = 0; i < 6 && !(await q.p.innerText('#pg')).includes(nMes(sig)); i++) await a(q.p, 'sem:1'); await con(q.p, '#pg', 'no tiene programa', 'se ve un borrador'); }
  step(`el mes se arma solo: ${g.terr.length} territorios en ${S().length} salidas, con el capitán habitual; nadie más ve el borrador`);

  // --- cambiar una a mano y repartir de nuevo
  const s1 = S().find(s => dow(s.f) === 5 && s.h === '18:20'); await p.evaluate(() => 0); while (!await p.locator(`[data-a="sal:${s1.id}"]`).count()) await a(p, 'sem:1'); await a(p, 'sal:' + s1.id); await foto(p, 'editar');
  await a(p, 'ncap'); await p.fill('#kn', 'H. Díaz'); await a(p, 'gcap'); await con(p, '#pgs', 'H. Díaz'); await a(p, 'etitle:lug'); await foto(p, 'elige-lugar'); await p.fill('#eq', 'Plaza'); await a(p, 'lugtx'); await a(p, 'guardasal');
  if (!await until(async () => { const s = (g = await lee('programa/' + sig)).s[s1.id]; return s.cn === 'H. Díaz' && s.ln === 'Plaza' && s.man; })) fail('el cambio a mano no quedó: ' + JSON.stringify(g.s[s1.id]));
  await a(p, 'tab:terr'); await a(p, 'terr:' + fuera); await a(p, 'tab:sal'); await a(p, 'repartir'); if (!await until(async () => { g = await lee('programa/' + sig); return S().some(s => s.t.includes(fuera)); })) fail('al repartir de nuevo no entró el territorio');
  if (g.s[s1.id].cn !== 'H. Díaz' || g.s[s1.id].ln !== 'Plaza') fail('repartir borró un cambio hecho a mano'); step('lo que se cambia a mano queda aunque se reparta de nuevo; un capitán se agrega sin salir de la ficha');

  await a(p, 'publicar'); await p.waitForSelector('#acts:not([hidden])'); await con(p, '#acts', 'sin capitán'); await toque(p, 'Publicar igual'); await con(pub.p, '#pg', '09:20', 'el publicador no ve el programa publicado'); await foto(pub.p, 'publicador');
  if (await pub.p.locator('[data-a^="nueva:"]').count()) fail('un publicador puede agregar salidas'); await pub.p.click('#pg .sf >> nth=0'); await con(pub.p, '#pgs', 'Cómo llegar'); if (await pub.p.isVisible('#pgs .pri')) fail('un publicador puede editar'); await cierraP(pub.p); await cierraP(vera.p);
  step('publicado lo ven todos; un publicador solo mira');

  // --- capitán: mis salidas y «no puedo ir»
  await menu(vera.p); await con(vera.p, '#pg', 'Tu próxima salida'); await foto(vera.p, 'mis-salidas'); await a(vera.p, `nopuedo:${(g = await lee('programa/' + sig), S().find(s => s.cn === 'C. Vera')).id}`);
  await cierraP(p); if (!await until(() => p.isVisible('.mdot'))) fail('quien organiza no ve que alguien avisó'); await menu(p); await a(p, 'sem:1').catch(() => {}); while (!(await p.innerText('#pg')).includes('No puede')) await a(p, 'sem:1'); await a(p, 'faltan'); await p.waitForSelector('#pgs:not([hidden])'); await foto(p, 'aviso'); await cierraP(p); await cierraP(vera.p);
  step('el capitán ve lo suyo, avisa que no puede y quienes organizan lo ven');

  // --- hoy: la casa se enciende, cambia el capitán y se confirma
  const lug = (await lee('datos/lugares')).m, [lid, lu] = Object.entries(lug).find(([, l]) => l.n === 'Casa Molina'), T = lu.ts[0] || 5, cs = Object.entries((await lee('datos/capitanes')).m), soto = cs.find(([, c]) => c.n === 'R. Soto')[0], h2 = iso(new Date(+HOY - 864e5));
  const sal = (f, h, x) => [`${f}-${h.replace(':', '')}-aaaa`, { f, h, t: [T], l: lid, ln: lu.n, ld: lu.d, lp: lu.p, c: soto, cn: 'R. Soto', ...x }];
  await admin(db => setDoc(doc(db, C + '/programa/' + mes), { est: 'publicado', terr: [T], s: Object.fromEntries([sal(hoy, '18:20'), sal(hoy, '09:20')]), por: 'x', ts: 1 }));
  for (const q of [pub, vera]) { await q.p.waitForSelector('.hs'); await con(q.p, '#salcap', '18:20 en Casa Molina'); await con(q.p, '#salcap', 'en 40 minutos'); } if ((await pub.p.locator('.hs').count()) !== 1) fail('la casa aparece más de una vez');
  const sid = sal(hoy, '18:20')[0]; await foto(pub.p, 'casa'); await a(pub.p, 'capver:' + sid); await con(pub.p, '#pgs', 'R. Soto'); if (await pub.p.locator('#pgs [data-a^="dirijo"]').count()) fail('un publicador puede tomar la salida'); await cierraP(pub.p);
  await a(vera.p, 'capver:' + sid); await foto(vera.p, 'dia'); await a(vera.p, 'dirijo:' + sid); await con(vera.p, '#pgs', 'Dirige, estaba R. Soto'); await a(vera.p, 'otrolugar:' + sid); await vera.p.click('#pgs [data-a^="lug:"]:has-text("Salón")'); await con(vera.p, '#pgs', 'Salón del Reino'); await cierraP(vera.p);
  await con(pub.p, '#salcap', 'Salón del Reino', 'el cambio de lugar no llegó al publicador'); await con(pub.p, '#salcap', 'C. Vera'); step('una hora antes la casa se enciende en el mapa; el capitán toma la salida, cambia el lugar y todos lo ven');

  const nb = await vera.p.evaluate(t => window.__TT[t].bl.slice(0, 2), T); await vera.p.evaluate(t => { location.hash = '#territorio-' + t; }, T); await vera.p.waitForSelector('.blk'); if (!(await vera.p.innerText('#body')).includes('En el programa')) fail('la ficha del territorio no muestra el programa');
  const marcaB = async (q, n, st) => { if (await q.isVisible('#mzcap')) await q.click('#mzcap [data-bclose]'); await q.evaluate(n => document.querySelector(`.blk[data-b="${n}"]`).click(), n); await q.click(`#mzcap [data-st="${st}"]`); };
  const tarde = new Date(HOY); tarde.setHours(20, 10); await vera.ctx.clock.setFixedTime(tarde); for (const n of nb) await marcaB(vera.p, n, 'done'); await vera.p.click('#mzcap [data-bclose]');
  await menu(vera.p); await con(vera.p, '#pg', '¿Cómo salió?'); await a(vera.p, 'cierre:' + sid); await con(vera.p, '#pg', '2 manzanas marcadas hoy'); await con(vera.p, '#pg', 'Estaba R. Soto'); await vera.p.fill('#cn', 'Faltó gente'); await foto(vera.p, 'cierre'); await a(vera.p, 'confirma');
  let r; if (!await until(async () => (r = await lee('realidad/' + sid))?.ok === 1)) fail('no se confirmó'); if (r.cn !== 'C. Vera' || r.ln !== 'Salón del Reino' || r.mz !== 2 || !await until(async () => (await lee('notas/' + sid))?.n === 'Faltó gente')) fail('lo confirmado quedó mal: ' + JSON.stringify(r)); await cierraP(vera.p);
  await ana.ctx.clock.setFixedTime(tarde); await menu(p); await a(p, 'mas'); await toque(p, 'Registro'); await con(p, '#pg', 'Dirigió C. Vera, estaba R. Soto'); await con(p, '#pg', 'Faltó gente'); await con(p, '#pg', 'Nadie la ha confirmado'); await foto(p, 'registro');
  await a(p, 'completa'); await a(p, 'cnohizo'); await toque(p, 'Lluvia'); await con(p, '#pg', 'No se hizo'); const des = p.waitForEvent('download'); await a(p, 'exporta'); const csv = readFileSync(await (await des).path(), 'utf8'); for (const w of ['C. Vera', 'Hecha, con cambios', 'No se hizo', 'Lluvia', 'Faltó gente']) if (!csv.includes(w)) fail('falta en el archivo: ' + w);
  if ((await pub.p.evaluate(async () => { await new Promise(r => setTimeout(r, 300)); return document.body.innerText; })).includes('Faltó gente')) fail('un publicador ve la nota'); await cierraP(p); step('se confirma cómo salió con las manzanas marcadas; el registro guarda lo planeado, lo que cambió y se exporta');

  // --- vueltas
  const bl = await vera.p.evaluate(t => window.__TT[t].bl, T); for (const n of bl.slice(2)) await marcaB(vera.p, n, 'done'); let v; if (!await until(async () => (v = await lee('vueltas/' + T))?.fin === hoy)) fail('no se anotó la vuelta terminada: ' + JSON.stringify(v)); if (v.h.length !== 1 || !v.h[0].c.includes('C. Vera')) fail('la vuelta quedó mal: ' + JSON.stringify(v.h));
  await marcaB(vera.p, bl[0], 'todo'); if (!await until(async () => (await lee('vueltas/' + T)).fin === '')) fail('al desmarcar una manzana sigue como terminado'); await marcaB(vera.p, bl[0], 'done'); if (!await until(async () => (await lee('vueltas/' + T)).fin === hoy)) fail('no volvió a quedar terminado'); await vera.p.click('#mzcap [data-bclose]'); await vera.p.click('.cue').catch(() => {}); await con(vera.p, '#body', 'Terminado'); await foto(vera.p, 'historial');
  const f2 = new Date(+HOY + 20 * 864e5), m2 = iso(f2).slice(0, 7); await admin(async db => { const d = (await getDoc(doc(db, C + '/programa/' + m2))).data() || { est: 'publicado', terr: [T], s: {}, por: 'x', ts: 1 }; const s = { ...d.s }; for (const k in s) if (s[k].t.includes(T)) delete s[k]; const [i, o] = sal(iso(f2), '09:20'); s[i] = o; await setDoc(doc(db, C + '/programa/' + m2), { ...d, est: 'publicado', s }); });
  await vera.ctx.clock.setFixedTime(f2); await vera.p.reload(); await vera.p.waitForSelector('#gate', { state: 'hidden' }); if (!await until(async () => (await lee('vueltas/' + T)).ini === iso(f2), 15000)) fail('no empezó la vuelta nueva'); await con(vera.p, '#body', `0 de ${bl.length} completas`); if (Object.keys((await lee('territorios/' + T)).m).length !== bl.length) fail('se borraron marcas al empezar otra vuelta');
  step('al completar el territorio queda en el historial, y en su próxima salida las manzanas vuelven a pendiente sin borrar nada');

  // --- permiso aparte
  await p.click('#menu'); await p.click('[data-d="people"]'); await p.check(`[data-org="${pub.id}"]`); await foto(p, 'permiso'); if (!await until(async () => (await lee('miembros/' + pub.id)).org === true)) fail('no se guardó el permiso'); await pub.p.waitForTimeout(500); await menu(pub.p); await a(pub.p, 'mas'); await con(pub.p, '#acts', 'Datos del programa'); await toque(pub.p, 'Datos del programa'); await con(pub.p, '#pg', 'Casa Molina');
  await p.uncheck(`[data-org="${pub.id}"]`); await pub.p.waitForSelector('#pg', { state: 'hidden' }); await menu(pub.p); if ((await pub.p.innerText('#pg')).includes('Datos del programa')) fail('sigue organizando sin el permiso'); step('«Organiza el programa» se da y se quita sin hacer anciano a la persona');
} catch (e) { fail(e.stack.slice(0, 600)); for (const [i, c] of browser.contexts().entries()) for (const q of c.pages()) await q.screenshot({ path: `/tmp/prog-error-${i}.png` }).catch(() => {}); } finally { await browser.close(); await env.cleanup(); }
