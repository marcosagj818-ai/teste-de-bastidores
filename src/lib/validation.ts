/** Regras de preenchimento. O banco repete todas elas (supabase/schema.sql). */
import { LIMITS, QUESTIONS, type Question } from '../content/questions';
import type { Answer, Answers, Identity } from './types';

const filled = (value: string | undefined, min: number) => (value ?? '').trim().length >= min;

export function validateIdentity(identity: Identity): Partial<Record<keyof Identity, string>> {
  const errors: Partial<Record<keyof Identity, string>> = {};
  if (!filled(identity.businessName, 2)) errors.businessName = 'Escreva o nome do lava-jato.';
  if (!filled(identity.responsibleName, 2)) errors.responsibleName = 'Escreva o nome de quem está respondendo.';
  const digits = identity.contact.replace(/\D/g, '');
  if (identity.contact.trim() && (digits.length < 10 || digits.length > 13)) {
    errors.contact = 'Informe o número com DDD, ou deixe em branco.';
  }
  return errors;
}

export function validateAnswer(question: Question, answer: Answer | undefined): string | null {
  if (question.kind === 'three') {
    return filled(answer?.items?.[0], LIMITS.minText) ? null : 'Escreva pelo menos o primeiro problema.';
  }
  if (question.kind === 'choice') {
    const choice = answer?.choice;
    if (!choice || !question.choices?.some((c) => c.value === choice)) return 'Escolha uma das opções para continuar.';
    if (question.detail?.[choice]?.required && !filled(answer?.text, LIMITS.minText)) {
      return 'Escreva algumas palavras no campo abaixo da opção.';
    }
    return null;
  }
  return filled(answer?.text, LIMITS.minText)
    ? null
    : 'Escreva algumas palavras para avançar. Se não se aplica, diga isso.';
}

export const identityComplete = (identity: Identity) => Object.keys(validateIdentity(identity)).length === 0;

/** Índice (0..9) da primeira pergunta incompleta, ou 10 se todas estão respondidas. */
export function firstIncomplete(answers: Answers): number {
  const index = QUESTIONS.findIndex((q) => validateAnswer(q, answers[q.id]) !== null);
  return index === -1 ? QUESTIONS.length : index;
}

export function answeredCount(answers: Answers): number {
  return QUESTIONS.filter((q) => validateAnswer(q, answers[q.id]) === null).length;
}

/** Resposta em texto corrido, para revisão, consulta e exportação. */
export function answerText(question: Question, answer: Answer | undefined): string {
  if (!answer) return '';
  if (question.kind === 'three') {
    return (answer.items ?? []).map((s) => s.trim()).filter(Boolean).map((s, i) => `${i + 1}. ${s}`).join('\n');
  }
  const text = (answer.text ?? '').trim();
  if (question.kind === 'choice') {
    const label = question.choices?.find((c) => c.value === answer.choice)?.label ?? '';
    return [label, text].filter(Boolean).join('\n');
  }
  return text;
}
