/** Chamadas REST ao Supabase, sem SDK. Erros viram mensagens que dizem o que fazer. */
import { readConfig } from './config';

export type ApiErrorKind =
  | 'not_configured' | 'network' | 'auth' | 'forbidden' | 'validation' | 'conflict' | 'rate_limit' | 'server';

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string;
  prefer?: string;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const config = readConfig();
  if (!config.ok) {
    throw new ApiError(
      'not_configured',
      config.reason === 'secret_key'
        ? 'A chave configurada é secreta. Troque pela chave pública (anon) em config.js.'
        : 'O banco de dados ainda não foi configurado neste endereço.',
    );
  }
  const headers: Record<string, string> = { apikey: config.key };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  else if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.prefer) headers.Prefer = options.prefer;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response: Response;
  let raw: string;
  try {
    response = await fetch(config.url + path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
      cache: 'no-store',
    });
    raw = await response.text();
  } catch {
    throw new ApiError('network', 'Sem resposta do servidor. Verifique a internet e tente de novo.');
  } finally {
    clearTimeout(timer);
  }

  let data: unknown = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new ApiError('server', 'O servidor respondeu em um formato inesperado. Confira o endereço em config.js.');
    }
  }
  if (response.ok) return data as T;

  const error = (data ?? {}) as { code?: string; message?: string; error_description?: string; msg?: string };
  const message = error.message ?? error.error_description ?? error.msg ?? '';
  if (message.startsWith('limite:')) throw new ApiError('rate_limit', message.slice(7).trim());
  if (message.startsWith('validacao:')) throw new ApiError('validation', message.slice(10).trim());
  if (error.code === '23505') throw new ApiError('conflict', 'Já existe um registro com esse nome.');
  if (response.status === 401) throw new ApiError('auth', 'Sua sessão expirou. Entre novamente.');
  if (response.status === 403) throw new ApiError('forbidden', 'Esta conta não tem permissão para isso.');
  if (response.status === 429) throw new ApiError('rate_limit', 'Muitas tentativas. Aguarde alguns minutos.');
  if (response.status === 400 && path.startsWith('/auth/')) throw new ApiError('auth', 'E-mail ou senha incorretos.');
  if (response.status === 404) {
    throw new ApiError('server', 'O banco ainda não tem a estrutura do diagnóstico. Execute supabase/schema.sql.');
  }
  throw new ApiError('server', `O servidor não conseguiu concluir (código ${response.status}). Tente novamente.`);
}
