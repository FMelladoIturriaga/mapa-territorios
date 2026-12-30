// Pruebas de las reglas de seguridad (npm run test:rules)
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, collection, setDoc, getDoc, getDocs, query, where, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const C = 'congregaciones/ochagavia';
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, C + '/miembros/admin1'), { nombre: 'Admin', email: 'a@x', foto: '', rol: 'admin', desde: 1 });
    await setDoc(doc(db, C + '/miembros/cond1'), { nombre: 'Cond', email: 'c@x', foto: '', rol: 'conductor', desde: 1 });
    await setDoc(doc(db, C + '/miembros/pub1'), { nombre: 'Pub', email: 'p@x', foto: '', rol: 'publicador', desde: 1 });
    await setDoc(doc(db, C + '/miembros/dev1'), { nombre: 'Dev', email: 'd@x', foto: '', rol: 'dev', desde: 1 });
    await setDoc(doc(db, C + '/miembros/pend1'), { nombre: 'Pend', email: 'e@x', foto: '', rol: 'pendiente', desde: 1 });
    await setDoc(doc(db, C + '/territorios/14'), { m: { 'b-14-1': { k: 'b', t: 14, n: 1, st: 'done' } } });
    await setDoc(doc(db, 'config/app'), { minBuild: 1 });
  });
});
after(() => env.cleanup());
const as = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const terr = uid => doc(as(uid), C + '/territorios/14');
const mark = { m: { 'b-14-2': { k: 'b', t: 14, n: 2, st: 'half' } } };

test('sin sesión no ve territorios, pero sí la versión mínima', async () => {
  await assertFails(getDoc(terr(null)));
  await assertSucceeds(getDoc(doc(as(null), 'config/app')));
});
test('pendiente no ve territorios', async () => { await assertFails(getDoc(terr('pend1'))); });
test('desconocido no ve territorios', async () => { await assertFails(getDoc(terr('otro'))); });
test('publicador ve pero no marca', async () => {
  await assertSucceeds(getDoc(terr('pub1')));
  await assertFails(setDoc(terr('pub1'), mark, { merge: true }));
});
test('conductor y admin marcan', async () => {
  await assertSucceeds(setDoc(terr('cond1'), mark, { merge: true }));
  await assertSucceeds(setDoc(terr('admin1'), mark, { merge: true }));
});
test('nadie agrega campos raros ni borra territorios', async () => {
  await assertFails(setDoc(terr('cond1'), { otro: 1 }, { merge: true }));
  await assertFails(deleteDoc(terr('admin1')));
});
test('persona nueva solo puede crearse como pendiente', async () => {
  await assertFails(setDoc(doc(as('nuevo'), C + '/miembros/nuevo'), { nombre: 'N', email: 'n@x', foto: '', rol: 'admin', desde: 1 }));
  await assertFails(setDoc(doc(as('nuevo'), C + '/miembros/otro'), { nombre: 'N', email: 'n@x', foto: '', rol: 'pendiente', desde: 1 }));
  await assertSucceeds(setDoc(doc(as('nuevo'), C + '/miembros/nuevo'), { nombre: 'N', email: 'n@x', foto: '', rol: 'pendiente', desde: 1 }));
});
test('nadie se sube el rol a sí mismo', async () => {
  await assertFails(updateDoc(doc(as('pub1'), C + '/miembros/pub1'), { rol: 'admin' }));
  await assertFails(updateDoc(doc(as('admin1'), C + '/miembros/admin1'), { rol: 'publicador' }));
});
test('solo admin aprueba y quita personas', async () => {
  await assertFails(updateDoc(doc(as('cond1'), C + '/miembros/pend1'), { rol: 'conductor' }));
  await assertFails(updateDoc(doc(as('admin1'), C + '/miembros/pend1'), { rol: 'jefe' }));
  await assertSucceeds(updateDoc(doc(as('admin1'), C + '/miembros/pend1'), { rol: 'publicador' }));
  await assertFails(deleteDoc(doc(as('cond1'), C + '/miembros/pub1')));
  await assertSucceeds(deleteDoc(doc(as('admin1'), C + '/miembros/pub1')));
});
test('solicitud con invitación: solo se agrega el código', async () => {
  await assertSucceeds(setDoc(doc(as('inv1'), C + '/miembros/inv1'), { nombre: 'I', email: 'i@x', foto: '', rol: 'pendiente', desde: 1, inv: 'abc123' }));
  await assertFails(setDoc(doc(as('inv2'), C + '/miembros/inv2'), { nombre: 'I', email: 'i@x', foto: '', rol: 'pendiente', desde: 1, inv: 'x'.repeat(50) }));
  await assertFails(setDoc(doc(as('inv3'), C + '/miembros/inv3'), { nombre: 'I', email: 'i@x', foto: '', rol: 'conductor', desde: 1, inv: 'abc123' }));
});
test('solo los ancianos crean, ven y anulan invitaciones', async () => {
  const inv = { rol: 'conductor', nombre: 'Ana', por: 'Admin', creada: 1 };
  await assertFails(setDoc(doc(as('cond1'), C + '/invitaciones/c1'), inv));
  await assertFails(setDoc(doc(as('pend1'), C + '/invitaciones/c1'), inv));
  await assertFails(setDoc(doc(as('admin1'), C + '/invitaciones/c1'), { ...inv, rol: 'jefe' }));
  await assertFails(setDoc(doc(as('admin1'), C + '/invitaciones/c1'), { ...inv, extra: 1 }));
  await assertSucceeds(setDoc(doc(as('admin1'), C + '/invitaciones/c1'), inv));
  await assertFails(getDoc(doc(as('cond1'), C + '/invitaciones/c1')));
  await assertFails(getDoc(doc(as('nuevo2'), C + '/invitaciones/c1')));
  await assertSucceeds(getDoc(doc(as('admin1'), C + '/invitaciones/c1')));
  await assertFails(updateDoc(doc(as('admin1'), C + '/invitaciones/c1'), { rol: 'admin' }));
  await assertFails(deleteDoc(doc(as('cond1'), C + '/invitaciones/c1')));
  await assertSucceeds(deleteDoc(doc(as('admin1'), C + '/invitaciones/c1')));
});
test('dev tiene los permisos de anciano y nadie lo cambia ni lo expulsa', async () => {
  await assertSucceeds(setDoc(terr('dev1'), mark, { merge: true }));
  await assertSucceeds(getDoc(doc(as('dev1'), C + '/miembros/cond1')));
  await assertSucceeds(setDoc(doc(as('dev1'), C + '/invitaciones/d1'), { rol: 'publicador', nombre: '', por: 'Dev', creada: 1 }));
  await assertFails(updateDoc(doc(as('admin1'), C + '/miembros/dev1'), { rol: 'publicador' }));
  await assertFails(deleteDoc(doc(as('admin1'), C + '/miembros/dev1')));
  await assertFails(updateDoc(doc(as('admin1'), C + '/miembros/cond1'), { rol: 'dev' }));
  await assertFails(setDoc(doc(as('admin1'), C + '/invitaciones/d2'), { rol: 'dev', nombre: '', por: 'A', creada: 1 }));
  await assertFails(updateDoc(doc(as('dev1'), C + '/miembros/dev1'), { rol: 'admin' }));
});
test('cada uno ve su ficha; solo admin ve las demás', async () => {
  await assertSucceeds(getDoc(doc(as('pend1'), C + '/miembros/pend1')));
  await assertFails(getDoc(doc(as('cond1'), C + '/miembros/admin1')));
  await assertSucceeds(getDoc(doc(as('admin1'), C + '/miembros/cond1')));
});
const forma = { g: JSON.stringify({ type: 'Polygon', coordinates: [[[-70.66, -33.48], [-70.65, -33.48], [-70.65, -33.49], [-70.66, -33.48]]] }), c: '#faa497', r: '#914238', s: 'Calle Uno, Calle Dos', por: 'Admin', ts: 1 };
test('solo ancianos dibujan o cambian bordes; todos los aprobados los ven', async () => {
  await assertFails(setDoc(doc(as('cond1'), C + '/formas/46'), forma));
  await assertFails(setDoc(doc(as(null), C + '/formas/46'), forma));
  await assertSucceeds(setDoc(doc(as('admin1'), C + '/formas/46'), forma));
  await assertSucceeds(setDoc(doc(as('dev1'), C + '/formas/14'), forma));
  await assertSucceeds(getDoc(doc(as('cond1'), C + '/formas/46')));
  await assertFails(getDoc(doc(as('otro'), C + '/formas/46')));
  await assertFails(deleteDoc(doc(as('cond1'), C + '/formas/14')));
  await assertSucceeds(deleteDoc(doc(as('admin1'), C + '/formas/14')));
});
test('bordes: sin campos raros, colores válidos y número de territorio', async () => {
  await assertFails(setDoc(doc(as('admin1'), C + '/formas/47'), { ...forma, x: 1 }));
  await assertFails(setDoc(doc(as('admin1'), C + '/formas/47'), { ...forma, c: 'red' }));
  await assertFails(setDoc(doc(as('admin1'), C + '/formas/abc'), forma));
  await assertFails(setDoc(doc(as('admin1'), C + '/formas/0'), forma));
  await assertFails(setDoc(doc(as('admin1'), C + '/formas/47'), { ...forma, g: 'x'.repeat(60001) }));
});
const mzs = { b: { 1: { g: forma.g, p: [-70.655, -33.483] }, 2: { g: '', p: [-70.654, -33.484] } }, por: 'Admin', ts: 1 };
test('solo ancianos cambian manzanas; todos los aprobados las ven', async () => {
  await assertFails(setDoc(doc(as('cond1'), C + '/manzanas/14'), mzs));
  await assertFails(setDoc(doc(as(null), C + '/manzanas/14'), mzs));
  await assertSucceeds(setDoc(doc(as('admin1'), C + '/manzanas/14'), mzs));
  await assertSucceeds(setDoc(doc(as('dev1'), C + '/manzanas/9'), mzs));
  await assertSucceeds(getDoc(doc(as('cond1'), C + '/manzanas/14')));
  await assertFails(getDoc(doc(as('otro'), C + '/manzanas/14')));
  await assertFails(deleteDoc(doc(as('cond1'), C + '/manzanas/9')));
  await assertSucceeds(deleteDoc(doc(as('admin1'), C + '/manzanas/9')));
});
test('manzanas: sin campos raros, número de territorio válido y "b" como mapa', async () => {
  await assertFails(setDoc(doc(as('admin1'), C + '/manzanas/14'), { ...mzs, x: 1 }));
  await assertFails(setDoc(doc(as('admin1'), C + '/manzanas/0'), mzs));
  await assertFails(setDoc(doc(as('admin1'), C + '/manzanas/abc'), mzs));
  await assertFails(setDoc(doc(as('admin1'), C + '/manzanas/14'), { ...mzs, b: '[]' }));
});

test('copia de seguridad: todos los aprobados la leen, solo ancianos la reemplazan y nadie la borra', async () => {
  const cp = { terr: '{"type":"FeatureCollection","features":[]}', mz: '{}', nt: 45, nm: 383, por: 'Admin', ts: 1 };
  await assertFails(setDoc(doc(as('cond1'), C + '/copia/actual'), cp));
  await assertFails(setDoc(doc(as('pub1'), C + '/copia/actual'), cp));
  await assertFails(setDoc(doc(as(null), C + '/copia/actual'), cp));
  await assertSucceeds(setDoc(doc(as('admin1'), C + '/copia/actual'), cp));
  await assertSucceeds(setDoc(doc(as('dev1'), C + '/copia/actual'), { ...cp, por: 'Dev', ts: 2 }));
  await assertSucceeds(getDoc(doc(as('cond1'), C + '/copia/actual')));
  await assertFails(getDoc(doc(as('otro'), C + '/copia/actual')));
  await assertFails(setDoc(doc(as('admin1'), C + '/copia/otra'), cp));
  await assertFails(setDoc(doc(as('admin1'), C + '/copia/actual'), { ...cp, x: 1 }));
  await assertFails(setDoc(doc(as('admin1'), C + '/copia/actual'), { ...cp, nt: 0 }));
  await assertFails(deleteDoc(doc(as('admin1'), C + '/copia/actual')));
});

test('registro de entradas: cada uno anota solo la suya y solo el Dev lo lee', async () => {
  // Las pruebas anteriores cambian niveles y expulsan: aquí se parte de nuevo con todas las fichas.
  await env.withSecurityRulesDisabled(async ctx => { for (const [u, nombre, rol] of [['pub1', 'Pub', 'publicador'], ['cond1', 'Cond', 'conductor'], ['admin1', 'Admin', 'admin'], ['dev1', 'Dev', 'dev'], ['pend1', 'Pend', 'pendiente']]) await setDoc(doc(ctx.firestore(), C + '/miembros/' + u), { nombre, email: 'x@x', foto: '', rol, desde: 1 }); });
  const e = (uid, id, x = {}) => setDoc(doc(as(uid), C + '/entradas/' + id), { uid, nombre: { pub1: 'Pub', cond1: 'Cond', admin1: 'Admin', dev1: 'Dev', pend1: 'Pend' }[uid] || 'X', ts: serverTimestamp(), ...x });
  await assertSucceeds(e('pub1', 'e1')); await assertSucceeds(e('cond1', 'e2')); await assertSucceeds(e('admin1', 'e3')); await assertSucceeds(e('dev1', 'e4'));
  await assertSucceeds(e('pub1', 'e5', { h: 1700000000000 }));
  await assertFails(e('pend1', 'x1')); await assertFails(e('otro', 'x2'));
  await assertFails(e('pub1', 'x3', { uid: 'cond1', nombre: 'Cond' }));
  await assertFails(e('pub1', 'x4', { nombre: 'Otra persona' }));
  await assertFails(e('pub1', 'x5', { ts: Timestamp.fromMillis(Date.now() - 864e5) }));
  await assertFails(e('pub1', 'x6', { h: 'ayer' })); await assertFails(e('pub1', 'x7', { extra: 1 }));
  for (const u of ['pub1', 'cond1', 'admin1', 'pend1', 'otro', null]) { await assertFails(getDocs(collection(as(u), C + '/entradas'))); await assertFails(getDoc(doc(as(u), C + '/entradas/e1'))); }
  await assertSucceeds(getDocs(collection(as('dev1'), C + '/entradas')));
});
test('registro de entradas: nadie lo cambia y solo se borran las de más de 30 días', async () => {
  await env.withSecurityRulesDisabled(async ctx => { for (const [id, d] of [['v31', 31], ['v29', 29]]) await setDoc(doc(ctx.firestore(), C + '/entradas/' + id), { uid: 'pub1', nombre: 'Pub', ts: Timestamp.fromMillis(Date.now() - d * 864e5) }); });
  await assertFails(updateDoc(doc(as('dev1'), C + '/entradas/v29'), { nombre: 'Otro' }));
  await assertFails(updateDoc(doc(as('pub1'), C + '/entradas/v29'), { ts: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as('admin1'), C + '/entradas/v31')));
  await assertFails(deleteDoc(doc(as('pub1'), C + '/entradas/v31')));
  await assertFails(deleteDoc(doc(as('dev1'), C + '/entradas/v29')));
  await assertSucceeds(deleteDoc(doc(as('dev1'), C + '/entradas/v31')));
});

// ---------- programa mensual ----------
const base = async () => env.withSecurityRulesDisabled(async ctx => {
  for (const [u, rol, org] of [['pub1', 'publicador'], ['cond1', 'conductor'], ['cond2', 'conductor'], ['admin1', 'admin'], ['dev1', 'dev'], ['pend1', 'pendiente'], ['org1', 'publicador', true], ['org0', 'pendiente', true]])
    await setDoc(doc(ctx.firestore(), C + '/miembros/' + u), { nombre: u, email: 'x@x', foto: '', rol, desde: 1, ...(org ? { org } : {}) });
});
const f0 = n => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
const sal = (n, x = {}) => { const f = f0(n); return [`${f}-0920-ab1`, { f, dia: Timestamp.fromDate(new Date(f + 'T00:00:00Z')), mes: f.slice(0, 7), ...x }]; };

test('«Organiza el programa»: solo un anciano lo da, y nadie se lo da a sí mismo', async () => {
  await base();
  await assertSucceeds(updateDoc(doc(as('admin1'), C + '/miembros/pub1'), { org: true }));
  await assertSucceeds(updateDoc(doc(as('admin1'), C + '/miembros/pub1'), { org: false }));
  await assertFails(updateDoc(doc(as('admin1'), C + '/miembros/pub1'), { org: 'si' }));
  for (const u of ['pub1', 'cond1', 'org1']) await assertFails(updateDoc(doc(as(u), C + '/miembros/' + u), { org: true }));
  await assertFails(updateDoc(doc(as('org1'), C + '/miembros/cond1'), { org: true }));
  await assertFails(updateDoc(doc(as('org1'), C + '/miembros/pub1'), { rol: 'conductor' }));
  await assertFails(setDoc(doc(as('nuevo9'), C + '/miembros/nuevo9'), { nombre: 'N', email: 'n@x', foto: '', rol: 'pendiente', desde: 1, org: true }));
});
test('datos del programa: los escribe quien organiza; las direcciones no las ve un publicador', async () => {
  await base(); const d = { m: { a: { n: 'Casa Uno', d: 'Calle Uno 1' } }, por: 'x', ts: 1 };
  for (const u of ['org1', 'admin1', 'dev1']) for (const k of ['lugares', 'capitanes', 'horario', 'ausencias']) await assertSucceeds(setDoc(doc(as(u), C + '/datos/' + k), d));
  for (const u of ['pub1', 'cond1', 'pend1', 'org0', 'otro', null]) await assertFails(setDoc(doc(as(u), C + '/datos/lugares'), d));
  await assertFails(setDoc(doc(as('admin1'), C + '/datos/otra'), d));
  await assertFails(setDoc(doc(as('admin1'), C + '/datos/lugares'), { ...d, x: 1 }));
  await assertFails(deleteDoc(doc(as('admin1'), C + '/datos/lugares')));
  const lee = (u, k) => getDoc(doc(as(u), C + '/datos/' + k));
  for (const k of ['lugares', 'capitanes', 'horario']) await assertSucceeds(lee('cond1', k));
  for (const k of ['capitanes', 'horario']) await assertSucceeds(lee('pub1', k));
  await assertFails(lee('pub1', 'lugares')); await assertFails(lee('cond1', 'ausencias')); await assertFails(lee('pub1', 'ausencias')); await assertFails(lee('pend1', 'capitanes'));
  for (const k of ['lugares', 'ausencias']) await assertSucceeds(lee('org1', k));
});
test('programa: el borrador lo ven solo quienes organizan; el publicado, todos', async () => {
  await base(); const p = { est: 'borrador', terr: [1, 2], s: {}, por: 'x', ts: 1 }, P = (u, m = '2027-01') => doc(as(u), C + '/programa/' + m), pubs = u => getDocs(query(collection(as(u), C + '/programa'), where('est', '==', 'publicado')));
  await assertFails(setDoc(P('cond1'), p)); await assertFails(setDoc(P('pub1'), p)); await assertFails(setDoc(P('org0'), p));
  await assertSucceeds(setDoc(P('org1'), p)); await assertFails(setDoc(P('org1', '2027-13'), p)); await assertFails(setDoc(P('org1'), { ...p, est: 'otro' })); await assertFails(setDoc(P('org1'), { ...p, x: 1 }));
  for (const u of ['pub1', 'cond1', 'pend1']) await assertFails(getDoc(P(u)));
  await assertSucceeds(getDocs(collection(as('org1'), C + '/programa'))); await assertFails(getDocs(collection(as('cond1'), C + '/programa')));
  if ((await pubs('cond1')).size !== 0) throw new Error('la consulta mostró un borrador');
  await assertSucceeds(updateDoc(P('admin1'), { est: 'publicado', pub: { por: 'x', ts: 2 } }));
  await assertSucceeds(getDoc(P('pub1'))); await assertSucceeds(pubs('pub1')); await assertFails(pubs('pend1')); await assertFails(pubs(null));
  await assertFails(updateDoc(P('cond1'), { terr: [3] })); await assertFails(deleteDoc(P('admin1')));
  await assertSucceeds(updateDoc(P('org1'), { est: 'borrador' })); await assertFails(deleteDoc(P('cond1'))); await assertSucceeds(deleteDoc(P('org1')));
});
test('lo que pasó: un capitán lo anota en la fecha, quien organiza siempre, y un publicador ve solo lo reciente', async () => {
  await base(); const put = (u, [id, d], x = {}) => setDoc(doc(as(u), C + '/realidad/' + id), { h: '09:20', cn: 'C. Vera', por: u, uid: u, ts: 1, ...d, ...x });
  await assertSucceeds(put('cond1', sal(0))); await assertSucceeds(put('cond2', sal(0))); await assertSucceeds(put('cond1', sal(-1), { ok: 1 }));
  await assertFails(put('cond1', sal(3))); await assertFails(put('cond1', sal(-20))); await assertFails(put('pub1', sal(0))); await assertFails(put('pend1', sal(0)));
  await assertSucceeds(put('org1', sal(3))); await assertSucceeds(put('admin1', sal(-20)));
  await assertFails(put('cond1', sal(0), { uid: 'cond2' })); await assertFails(put('cond1', sal(0), { extra: 1 })); await assertFails(put('cond1', sal(0), { mes: '2001-01' }));
  await assertFails(put('cond1', [sal(-20)[0], sal(0)[1]])); await assertFails(put('cond1', [sal(-20)[0], { ...sal(-20)[1], dia: sal(0)[1].dia }]));
  const lee = (u, n) => getDocs(query(collection(as(u), C + '/realidad'), where('dia', '>', new Date(Date.now() - n * 864e5))));
  await assertSucceeds(lee('pub1', 3)); await assertFails(lee('pub1', 30)); await assertSucceeds(lee('cond1', 70)); await assertFails(lee('pend1', 1));
  await assertFails(deleteDoc(doc(as('cond1'), C + '/realidad/' + sal(0)[0]))); await assertSucceeds(deleteDoc(doc(as('org1'), C + '/realidad/' + sal(0)[0])));
});
test('notas y avisos: los leen su autor y quienes organizan', async () => {
  await base(); const [id, d] = sal(0), [id2, d2] = sal(5);
  await assertSucceeds(setDoc(doc(as('cond1'), C + '/notas/' + id), { ...d, n: 'Lluvia', por: 'c', uid: 'cond1', ts: 1 }));
  await assertFails(setDoc(doc(as('pub1'), C + '/notas/' + id), { ...d, n: 'x', por: 'c', uid: 'pub1', ts: 1 }));
  await assertFails(setDoc(doc(as('cond1'), C + '/notas/' + id), { ...d, n: 'x'.repeat(401), por: 'c', uid: 'cond1', ts: 1 }));
  await assertFails(getDoc(doc(as('cond2'), C + '/notas/' + id))); await assertFails(getDoc(doc(as('pub1'), C + '/notas/' + id)));
  await assertSucceeds(getDoc(doc(as('cond1'), C + '/notas/' + id))); await assertSucceeds(getDoc(doc(as('org1'), C + '/notas/' + id)));
  const av = u => ({ ...d2, nombre: u, uid: u, ts: 1 }), A = u => doc(as(u), C + '/avisos/' + id2);
  await assertSucceeds(setDoc(A('cond1'), av('cond1'))); await assertFails(setDoc(A('cond2'), av('cond1'))); await assertFails(setDoc(A('cond2'), av('cond2')));
  await assertFails(getDoc(A('cond2'))); await assertSucceeds(getDoc(A('org1')));
  await assertSucceeds(getDocs(query(collection(as('cond1'), C + '/avisos'), where('uid', '==', 'cond1')))); await assertFails(getDocs(collection(as('cond1'), C + '/avisos')));
  await assertFails(deleteDoc(A('cond2'))); await assertSucceeds(deleteDoc(A('cond1')));
});
test('vueltas: las anotan quienes marcan u organizan, todos las ven', async () => {
  await base(); const v = { fin: '2026-12-20', ini: '', h: [{ i: '2026-12-01', f: '2026-12-20', c: ['A'] }], por: 'x', ts: 1 }, V = (u, t = '14') => doc(as(u), C + '/vueltas/' + t);
  await assertSucceeds(setDoc(V('cond1'), v)); await assertSucceeds(setDoc(V('org1'), v)); await assertFails(setDoc(V('pub1'), v)); await assertFails(setDoc(V('pend1'), v));
  await assertFails(setDoc(V('cond1', 'abc'), v)); await assertFails(setDoc(V('cond1'), { ...v, fin: 'ayer' })); await assertFails(setDoc(V('cond1'), { ...v, x: 1 }));
  await assertSucceeds(getDoc(V('pub1'))); await assertFails(getDoc(V('pend1'))); await assertFails(deleteDoc(V('admin1')));
});
test('jornada en curso: la escribe solo su capitán, la ven los aprobados y nadie después de que termina', async () => {
  await base(); const en = h => new Date(Date.now() + h * 36e5), j = (x = {}) => ({ n: 'C. Vera', t: [14], sid: '', ini: Date.now(), fin: en(3), p: null, a: 0, ts: serverTimestamp(), ...x }), D = (u, d = u) => doc(as(u), C + '/jornadas/' + d);
  for (const u of ['cond1', 'admin1']) await assertSucceeds(setDoc(D(u), j()));
  for (const u of ['pub1', 'org1', 'pend1', 'otro']) await assertFails(setDoc(D(u), j())); await assertFails(setDoc(D('cond2', 'cond1'), j())); await assertFails(updateDoc(D('admin1', 'cond1'), { t: [2] }));
  for (const x of [{ fin: en(5) }, { fin: en(-1) }, { extra: 1 }, { t: [] }, { p: [1] }, { p: ['a', 'b'] }, { ts: en(1) }, { n: 'x'.repeat(101) }]) await assertFails(setDoc(D('cond1'), j(x)));
  await assertSucceeds(updateDoc(D('cond1'), { p: [-70.7, -33.5], a: 10, ts: serverTimestamp() })); await assertSucceeds(updateDoc(D('cond1'), { t: [15] }));
  const lista = (u, d = new Date()) => getDocs(query(collection(as(u), C + '/jornadas'), where('fin', '>', d)));
  if ((await assertSucceeds(lista('pub1'))).size !== 2) throw new Error('un publicador no ve las jornadas'); await assertFails(lista('pend1')); await assertFails(lista(null)); await assertFails(lista('pub1', en(-1))); await assertFails(getDocs(collection(as('pub1'), C + '/jornadas')));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), C + '/jornadas/cond2'), { ...j(), fin: en(-1), ts: en(-2) }));
  await assertFails(getDoc(D('pub1', 'cond2'))); await assertFails(getDoc(D('admin1', 'cond2'))); await assertFails(updateDoc(D('cond2'), { p: [-70.7, -33.5] })); await assertSucceeds(deleteDoc(D('cond2')));
  await assertFails(deleteDoc(D('pub1', 'cond1'))); await assertSucceeds(deleteDoc(D('admin1', 'cond1'))); await assertSucceeds(deleteDoc(D('admin1')));
});
test('soporte: cada uno envía su informe y solo el Dev los ve, los resuelve y los borra', async () => {
  await base(); const s = (u, x = {}) => ({ uid: u, nombre: u, ts: serverTimestamp(), tipo: 'reporte', que: 'No se guardó', sit: '{}', log: '[]', v: 52, est: 'nuevo', ...x }), D = (u, i = 'x-' + u) => doc(as(u), C + '/soporte/' + i);
  for (const u of ['pub1', 'cond1', 'admin1', 'dev1', 'pend1']) await assertSucceeds(setDoc(D(u), s(u))); await assertFails(setDoc(D('otro'), s('otro'))); await assertFails(setDoc(D(null, 'z'), s('x')));
  for (const x of [{ uid: 'cond1' }, { extra: 1 }, { tipo: 'otro' }, { est: 'listo' }, { ts: new Date(0) }, { que: 'x'.repeat(601) }, { log: 'x'.repeat(65001) }]) await assertFails(setDoc(D('pub1', 'nuevo'), s('pub1', x)));
  for (const u of ['pub1', 'cond1', 'admin1', 'pend1']) { await assertFails(getDoc(D(u))); await assertFails(getDocs(collection(as(u), C + '/soporte'))); await assertFails(updateDoc(D(u), { est: 'listo' })); await assertFails(deleteDoc(D(u))); }
  await assertSucceeds(getDocs(collection(as('dev1'), C + '/soporte'))); await assertSucceeds(updateDoc(D('dev1', 'x-pub1'), { est: 'listo' })); await assertFails(updateDoc(D('dev1', 'x-pub1'), { que: 'otra' })); await assertSucceeds(deleteDoc(D('dev1', 'x-pub1')));
});
