import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { LIMITS, type Question } from '../content/questions';
import { validateAnswer } from '../lib/validation';
import type { Answer } from '../lib/types';
import { Choices, TextArea } from './fields';

const ORDINAL = ['Primeiro problema', 'Segundo problema', 'Terceiro problema'];

export function QuestionStep({
  question, answer, onChange, onNext,
}: { question: Question; answer: Answer | undefined; onChange: (answer: Answer) => void; onNext: () => void }) {
  const [tried, setTried] = useState(false);
  const error = tried ? validateAnswer(question, answer) : null;
  const titleId = `${question.id}-titulo`;
  const hintId = `${question.id}-dica`;
  const errorId = `${question.id}-erro`;
  const describedBy = error ? `${hintId} ${errorId}` : hintId;
  const detail = answer?.choice ? question.detail?.[answer.choice] : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (validateAnswer(question, answer) === null) onNext();
    else (event.currentTarget.querySelector('textarea, input') as HTMLElement | null)?.focus();
  }

  function shortcut(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  }

  return (
    <form id="step-form" className="step" onSubmit={submit} onKeyDown={shortcut} noValidate>
      <p className="step__number" aria-label={`Pergunta ${question.number} de 10`}>
        <strong>{question.number}</strong>
        <span>de 10</span>
      </p>
      <h1 className="step__title step__title--question" id={titleId} tabIndex={-1} data-heading>
        {question.text}
      </h1>
      <p className="step__hint" id={hintId}>
        {question.hint}
      </p>

      {question.kind === 'text' && (
        <div data-autofocus-within>
          <TextArea
            id={question.id} labelledBy={titleId} describedBy={describedBy} invalid={!!error}
            placeholder={question.placeholder} value={answer?.text ?? ''}
            onChange={(text) => onChange({ text })}
          />
        </div>
      )}

      {question.kind === 'choice' && (
        <>
          <Choices
            name={question.id} legend="Sua situação" hideLegend options={question.choices!}
            value={answer?.choice ?? ''} onChange={(choice) => onChange({ ...answer, choice })}
          />
          {detail && (
            <div className="reveal">
              <TextArea
                id={question.id} label={detail.label} describedBy={describedBy}
                invalid={!!error} value={answer?.text ?? ''}
                onChange={(text) => onChange({ ...answer, text })}
              />
            </div>
          )}
        </>
      )}

      {question.kind === 'three' && (
        <ol className="three">
          {ORDINAL.map((label, i) => (
            <li key={label}>
              <span className="three__index" aria-hidden="true">{i + 1}</span>
              <div className="field" data-invalid={(i === 0 && !!error) || undefined}>
                <input
                  aria-label={label}
                  aria-describedby={describedBy}
                  maxLength={LIMITS.item}
                  placeholder={label}
                  enterKeyHint={i === 2 ? 'done' : 'next'}
                  data-autofocus={i === 0 || undefined}
                  value={answer?.items?.[i] ?? ''}
                  onChange={(e) => {
                    const items = [0, 1, 2].map((k) => (k === i ? e.target.value : answer?.items?.[k] ?? ''));
                    onChange({ items });
                  }}
                />
                <span className="field__line" />
              </div>
            </li>
          ))}
        </ol>
      )}

      {error && (
        <p className="error" id={errorId} role="alert">
          {error}
        </p>
      )}
      {question.number === 1 && <p className="dictation">No celular, o microfone do teclado permite responder falando.</p>}
    </form>
  );
}
