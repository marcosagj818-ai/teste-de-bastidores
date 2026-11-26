/**
 * Rascunho no próprio aparelho (localStorage). Permite sair e continuar depois.
 * Se o navegador bloquear o armazenamento, a interface avisa em vez de fingir que salvou.
 */
import type { Draft, Receipt } from './types';

const KEY = 'bastidores:rascunho:v1';
const RECEIPT_KEY = 'bastidores:comprovante:v1';
const MAX_AGE_DAYS = 60;

export function newClientRef(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID só existe em contexto seguro (https); este é o equivalente v4
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function emptyDraft(): Draft {
  const now = new Date().toISOString();
  return {
    version: 1,
    clientRef: newClientRef(),
    startedAt: now,
    updatedAt: now,
    identity: { businessName: '', responsibleName: '', role: '', city: '', contact: '', dailyVolume: '' },
    answers: {},
  };
}

export function loadDraft(): Draft | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (draft?.version !== 1 || !draft.clientRef || !draft.identity || !draft.answers) return null;
    if (Date.now() - Date.parse(draft.updatedAt) > MAX_AGE_DAYS * 864e5) return null;
    return { ...draft, identity: { ...emptyDraft().identity, ...draft.identity } };
  } catch {
    return null;
  }
}

/** Devolve false quando não foi possível gravar. */
export function saveDraft(draft: Draft): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* armazenamento indisponível: não há o que apagar */
  }
}

export function saveReceipt(receipt: Receipt): void {
  try {
    window.localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt));
  } catch {
    /* o comprovante continua visível na tela */
  }
}

export function loadReceipt(): Receipt | null {
  try {
    const raw = window.localStorage.getItem(RECEIPT_KEY);
    return raw ? (JSON.parse(raw) as Receipt) : null;
  } catch {
    return null;
  }
}

export const hasContent = (draft: Draft) =>
  Boolean(draft.identity.businessName.trim() || draft.identity.responsibleName.trim() || Object.keys(draft.answers).length);
