/** Envio do diagnóstico. Só há confirmação quando o banco devolve o protocolo. */
import { QUESTIONS } from '../content/questions';
import { ApiError, request } from './http';
import type { Draft, Receipt } from './types';

export function buildPayload(draft: Draft, consent: boolean, honeypot: string) {
  const answers: Record<string, unknown> = {};
  for (const q of QUESTIONS) {
    const a = draft.answers[q.id];
    if (q.kind === 'three') answers[q.id] = { items: (a?.items ?? []).map((s) => s.trim()).filter(Boolean) };
    else if (q.kind === 'choice') answers[q.id] = { choice: a?.choice ?? '', text: (a?.text ?? '').trim() };
    else answers[q.id] = { text: (a?.text ?? '').trim() };
  }
  const i = draft.identity;
  return {
    client_ref: draft.clientRef,
    started_at: draft.startedAt,
    consent,
    website: honeypot,
    identity: {
      business_name: i.businessName.trim(),
      responsible_name: i.responsibleName.trim(),
      role: i.role,
      city: i.city.trim(),
      contact: i.contact.trim(),
      daily_volume: i.dailyVolume,
    },
    answers,
  };
}

export async function submitDiagnostic(draft: Draft, consent: boolean, honeypot: string): Promise<Receipt> {
  const result = await request<{ protocol?: string; submitted_at?: string } | null>('/rest/v1/rpc/submit_diagnostic', {
    method: 'POST',
    body: { payload: buildPayload(draft, consent, honeypot) },
  });
  if (!result?.protocol || !result.submitted_at) {
    throw new ApiError('server', 'O banco não confirmou o recebimento. Tente novamente.');
  }
  return { protocol: result.protocol, submittedAt: result.submitted_at, businessName: draft.identity.businessName.trim() };
}
