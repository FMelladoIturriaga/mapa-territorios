// Prueba de cómo se pasa de un territorio a otro (npm run test:navegacion), en tamaño de teléfono y sin cuenta (no usa el emulador).
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Capturas en /tmp/nav-*.png (TEMA=light para otro tema).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const abre = async o => {
  const ctx = await browser.newContext({ deviceScaleFactor: +process.env.ESCALA || 1, locale: 'es-CL', timezoneId: 'America/Santiago', serviceWorkers: 'block', ...o });
  await ctx.addInitScript(t => { localStorage.setItem('senda-ubic', '0'); if (t) localStorage.setItem('senda-tema', t); }, process.env.TEMA || '');
  await ctx.route('**/firebase-config.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'window.TERR_CONFIG={emulador:1}' })); await ctx.route(/openfreemap/, r => r.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail('error de JS: ' + e.message));
  await p.goto('http://localhost:8000/?emu=1'); await p.waitForFunction(() => document.getElementById('load').hidden && window.__map, null, { timeout: 60000 }); await p.waitForTimeout(1300); return { ctx, p };
};
const en = p => p.evaluate(() => +(location.hash.match(/\d+$/) || [0])[0]), quieto = p => p.evaluate(() => new Promise(r => { const m = window.__map; if (m.isMoving()) m.once('moveend', () => setTimeout(r, 500)); else setTimeout(r, 500); }));
const ir = async (p, t) => { await p.evaluate(t => { location.hash = ''; location.hash = '#territorio-' + t; }, t); await p.waitForTimeout(150); await quieto(p); };
const aLaVista = p => p.evaluate(() => [...new Set(window.__map.queryRenderedFeatures({ layers: ['tfill'] }).map(f => f.properties.n))]);
const foto = (p, n) => p.screenshot({ path: `${process.env.FOTOS || '/tmp'}/nav-${n}.png` });
try {
  const { ctx, p } = await abre({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const cdp = await ctx.newCDPSession(p), dedo = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

  // los vecinos quedan a la vista y la neblina no los tapa, ni al llegar ni apenas se mueve el mapa
  await ir(p, 14); const v = await aLaVista(p); for (const n of [14, 15, 18]) if (!v.includes(n)) fail(`con el T14 enfocado no se ve el T${n}: ${v}`);
  const tapado = await p.evaluate(() => { const c = window.__TT[15].bb, q = window.__map.project([(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2]); return window.__map.getSource('fade').serialize().data.features.length === 0 || q.x < 390 && window.__map.queryRenderedFeatures(q, { layers: ['fade'] }).some(f => f.properties.o > .05); });
  if (tapado) fail('la neblina tapa al vecino'); await foto(p, 'enfocado'); step('con un territorio enfocado, los vecinos siguen a la vista');

  // el enfoque cambia con el dedo todavía puesto
  await dedo('touchStart', 330, 420); let cambio = 0; for (let i = 1; i <= 26 && !cambio; i++) { await dedo('touchMove', 330 - i * 12, 420); await p.waitForTimeout(40); if (await en(p) !== 14) cambio = i * 12; }
  if (!cambio) fail('al deslizar hacia el lado el enfoque no cambió antes de soltar'); await p.waitForTimeout(600); await foto(p, 'deslizando'); await dedo('touchEnd'); await quieto(p);
  if (await en(p) !== 16) fail('se esperaba el T16, quedó en ' + await en(p)); else step(`al deslizar, el enfoque pasa al vecino sin soltar el dedo (a los ${cambio} px)`);

  // un gesto rápido lleva al vecino que está de ese lado, aunque no sea el número siguiente
  const rapido = async (dx, dy) => { const x = 195 - dx / 2, y = 420 - dy / 2; const h = Date.now() / 1000, ev = (type, i) => cdp.send('Input.dispatchTouchEvent', { type, timestamp: h + i * .03, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * i / 5, y: y + dy * i / 5 }] });
    await Promise.all([ev('touchStart', 0), ...[1, 2, 3, 4, 5].map(i => ev('touchMove', i)), ev('touchEnd', 6)]); await p.waitForTimeout(250); await quieto(p); return en(p); };
  for (const [t, dx, dy, ok, lado] of [[14, -170, 0, [15, 16], 'la derecha'], [14, 170, 0, [10], 'la izquierda'], [14, 0, 170, [18], 'arriba'], [14, 0, -170, [13], 'abajo'], [31, -170, 0, [30, 35], 'la derecha'], [37, 0, 170, [34, 32], 'arriba']]) { await ir(p, t); const n = await rapido(dx, dy); if (!ok.includes(n)) fail(`desde el T${t} hacia ${lado} se esperaba ${ok.join(' o ')} y fue al ${n}`); else console.log(`  T${t} hacia ${lado}: T${n}`); }
  if (!process.exitCode) step('un gesto rápido hacia un lado, arriba o abajo lleva al vecino de ese lado');
  await ir(p, 14); await dedo('touchStart', 195, 300); for (let i = 1; i <= 8; i++) { await dedo('touchMove', 195, 300 + i * 9); await p.waitForTimeout(50); } const luz = () => p.evaluate(() => window.__map.getFeatureState({ source: 'terr', id: 18 }).hov); if (!await luz()) fail('al deslizar no se ilumina el vecino'); if (await p.locator('#ira').count()) fail('volvió el número en el borde'); await foto(p, 'anuncio'); await dedo('touchEnd'); await quieto(p); if (await luz()) fail('el vecino queda iluminado al soltar'); else step('mientras deslizas se ilumina el vecino hacia el que vas, sin un número en el borde');

  // las manzanas entran una sola vez: su brillo solo sube, tanto al tocar un vecino como al deslizar
  for (const modo of ['tocar', 'deslizar']) { await ir(p, 14); await p.waitForTimeout(900);
    const L = await p.evaluate(async modo => { const m = window.__map, b = window.__TT[13].bb, L = [], v = (l, k) => m.style._layers[l].paint.get(k), f = () => L.push(['mz-line line-opacity', 'mz-st fill-opacity', 'bn text-opacity'].map(x => { const [l, k] = x.split(' '), o = v(l, k); return typeof o === 'number' ? o : o.constantOr(1); })), c = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
      if (modo === 'tocar') m.fire('click', { point: m.project(c), lngLat: m.unproject(m.project(c)) }); else m.jumpTo({ center: c }); m.on('render', f); await new Promise(r => setTimeout(r, 2200)); m.off('render', f); return L; }, modo);
    if (await en(p) !== 13) fail(`al ${modo} se esperaba el T13, quedó en ${await en(p)}`); for (const k of [0, 1, 2]) { const x = L.map(l => l[k]); if (x[0] > .01 || x.some((o, i) => i && o < x[i - 1] - .001) || x.at(-1) < .5) fail(`al ${modo}, las manzanas parpadean: ${x.map(o => o.toFixed(2)).join(' ')}`); } }
  step('las manzanas del territorio al que llegas aparecen una sola vez, sin parpadeo');

  // tocar al vecino lo abre de una vez
  await ir(p, 14); const q = await p.evaluate(() => { const m = window.__map; for (let y = 600; y < 700; y += 6) for (let x = 20; x < 370; x += 6) { const f = m.queryRenderedFeatures([x, y], { layers: ['tfill'] })[0]; if (f && f.properties.n !== 14) return { x, y, n: f.properties.n }; } });
  await p.touchscreen.tap(q.x, q.y); await p.waitForTimeout(200); await quieto(p); if (await en(p) !== q.n) fail(`al tocar el T${q.n} se abrió ${await en(p)}`); else step(`tocar al vecino (T${q.n}) lo abre directo, sin pasar por el mapa completo`);

  // con el panel abierto, tocar una manzana no cambia de territorio y la deja a la vista
  for (const t of [14, 20, 40, 16]) { await ir(p, t); if (!await p.evaluate(() => document.getElementById('sheet').classList.contains('open'))) { await p.tap('#handle'); await p.waitForTimeout(700); }
    await p.tap('.blk[data-b]'); await p.waitForTimeout(400); await quieto(p); if (await en(p) !== t || !await p.isVisible('#mzcap')) fail(`al tocar una manzana del T${t} quedó en ${await en(p)}`); await p.keyboard.press('Escape'); }
  step('con el panel abierto, tocar una manzana la elige y no salta a otro territorio');

  await p.tap('#todos'); await p.waitForTimeout(150); await quieto(p); if (await en(p) || await p.isVisible('#todos')) fail('«Ver todos» no volvió al mapa completo'); else step('el botón «Ver todos» vuelve al mapa completo y se esconde');
  await ctx.close(); const pc = await abre({ viewport: { width: 1366, height: 768 } }); await ir(pc.p, 14); await foto(pc.p, 'pc'); if (await pc.p.isVisible('#todos')) fail('en computador sobra el botón «Ver todos»');
  await pc.p.keyboard.press('ArrowRight'); await pc.p.waitForTimeout(200); await quieto(pc.p); if (await en(pc.p) !== 15) fail('la flecha del teclado no pasa al siguiente'); else step('en computador las flechas siguen pasando por número');
} catch (e) { fail(e.message); } finally { await browser.close(); }
process.exit(process.exitCode || 0);
