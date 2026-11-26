import type { FormEvent } from 'react';
import { QUESTIONS } from '../content/questions';
import { answerText } from '../lib/validation';
import type { Draft } from '../lib/types';
import { Button } from './ui';

export interface SendState {
  status: 'idle' | 'sending' | 'error';
  message?: string;
}

export function ReviewStep({
  draft, consent, onConsent, send, onEdit, onSubmit, onDownload,
}: {
  draft: Draft;
  consent: boolean;
  onConsent: (value: boolean) => void;
  send: SendState;
  onEdit: (step: string) => void;
  onSubmit: (honeypot: string) => void;
  onDownload: () => void;
}) {
  const { identity } = draft;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(String(new FormData(event.currentTarget).get('website') ?? ''));
  }

  return (
    <form id="step-form" className="step step--review" onSubmit={submit} noValidate>
      <h1 className="step__title" tabIndex={-1} data-heading>
        Confira antes de enviar
      </h1>
      <p className="step__hint">Toque em editar para mudar qualquer resposta.</p>

      <ol className="review">
        <li>
          <div>
            <h2>{identity.businessName}</h2>
            <p>{[identity.responsibleName, identity.role, identity.city, identity.contact].filter(Boolean).join(', ')}</p>
            {identity.dailyVolume && <p>Veículos por dia: {identity.dailyVolume.toLowerCase()}</p>}
          </div>
          <Button variant="text" onClick={() => onEdit('identificacao')} aria-label="Editar identificação">
            Editar
          </Button>
        </li>
        {QUESTIONS.map((q) => (
          <li key={q.id}>
            <div>
              <h2>
                {q.number}. {q.text}
              </h2>
              <p>{answerText(q, draft.answers[q.id])}</p>
            </div>
            <Button variant="text" onClick={() => onEdit(String(q.number))} aria-label={`Editar resposta ${q.number}`}>
              Editar
            </Button>
          </li>
        ))}
      </ol>

      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => onConsent(e.target.checked)} />
        <span>
          Autorizo a equipe a guardar e analisar estas respostas e meus dados de contato para este diagnóstico. Posso pedir a
          exclusão quando quiser.
        </span>
      </label>

      {/* armadilha para robôs: pessoas não veem nem preenchem */}
      <div className="trap" aria-hidden="true">
        <label>
          Site
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {send.status === 'error' && (
        <div className="sendError" role="alert">
          <p>{send.message}</p>
          <p>Suas respostas continuam salvas neste aparelho.</p>
          <Button variant="text" onClick={onDownload}>
            Baixar uma cópia
          </Button>
        </div>
      )}
    </form>
  );
}
