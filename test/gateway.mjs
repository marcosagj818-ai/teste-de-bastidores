/**
 * SOMENTE PARA TESTE. Imita o trecho da API do Supabase que o app usa, executando
 * num Postgres local com os mesmos papéis (anon/authenticated), e serve dist/.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const { PGHOST, PGPORT = '54329', PGBIN, DIST = 'dist' } = process.env;
const PORT = Number(process.env.PORT ?? 5190);
const tokens = new Map();
const lit = (v) => (v === null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const ident = (v) => { if (!/^[a-z_]+$/.test(v)) throw new Error('nome inválido'); return v; };

const psql = (sql) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      join(PGBIN, 'psql'), ['-h', PGHOST, '-p', PGPORT, '-U', 'postgres', '-d', 'postgres', '-qtAX', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'],
      { maxBuffer: 2e7 }, (error, out, err) => (error ? reject(new Error(err)) : resolve(out.trim())),
    );
    child.stdin.end(sql);
  });

const as = (user, statement) =>
  psql(`begin;\nset local role ${user ? 'authenticated' : 'anon'};\nselect set_config('request.jwt.claim.sub', ${lit(user ?? '')}, true) \\g /dev/null\n${statement};\ncommit;`);

async function api(req, url, body) {
  const bearer = req.headers.authorization?.slice(7);
  const user = tokens.get(bearer) ?? null;
  if (url.pathname === '/auth/v1/token') {
    const id = await psql(`select id from auth.users where email=${lit(body.email ?? '')} and encrypted_password = crypt(${lit(body.password ?? '')}, encrypted_password)`);
    if (!id) return [400, { error_description: 'Invalid login credentials' }];
    const access = randomUUID();
    tokens.set(access, id);
    return [200, { access_token: access, refresh_token: randomUUID(), expires_in: 3600, user: { email: body.email } }];
  }
  if (url.pathname === '/auth/v1/logout') { tokens.delete(bearer); return [204]; }

  const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  if (rpc === 'submit_diagnostic') return [200, JSON.parse(await as(user, `select public.submit_diagnostic(${lit(JSON.stringify(body.payload))}::jsonb)`))];
  if (rpc === 'is_admin') return [200, (await as(user, 'select public.is_admin()')) === 't'];

  const table = ident(url.pathname.split('/')[3] ?? '');
  const id = url.searchParams.get('id')?.replace(/^eq\./, '');
  const where = id ? `where id = ${lit(id)}` : '';
  const wrap = (q) => `with r as (${q} returning *) select coalesce(json_agg(r), '[]') from r`;
  const value = (v) => (v === null ? 'null' : lit(v));
  if (req.method === 'GET') {
    const order = url.searchParams.get('order').split(',').map((o) => o.split('.').map(ident).join(' ')).join(', ');
    const q = `select * from public.${table} order by ${order} limit ${Number(url.searchParams.get('limit'))} offset ${Number(url.searchParams.get('offset'))}`;
    return [200, JSON.parse(await as(user, `select coalesce(json_agg(r), '[]') from (${q}) r`))];
  }
  const keys = Object.keys(body ?? {}).map(ident);
  if (req.method === 'POST') return [201, JSON.parse(await as(user, wrap(`insert into public.${table} (${keys}) values (${keys.map((k) => value(body[k]))})`)))];
  if (req.method === 'PATCH' && id) return [200, JSON.parse(await as(user, wrap(`update public.${table} set ${keys.map((k) => `${k} = ${value(body[k])}`)} ${where}`)))];
  if (req.method === 'DELETE' && id) return [200, JSON.parse(await as(user, wrap(`delete from public.${table} ${where}`)))];
  return [404, { message: 'rota' }];
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff': 'font/woff' };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (url.pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    return res.end(`window.BASTIDORES_CONFIG={supabaseUrl:'http://localhost:${PORT}',supabaseAnonKey:'chave-publica-de-teste'};`);
  }
  if (url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/')) {
    let status, data;
    try {
      [status, data] = await api(req, url, raw ? JSON.parse(raw) : undefined);
    } catch (error) {
      const found = String(error.message).match(/ERROR:\s+(\w{5}):\s+(.*)/);
      const code = found?.[1] ?? '';
      status = code === '42501' ? (req.headers.authorization ? 403 : 401) : code === '23505' ? 409 : 400;
      data = { code, message: found?.[2] ?? 'erro' };
    }
    res.writeHead(status, { 'Content-Type': 'application/json' });
    return res.end(data === undefined ? '' : JSON.stringify(data));
  }
  const file = join(DIST, normalize(url.pathname === '/' ? 'index.html' : url.pathname));
  try {
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT, () => console.log(`teste em http://localhost:${PORT}`));
