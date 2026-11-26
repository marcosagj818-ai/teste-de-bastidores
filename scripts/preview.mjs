/** Gera um único HTML que abre com dois cliques, sem banco: só para ver a experiência. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const result = await esbuild.build({
  entryPoints: ['src/main.tsx'], bundle: true, format: 'iife', jsx: 'automatic', minify: true, write: false,
  outdir: 'out', target: ['es2020'], external: ['*.woff'], define: { 'process.env.NODE_ENV': '"production"' },
});
const file = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
let css = file('.css');
for (const name of ['display', 'text']) {
  const data = (await readFile(`public/fonts/${name}.woff`)).toString('base64');
  css = css.replaceAll(`../fonts/${name}.woff`, `data:font/woff;base64,${data}`);
}
const js = file('.js').replaceAll('</script', '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile(
  'dist/previa.html',
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Bastidores, prévia</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`,
);
console.log('dist/previa.html');
