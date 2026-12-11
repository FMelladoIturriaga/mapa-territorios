// Sube el número de versión en index.html, sw.js y version.json (node dev/version.mjs [--datos]).
// Con --datos también renueva la copia guardada de los archivos del mapa (*.json).
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const f = n => new URL(n, root);
const cur = JSON.parse(readFileSync(f('version.json'))).build, next = cur + 1;
writeFileSync(f('version.json'), JSON.stringify({ build: next }) + '\n');
for (const [file, re] of [['index.html', /BUILD=\d+/], ['sw.js', /BUILD = \d+/]]) {
  const s = readFileSync(f(file), 'utf8');
  if (!re.test(s)) throw new Error('No encontré BUILD en ' + file);
  writeFileSync(f(file), s.replace(re, m => m.replace(/\d+/, next)));
}
if (process.argv.includes('--datos')) {
  const s = readFileSync(f('sw.js'), 'utf8');
  writeFileSync(f('sw.js'), s.replace(/DATA = 'datos-(\d+)'/, (_, n) => `DATA = 'datos-${+n + 1}'`));
}
console.log(`Versión ${cur} → ${next}. Haz commit y push; los teléfonos pedirán actualizar.`);
