import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const result = await build({
  entryPoints: [fileURLToPath(new URL('src/widget.mjs', root))],
  bundle: true, format: 'esm', platform: 'browser', write: false,
  minify: true, target: 'es2022', legalComments: 'none',
});
const shell = await readFile(new URL('src/widget.html', root), 'utf8');
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/widget.html', root), shell.replace('/* WIDGET_BUNDLE */', () => script));
console.log('Built dist/widget.html');
