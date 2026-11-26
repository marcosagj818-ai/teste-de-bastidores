import { QUESTIONS } from '../content/questions';
import type { Stage } from '../scene/shots';

/** 'identificacao' | '1'..'10' | 'revisao' */
export function parseStep(raw: string | undefined): string {
  if (raw === 'revisao') return raw;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= QUESTIONS.length ? String(n) : 'identificacao';
}

export const stepOrder = (step: string) =>
  step === 'identificacao' ? 0 : step === 'revisao' ? QUESTIONS.length + 1 : Number(step);

export function stageForRoute(route: string): Stage {
  const [area, raw] = route.split('/');
  if (area === 'enviado') return { kind: 'done' };
  if (area !== 'diagnostico') return { kind: 'opening' };
  const step = parseStep(raw);
  if (step === 'identificacao') return { kind: 'identify' };
  if (step === 'revisao') return { kind: 'review' };
  return { kind: 'question', index: Number(step) - 1 };
}
