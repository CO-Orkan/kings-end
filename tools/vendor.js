// Régénère docs/vendor/ depuis node_modules (à relancer après une mise à jour des dépendances).
import { build } from 'esbuild';
import { copyFile, readFile } from 'node:fs/promises';

const used = new Set();
for (const f of ['scene', 'sculpt', 'ink']) {
  for (const [, name] of (await readFile(`docs/js/${f}.js`, 'utf8')).matchAll(/THREE\.(\w+)/g)) used.add(name);
}
await build({
  stdin: { contents: `export { ${[...used].join(', ')} } from 'three';`, resolveDir: '.' },
  bundle: true, minify: true, format: 'esm', outfile: 'docs/vendor/three.js', legalComments: 'inline',
});
const copies = {
  'peerjs/dist/peerjs.min.js': 'peerjs.min.js',
  '@fontsource-variable/grenze-gotisch/files/grenze-gotisch-latin-wght-normal.woff2': 'gotisch.woff2',
  '@fontsource/grenze/files/grenze-latin-400-normal.woff2': 'grenze-400.woff2',
  '@fontsource/grenze/files/grenze-latin-600-normal.woff2': 'grenze-600.woff2',
  '@fontsource/grenze/files/grenze-latin-400-italic.woff2': 'grenze-400i.woff2',
};
for (const [from, to] of Object.entries(copies)) await copyFile(`node_modules/${from}`, `docs/vendor/${to}`);
console.log('vendor prêt :', used.size, 'exports three.js');
