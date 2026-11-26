/** Build de produção em dist/. Com --watch, recompila e serve em http://localhost:5173 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const out = 'dist';

await rm(out, { recursive: true, force: true });
await mkdir(`${out}/assets`, { recursive: true });
await cp('public', out, { recursive: true });

// Hospedagens com variáveis de ambiente (Vercel, Netlify) podem dispensar a edição de config.js
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  if (SUPABASE_ANON_KEY.startsWith('sb_secret_')) throw new Error('SUPABASE_ANON_KEY é uma chave secreta. Use a pública.');
  const payload = SUPABASE_ANON_KEY.split('.')[1];
  if (payload && Buffer.from(payload, 'base64url').toString().includes('service_role')) {
    throw new Error('SUPABASE_ANON_KEY é a service_role. Use a chave anon.');
  }
  await writeFile(
    `${out}/config.js`,
    `window.BASTIDORES_CONFIG = ${JSON.stringify({ supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY })};\n`,
  );
}

const options = {
  entryPoints: ['src/main.tsx'],
  bundle: true,
  splitting: true,
  format: 'esm',
  outdir: `${out}/assets`,
  chunkNames: 'chunk-[hash]',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  target: ['es2020', 'safari15', 'chrome100', 'firefox100'],
  external: ['*.woff'],
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  logLevel: 'info',
};

if (watch) {
  const context = await esbuild.context(options);
  await context.watch();
  const { port } = await context.serve({ servedir: out, port: 5173 });
  console.log(`\n  http://localhost:${port}\n`);
} else {
  await esbuild.build(options);
  // impede que o navegador use versão antiga depois de uma nova publicação
  let html = await readFile(`${out}/index.html`, 'utf8');
  for (const file of ['main.js', 'main.css']) {
    const hash = createHash('sha256').update(await readFile(`${out}/assets/${file}`)).digest('hex').slice(0, 8);
    html = html.replace(`./assets/${file}`, `./assets/${file}?v=${hash}`);
  }
  await writeFile(`${out}/index.html`, html);
}
