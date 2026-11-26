/** Área da equipe: login pelo Supabase Auth e dados protegidos pelas regras do banco (RLS). */
import { ApiError, request, type RequestOptions } from './http';
import type { DiagnosticRow, PainRow, ThemeRow } from './types';

interface Session { access: string; refresh: string; expiresAt: number; email: string }
interface TokenResponse { access_token: string; refresh_token: string; expires_in: number; user?: { email?: string } }

// sessionStorage: a sessão termina quando a aba é fechada
const KEY = 'bastidores:equipe';
let memory: Session | null = null;

export function currentSession(): Session | null {
  if (memory) return memory;
  try {
    memory = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    memory = null;
  }
  return memory;
}

function keep(session: Session | null) {
  memory = session;
  try {
    if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* segue só em memória */
  }
}

async function token(grant: 'password' | 'refresh_token', body: unknown, email: string): Promise<Session> {
  const data = await request<TokenResponse>(`/auth/v1/token?grant_type=${grant}`, { method: 'POST', body });
  const session = {
    access: data.access_token,
    refresh: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    email: data.user?.email ?? email,
  };
  keep(session);
  return session;
}

async function authed<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let session = currentSession();
  if (!session) throw new ApiError('auth', 'Entre para continuar.');
  try {
    if (session.expiresAt - Date.now() < 60_000) {
      session = await token('refresh_token', { refresh_token: session.refresh }, session.email);
    }
    return await request<T>(path, { ...options, token: session.access });
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'auth') keep(null);
    throw error;
  }
}

export async function signOut(): Promise<void> {
  const session = currentSession();
  keep(null);
  if (session) await request('/auth/v1/logout', { method: 'POST', token: session.access }).catch(() => undefined);
}

export async function signIn(email: string, password: string): Promise<void> {
  await token('password', { email, password }, email);
  const admin = await authed<boolean>('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
  if (admin !== true) {
    await signOut();
    throw new ApiError('forbidden', 'Esta conta não faz parte da equipe.');
  }
}

/** O PostgREST devolve no máximo 1000 linhas por vez: busca em páginas. */
async function all<T>(table: string, order: string): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await authed<T[]>(`/rest/v1/${table}?select=*&order=${order}&limit=1000&offset=${rows.length}`);
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export async function loadAll() {
  const admin = await authed<boolean>('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
  if (admin !== true) throw new ApiError('forbidden', 'Esta conta não faz parte da equipe.');
  const [diagnostics, themes, pains] = await Promise.all([
    all<DiagnosticRow>('diagnostics', 'submitted_at.desc,id.asc'),
    all<ThemeRow>('themes', 'name.asc,id.asc'),
    all<PainRow>('pains', 'created_at.asc,id.asc'),
  ]);
  return { diagnostics, themes, pains };
}

type Table = 'diagnostics' | 'themes' | 'pains';

// com RLS, uma alteração sem permissão "dá certo" sem mudar nada: conferimos as linhas devolvidas
async function write<T>(table: Table, method: 'POST' | 'PATCH' | 'DELETE', id: string | null, body?: unknown): Promise<T> {
  const rows = await authed<T[]>(`/rest/v1/${table}${id ? `?id=eq.${encodeURIComponent(id)}` : ''}`, {
    method,
    body,
    prefer: 'return=representation',
  });
  if (!rows?.[0]) throw new ApiError('forbidden', 'Nada foi alterado. Atualize a página e confira seu acesso.');
  return rows[0];
}

export const insert = <T>(table: Table, body: unknown) => write<T>(table, 'POST', null, body);
export const update = <T>(table: Table, id: string, body: unknown) => write<T>(table, 'PATCH', id, body);
export const remove = <T>(table: Table, id: string) => write<T>(table, 'DELETE', id);
