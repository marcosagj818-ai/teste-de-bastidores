/** Orquestra a jornada: rascunho, navegação entre etapas, validação e envio. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { QUESTIONS } from '../content/questions';
import { clearDraft, emptyDraft, hasContent, loadDraft, loadReceipt, saveDraft, saveReceipt } from '../lib/draft';
import { download, formatDateTime, slug } from '../lib/download';
import { ApiError } from '../lib/http';
import { goBack, navigate } from '../lib/router';
import { submitDiagnostic } from '../lib/submit';
import { answerText, firstIncomplete, identityComplete } from '../lib/validation';
import type { Draft, Receipt } from '../lib/types';
import { DoneStep } from './DoneStep';
import { IdentifyStep } from './IdentifyStep';
import { Opening } from './Opening';
import { Progress } from './Progress';
import { QuestionStep } from './QuestionStep';
import { ReviewStep, type SendState } from './ReviewStep';
import { Brand, Button, SaveStatus, Swap } from './ui';
import { parseStep, stepOrder } from './steps';

function copyAsText(draft: Draft, receipt?: Receipt): string {
  const i = draft.identity;
  const head = [
    'Diagnóstico de operação',
    `Lava-jato: ${i.businessName}`,
    `Respondido por: ${i.responsibleName}`,
    `Início: ${formatDateTime(draft.startedAt)}`,
    receipt ? `Protocolo: ${receipt.protocol}` : 'Ainda não enviado',
  ];
  const body = QUESTIONS.map((q) => `${q.number}. ${q.text}\n${answerText(q, draft.answers[q.id]) || '(sem resposta)'}`);
  return `${head.join('\n')}\n\n${body.join('\n\n')}\n`;
}

const saveCopy = (draft: Draft, receipt?: Receipt) =>
  download(`diagnostico-${slug(draft.identity.businessName)}.txt`, copyAsText(draft, receipt), 'text/plain');

export function Experience({ route }: { route: string }) {
  const [draft, setDraft] = useState<Draft>(() => loadDraft() ?? emptyDraft());
  const [save, setSave] = useState<{ state: 'idle' | 'saved' | 'failed'; tick: number }>({ state: 'idle', tick: 0 });
  const [consent, setConsent] = useState(false);
  const [send, setSend] = useState<SendState>({ status: 'idle' });
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const sentDraft = useRef<Draft | null>(null);
  const dirty = useRef(false);
  const latest = useRef(draft);
  latest.current = draft;
  const editing = useRef(false);
  const sending = useRef(false);

  const [area, rawStep] = route.split('/');
  const inFlow = area === 'diagnostico';
  const step = parseStep(rawStep);
  const reachable = identityComplete(draft.identity) ? firstIncomplete(draft.answers) : -1;

  // Ninguém pula etapas pelo endereço: leva à primeira pendência.
  let allowed = step;
  if (step !== 'identificacao') {
    if (reachable < 0) allowed = 'identificacao';
    else if (step === 'revisao') allowed = reachable === QUESTIONS.length ? 'revisao' : String(reachable + 1);
    else if (Number(step) - 1 > reachable) allowed = String(reachable + 1);
  }
  useEffect(() => {
    if (inFlow && (allowed !== rawStep)) navigate(`diagnostico/${allowed}`, true);
  }, [inFlow, allowed, rawStep]);

  const order = stepOrder(allowed);
  const previousOrder = useRef(order);
  const direction = useRef<1 | -1>(1);
  if (order !== previousOrder.current) {
    direction.current = order > previousOrder.current ? 1 : -1;
    previousOrder.current = order;
  }
  if (allowed === 'revisao') editing.current = false;

  const update = useCallback((change: (d: Draft) => Draft) => {
    dirty.current = true;
    setSend((s) => (s.status === 'error' ? { status: 'idle' } : s));
    setDraft((d) => ({ ...change(d), updatedAt: new Date().toISOString() }));
  }, []);

  const persist = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    const ok = saveDraft(latest.current);
    setSave((s) => ({ state: ok ? 'saved' : 'failed', tick: s.tick + 1 }));
  }, []);

  useEffect(() => {
    const timer = setTimeout(persist, 450);
    return () => clearTimeout(timer);
  }, [draft, persist]);

  useEffect(() => {
    // grava na hora se a pessoa fechar ou trocar de aplicativo
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', persist);
    return () => {
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', persist);
      persist();
    };
  }, [persist]);

  useEffect(() => {
    // acompanha o teclado virtual para as ações continuarem visíveis
    const viewport = window.visualViewport;
    if (!viewport) return;
    const apply = () => document.documentElement.style.setProperty('--vvh', `${Math.round(viewport.height * viewport.scale)}px`);
    apply();
    viewport.addEventListener('resize', apply);
    return () => viewport.removeEventListener('resize', apply);
  }, []);

  const focusStep = useCallback((el: HTMLDivElement) => {
    const fine = window.matchMedia('(pointer: fine)').matches;
    const input = el.querySelector<HTMLElement>('[data-autofocus], [data-autofocus-within] textarea');
    (fine && input ? input : el.querySelector<HTMLElement>('[data-heading]'))?.focus({ preventScroll: true });
  }, []);

  const go = (next: string) => navigate(`diagnostico/${next}`);

  async function submit(honeypot: string) {
    if (sending.current) return;
    if (!consent) {
      setSend({ status: 'error', message: 'Marque a autorização acima para poder enviar.' });
      return;
    }
    sending.current = true;
    setSend({ status: 'sending' });
    const snapshot = latest.current;
    try {
      const result = await submitDiagnostic(snapshot, consent, honeypot);
      sentDraft.current = snapshot;
      saveReceipt(result);
      dirty.current = false;
      clearDraft();
      setReceipt(result);
      setConsent(false);
      setSend({ status: 'idle' });
      setSave({ state: 'idle', tick: 0 });
      navigate('enviado', true);
      setDraft(emptyDraft());
    } catch (error) {
      setSend({ status: 'error', message: error instanceof ApiError ? error.message : 'Não foi possível enviar. Tente de novo.' });
    } finally {
      sending.current = false;
    }
  }

  if (area === 'enviado') {
    const shownReceipt = receipt ?? loadReceipt();
    if (shownReceipt) {
      const copy = sentDraft.current;
      return (
        <DoneStep
          receipt={shownReceipt}
          onHome={() => navigate('')}
          onDownload={copy ? () => saveCopy(copy, shownReceipt) : undefined}
        />
      );
    }
  }

  if (!inFlow) {
    return (
      <Opening
        resume={hasContent(draft) ? draft : null}
        onStart={() => go('identificacao')}
        onResume={() => go(reachable < 0 ? 'identificacao' : reachable >= QUESTIONS.length ? 'revisao' : String(reachable + 1))}
        onRestart={() => {
          clearDraft();
          dirty.current = false;
          setDraft(emptyDraft());
          setConsent(false);
          setSave({ state: 'idle', tick: 0 });
          go('identificacao');
        }}
      />
    );
  }

  const number = Number(allowed);
  const question = QUESTIONS[number - 1];
  const next = () => {
    if (editing.current) return go('revisao');
    if (allowed === 'identificacao') return go('1');
    return go(number >= QUESTIONS.length ? 'revisao' : String(number + 1));
  };
  const back = () => {
    if (editing.current) return go('revisao');
    if (allowed === 'identificacao') return goBack('');
    if (allowed === 'revisao') return goBack(`diagnostico/${QUESTIONS.length}`);
    return goBack(number === 1 ? 'diagnostico/identificacao' : `diagnostico/${number - 1}`);
  };

  const primary =
    allowed === 'revisao'
      ? send.status === 'sending' ? 'Enviando…' : 'Enviar diagnóstico'
      : editing.current ? 'Salvar e voltar à revisão'
      : allowed === 'identificacao' ? 'Ir para as perguntas'
      : number === QUESTIONS.length ? 'Revisar respostas'
      : 'Avançar';

  return (
    <main className="flow">
      <header className="topbar">
        <Brand onClick={() => navigate('')} />
        <SaveStatus state={save.state} tick={save.tick} />
      </header>

      <div className="flow__progress">
        <Progress
          answers={draft.answers}
          current={question ? number - 1 : -1}
          reachable={reachable}
          onSelect={(i) => go(String(i + 1))}
        />
      </div>

      <div className="flow__body">
        <Swap id={allowed} direction={direction.current} onShown={focusStep}>
          {allowed === 'identificacao' && (
            <IdentifyStep
              identity={draft.identity}
              onChange={(patch) => update((d) => ({ ...d, identity: { ...d.identity, ...patch } }))}
              onNext={next}
            />
          )}
          {question && (
            <QuestionStep
              question={question}
              answer={draft.answers[question.id]}
              onChange={(answer) => update((d) => ({ ...d, answers: { ...d.answers, [question.id]: answer } }))}
              onNext={next}
            />
          )}
          {allowed === 'revisao' && (
            <ReviewStep
              draft={draft}
              consent={consent}
              onConsent={(value) => {
                setConsent(value);
                setSend({ status: 'idle' });
              }}
              send={send}
              onEdit={(target) => {
                editing.current = true;
                go(target);
              }}
              onSubmit={submit}
              onDownload={() => saveCopy(draft)}
            />
          )}
        </Swap>
      </div>

      <footer className="flow__actions">
        <Button variant="ghost" onClick={back} disabled={send.status === 'sending'}>
          Voltar
        </Button>
        <Button type="submit" form="step-form" busy={send.status === 'sending'} disabled={send.status === 'sending'}>
          {primary}
        </Button>
        {question && <span className="flow__keys">Ctrl + Enter também avança</span>}
      </footer>
    </main>
  );
}
