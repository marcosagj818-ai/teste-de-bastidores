import { formatDateTime } from '../lib/download';
import type { Receipt } from '../lib/types';
import { Brand, Button } from './ui';

export function DoneStep({ receipt, onHome, onDownload }: { receipt: Receipt; onHome: () => void; onDownload?: () => void }) {
  return (
    <main className="opening opening--done">
      <header className="topbar">
        <Brand onClick={onHome} />
      </header>
      <div className="opening__copy">
        <h1 className="opening__title" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>
          Diagnóstico enviado.
        </h1>
        <p className="opening__lead">
          As respostas de {receipt.businessName} chegaram à nossa equipe. Obrigado por abrir os bastidores.
        </p>
        <dl className="receipt">
          <div>
            <dt>Protocolo</dt>
            <dd data-testid="protocol">{receipt.protocol}</dd>
          </div>
          <div>
            <dt>Recebido em</dt>
            <dd>{formatDateTime(receipt.submittedAt)}</dd>
          </div>
        </dl>
        <div className="opening__actions">
          {onDownload && <Button onClick={onDownload}>Baixar minhas respostas</Button>}
          <Button variant="text" onClick={onHome}>
            Voltar ao início
          </Button>
        </div>
      </div>
    </main>
  );
}
