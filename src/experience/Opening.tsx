import { useState } from 'react';
import { readConfig } from '../lib/config';
import { answeredCount } from '../lib/validation';
import type { Draft } from '../lib/types';
import { Brand, Button } from './ui';

export function Opening({
  resume, onStart, onResume, onRestart,
}: { resume: Draft | null; onStart: () => void; onResume: () => void; onRestart: () => void }) {
  const configured = readConfig().ok;
  const [confirming, setConfirming] = useState(false);
  const count = resume ? answeredCount(resume.answers) : 0;

  return (
    <main className="opening">
      <header className="topbar">
        <Brand />
        <span className="topbar__note">Diagnóstico de operação para lava-jatos</span>
      </header>

      <div className="opening__copy">
        <h1 className="opening__title">Vamos entender o que acontece nos bastidores do seu lava-jato.</h1>
        <p className="opening__lead">
          Queremos conhecer sua operação, entender seus desafios e descobrir onde podemos melhorar seu dia a dia.
        </p>
        <div className="opening__actions">
          {resume ? (
            <>
              <Button onClick={onResume}>Continuar diagnóstico</Button>
              <Button
                variant="text"
                onClick={() => (confirming ? onRestart() : setConfirming(true))}
                onBlur={() => setConfirming(false)}
              >
                {confirming ? 'Apagar respostas e recomeçar?' : 'Começar do zero'}
              </Button>
            </>
          ) : (
            <Button onClick={onStart}>Começar diagnóstico</Button>
          )}
        </div>
        <p className="opening__meta">
          {resume
            ? `Você parou com ${count} de 10 perguntas respondidas${resume.identity.businessName ? `, em ${resume.identity.businessName}` : ''}.`
            : 'São 10 perguntas, cerca de 10 minutos. Dá para parar e continuar depois neste aparelho.'}
        </p>
        {!configured && (
          <p className="notice">
            Envio ainda não configurado: por enquanto, as respostas ficam somente neste aparelho.
          </p>
        )}
      </div>
    </main>
  );
}
