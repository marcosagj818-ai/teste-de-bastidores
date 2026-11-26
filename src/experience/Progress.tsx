/** Dez trechos de um tubo de luz: acesos quando respondidos, clicáveis para revisitar. */
import { QUESTIONS } from '../content/questions';
import { validateAnswer } from '../lib/validation';
import type { Answers } from '../lib/types';

export function Progress({
  answers, current, reachable, onSelect,
}: { answers: Answers; current: number; reachable: number; onSelect: (index: number) => void }) {
  return (
    <nav className="progress" aria-label="Perguntas do diagnóstico">
      <ol>
        {QUESTIONS.map((q, i) => {
          const done = validateAnswer(q, answers[q.id]) === null;
          return (
            <li key={q.id}>
              <button
                type="button"
                data-done={done || undefined}
                aria-current={i === current ? 'step' : undefined}
                disabled={i > reachable}
                onClick={() => onSelect(i)}
                aria-label={`Pergunta ${q.number}: ${q.short}${done ? ', respondida' : ''}`}
                title={q.short}
              >
                <span />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
