// Prueba de los temas (Oscuro, Claro, Radar, Amanecer, Neón, Plano, Papel, Alto contraste) en tamaño de teléfono (npm run test:temas).
// Requiere la app servida en http://localhost:8000, igual que test:e2e. Capturas en /tmp/tema-*.png.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDocs, collection, updateDoc } from 'firebase/firestore';
const { chromium } = createRequire(import.meta.url)('playwright');

const URL0 = 'http://localhost:8000/?emu=1', C = 'congregaciones/ochagavia';
const env = await initializeTestEnvironment({ projectId: 'demo-territorios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const admin = async fn => { let r; await env.withSecurityRulesDisabled(async ctx => { r = await fn(ctx.firestore()); }); return r; };
const step = m => console.log('✔', m), fail = m => { console.error('✖', m); process.exitCode = 1; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await env.clearFirestore(); await admin(db => setDoc(doc(db, 'config/app'), { minBuild: 1 }));
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => fail('error de JS: ' + e.message));
  // MapLibre avisa en la consola cuando una capa tiene un valor inválido
  p.on('console', m => { if (m.type() === 'error' && /layers|paint|layout|expression|filter/i.test(m.text())) fail('estilo inválido: ' + m.text()); });
  await p.goto(URL0); await p.waitForSelector('#gbody [data-login]', { timeout: 30000 }); await p.waitForFunction(() => window.__emuLogin);
  await p.evaluate(() => window.__emuLogin({ sub: 'eva', email: 'eva@ejemplo.cl', email_verified: true, name: 'Eva Prueba' }));
  await p.waitForSelector('#gbody [data-ask]'); await p.click('#gbody [data-ask]');
  let id; for (let i = 0; i < 50 && !id; i++) { id = await admin(async db => { const d = (await getDocs(collection(db, C + '/miembros'))).docs[0]; return d && d.id; }); await p.waitForTimeout(200); }
  await p.evaluate(() => localStorage.setItem('senda-ubic', '0'));
  await admin(db => updateDoc(doc(db, C + '/miembros/' + id), { rol: 'admin' }));

  const ready = async () => { await p.waitForSelector('#gate', { state: 'hidden', timeout: 30000 }); await p.waitForFunction(() => window.__map && document.getElementById('load').hidden, null, { timeout: 30000 }); await p.waitForTimeout(1200); };
  const look = () => p.evaluate(() => ({ t: document.documentElement.dataset.theme, bar: document.getElementById('tcolor').content, saved: localStorage.getItem('senda-tema'), font: getComputedStyle(document.body).fontFamily,
    fill: __map.getPaintProperty('tfill', 'fill-opacity'), line: __map.getPaintProperty('tline', 'line-color'), done: JSON.stringify(__map.getPaintProperty('mz-st', 'fill-color')), beam: __map.getLayoutProperty('me-beam', 'icon-image'), isla: !!__map.getLayer('isla') }));
  const menu = async () => { await p.click('#menu'); await p.click('[data-d="temas"]'); await p.waitForSelector('#tm [data-tema]'); };
  await ready();

  let l = await look(); if (l.t !== 'dark' || l.isla || l.beam !== 'beam' || !/Schibsted/.test(l.font)) fail('sin elegir nada la app debe verse en Oscuro: ' + JSON.stringify(l));
  await p.click('#menu'); if (await p.isVisible('[data-d="settings"]')) fail('sigue «Configuración» en el menú');
  await p.click('[data-d="temas"]'); await p.waitForSelector('#tm [data-tema]');
  const cards = await p.$$eval('#tm [data-tema]', b => b.map(x => x.dataset.tema + ':' + x.getAttribute('aria-checked')));
  if (cards.join() !== 'dark:true,light:false,radar:false,amanecer:false,neon:false,plano:false,papel:false,contraste:false') fail('tarjetas de Temas: ' + cards);
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.getElementById('tm').scrollWidth > innerWidth)) fail('el panel Temas se sale de la pantalla');
  await p.screenshot({ path: '/tmp/tema-panel.png' }); step('el menú tiene «Temas» con los ocho temas; empieza en Oscuro');

  await p.click('[data-tema="radar"]'); await p.waitForFunction(() => __map.getLayer('isla')); await p.waitForTimeout(1500); l = await look();
  if (l.t !== 'radar' || l.saved !== 'radar' || l.bar !== '#0a0a0b' || !/Barlow/.test(l.font) || l.line !== '#ffffff' || !l.done.includes('#72cc72') || l.beam !== 'arrow') fail('Radar no se aplicó al instante: ' + JSON.stringify(l));
  if (await p.getAttribute('[data-tema="radar"]', 'aria-checked') !== 'true') fail('la tarjeta de Radar no quedó marcada');
  await p.keyboard.press('Escape'); if (await p.isVisible('#tm')) fail('Escape no cierra Temas');
  await p.screenshot({ path: '/tmp/tema-radar.png' }); step('Radar cambia el mapa y la app al instante, y Escape cierra el panel');

  await p.goto('about:blank'); await p.goto(URL0);
  if (await p.evaluate(() => document.documentElement.dataset.theme) !== 'radar') fail('al volver a abrir no parte en Radar');
  await ready(); l = await look(); if (!l.isla || l.line !== '#ffffff') fail('al volver a abrir el mapa no está en Radar: ' + JSON.stringify(l));
  step('el tema elegido se mantiene al volver a abrir');

  await p.evaluate(() => location.hash = '#territorio-14'); await p.waitForSelector('[data-edmenu]'); await p.waitForTimeout(1800);
  if (!JSON.stringify(await p.evaluate(() => __map.getPaintProperty('sel', 'line-gradient'))).includes('#a44cf2')) fail('el borde del territorio elegido no es morado en Radar');
  await p.screenshot({ path: '/tmp/tema-radar-14.png' });
  await p.click('[data-edmenu]'); await p.waitForSelector('#edbar:not([hidden])'); await p.waitForTimeout(900); await p.screenshot({ path: '/tmp/tema-radar-editor.png' });
  // cambiar de tema con el editor abierto no debe perder la edición
  await p.evaluate(() => setTheme('light')); await p.waitForTimeout(1500); l = await look();
  if (l.isla || l.beam !== 'beam' || !/Schibsted/.test(l.font) || !await p.isVisible('#edbar')) fail('al pasar a Claro queda algo de Radar o se cierra el editor: ' + JSON.stringify(l));
  await p.screenshot({ path: '/tmp/tema-claro-editor.png' }); step('territorio y editor se ven en Radar; al pasar a Claro no queda nada de Radar');

  // los demás temas, uno tras otro, con el editor abierto y con un territorio elegido
  const out = async () => { await p.click('[data-edcancel]'); await p.waitForSelector('#edbar', { state: 'hidden' }); await p.waitForTimeout(300); };
  await out();
  const want = { amanecer: { sel: '#ffe9b0', scheme: 'dark' }, neon: { sel: '#ffffff', scheme: 'dark' }, plano: { sel: '#5ff0ff', scheme: 'dark' }, papel: { scheme: 'light' }, contraste: { sel: '#0033cc', scheme: 'light' } };
  for (const [k, w] of Object.entries(want)) {
    await menu(); await p.click(`[data-tema="${k}"]`); await p.waitForTimeout(1300);
    const over = await p.evaluate(() => document.getElementById('tm').scrollWidth > innerWidth), checked = await p.getAttribute(`[data-tema="${k}"]`, 'aria-checked');
    await p.click('[data-tmclose]'); await p.waitForTimeout(500);
    const g = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, saved: localStorage.getItem('senda-tema'), scheme: getComputedStyle(document.documentElement).colorScheme, bar: document.getElementById('tcolor').content, paper: getComputedStyle(document.getElementById('sheet')).backgroundColor,
      grad: JSON.stringify(__map.getPaintProperty('sel', 'line-gradient')), glow: !!__map.getLayer('rg-T'), imgs: ['bn-14', 'bn-done', 'bn-half', 'beam'].every(i => __map.hasImage(i)) }));
    const hex = '#' + g.paper.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
    if (g.t !== k || g.saved !== k || g.scheme !== w.scheme || checked !== 'true' || over || hex !== g.bar || (w.sel && !g.grad.includes(w.sel)) || g.glow !== (k === 'neon') || !g.imgs) fail(`${k} mal aplicado: ` + JSON.stringify({ ...g, hex, over, checked }));
    await p.click('[data-edmenu]'); await p.waitForSelector('#edbar:not([hidden])'); await p.waitForTimeout(700); await p.screenshot({ path: `/tmp/tema-${k}-editor.png` });
    await out();
  }
  await p.evaluate(() => localStorage.setItem('senda-tema', 'toString')); await p.goto('about:blank'); await p.goto(URL0); await ready();
  if ((await look()).t !== 'dark') fail('un tema desconocido no vuelve a Oscuro');
  const sun = await p.$$eval('.tb', b => b.map(x => x.style.getPropertyValue('--s'))); if (sun.length < 45 || new Set(sun).size < 20) fail('Amanecer no pinta los territorios de oeste a este: ' + sun);
  step('Amanecer, Neón, Plano, Papel y Alto contraste se aplican bien, también con el editor; un tema desconocido vuelve a Oscuro');
} catch (e) { fail(e.stack || e.message); }
await browser.close(); await env.cleanup();
