/**
 * Endereço e chave PÚBLICA do Supabase, lidos de config.js em tempo de execução.
 * A chave "anon"/"publishable" é feita para ir ao navegador: quem protege os dados
 * são as regras do banco (RLS). Chaves secretas são recusadas aqui.
 */
declare global {
  interface Window {
    BASTIDORES_CONFIG?: { supabaseUrl?: string; supabaseAnonKey?: string };
  }
}

export type Config =
  | { ok: true; url: string; key: string }
  | { ok: false; reason: 'missing' | 'invalid_url' | 'secret_key' };

function jwtRole(key: string): string | null {
  const part = key.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return (JSON.parse(json) as { role?: string }).role ?? null;
  } catch {
    return null;
  }
}

export function readConfig(source = window.BASTIDORES_CONFIG): Config {
  const url = source?.supabaseUrl?.trim().replace(/\/+$/, '') ?? '';
  const key = source?.supabaseAnonKey?.trim() ?? '';
  if (!url || !key) return { ok: false, reason: 'missing' };
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) {
    return { ok: false, reason: 'invalid_url' };
  }
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') return { ok: false, reason: 'secret_key' };
  return { ok: true, url, key };
}
