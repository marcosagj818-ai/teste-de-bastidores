import { useState, type FormEvent } from 'react';
import { QUESTIONS, type Question } from '../content/questions';
import * as api from '../lib/adminApi';
import { BUCKETS, recurringTerms, scopeMarkdown, themeStats, toCsv } from '../lib/analysis';
import { download, formatDate, formatDateTime } from '../lib/download';
import { navigate } from '../lib/router';
import { answerText } from '../lib/validation';
import type { DiagnosticRow, PainRow, ThemeRow } from '../lib/types';
import { Button } from '../experience/ui';

export interface Data { diagnostics: DiagnosticRow[]; themes: ThemeRow[]; pains: PainRow[] }
export type Run = (action: () => Promise<unknown>) => Promise<boolean>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function List({ data }: { data: Data }) {
  const [search, setSearch] = useState('');
  const [pending, setPending] = useState(false);
  const term = search.trim().toLowerCase();
  const rows = data.diagnostics.filter(
    (d) => (!pending || !d.reviewed) && `${d.business_name} ${d.responsible_name} ${d.city} ${d.protocol}`.toLowerCase().includes(term),
  );

  return (
    <>
      <div className="head">
        <h1>Diagnósticos</h1>
        <p>{plural(data.diagnostics.length, 'recebido', 'recebidos')}, {data.diagnostics.filter((d) => !d.reviewed).length} por analisar</p>
      </div>
      <div className="filters">
        <input type="search" aria-label="Buscar" placeholder="Buscar por nome, cidade ou protocolo" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label><input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> Só por analisar</label>
      </div>
      {rows.length === 0 ? (
        <p className="empty">
          {data.diagnostics.length ? 'Nada encontrado com esse filtro.' : 'Nenhum diagnóstico ainda. Envie o endereço do formulário para um lava-jato.'}
        </p>
      ) : (
        <ul className="ledger">
          {rows.map((d) => (
            <li key={d.id}>
              <a href={`#/admin/d/${d.id}`}>
                <span className="ledger__name">{d.business_name}</span>
                <span>{[d.responsible_name, d.city].filter(Boolean).join(', ')}</span>
                <span>{formatDate(d.submitted_at)}</span>
                <span>{plural(data.pains.filter((p) => p.diagnostic_id === d.id).length, 'problema marcado', 'problemas marcados')}</span>
                <span className={d.reviewed ? 'status' : 'status status--new'}>{d.reviewed ? 'Analisado' : 'Por analisar'}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Cria o tema se o nome ainda não existir e devolve o id. */
async function themeId(name: string, themes: ThemeRow[]): Promise<string | null> {
  const clean = name.trim();
  if (!clean) return null;
  const found = themes.find((t) => t.name.trim().toLowerCase() === clean.toLowerCase());
  return found ? found.id : (await api.insert<ThemeRow>('themes', { name: clean })).id;
}

function MarkForm({
  initial, onSave, onCancel, themes,
}: { initial: string; themes: ThemeRow[]; onCancel: () => void; onSave: (v: { excerpt: string; theme: string; important: boolean }) => Promise<void> }) {
  const [excerpt, setExcerpt] = useState(initial);
  const [theme, setTheme] = useState('');
  const [important, setImportant] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!excerpt.trim() || busy) return;
    setBusy(true);
    await onSave({ excerpt: excerpt.trim(), theme, important });
    setBusy(false);
  }
  return (
    <form className="mark" onSubmit={submit}>
      <label>Trecho<textarea rows={2} maxLength={4000} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} autoFocus /></label>
      <label>Dor (escolha ou escreva uma nova)
        <input list="temas" maxLength={80} minLength={2} value={theme} onChange={(e) => setTheme(e.target.value)} />
      </label>
      <datalist id="temas">{themes.map((t) => <option key={t.id} value={t.name} />)}</datalist>
      <label className="check"><input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} /> Problema importante</label>
      <div className="row">
        <Button type="submit" busy={busy} disabled={busy || !excerpt.trim()}>Salvar problema</Button>
        <Button variant="text" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}

function PainItem({ pain, data, run, source }: { pain: PainRow; data: Data; run: Run; source: string }) {
  return (
    <li className="pain" data-important={pain.important || undefined}>
      <blockquote>{pain.excerpt}</blockquote>
      <p>{source}</p>
      <div className="row">
        <select
          aria-label="Dor deste trecho" value={pain.theme_id ?? ''}
          onChange={(e) => void run(() => api.update('pains', pain.id, { theme_id: e.target.value || null }))}
        >
          <option value="">Sem dor definida</option>
          {data.themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button type="button" className="toggle" aria-pressed={pain.important} onClick={() => void run(() => api.update('pains', pain.id, { important: !pain.important }))}>
          Importante
        </button>
        <Button variant="text" onClick={() => void run(() => api.remove('pains', pain.id))}>Remover</Button>
      </div>
    </li>
  );
}

export function Detail({ id, data, run }: { id: string; data: Data; run: Run }) {
  const d = data.diagnostics.find((x) => x.id === id);
  const [marking, setMarking] = useState<{ question: number; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  if (!d) return <p className="empty">Diagnóstico não encontrado. <a href="#/admin">Voltar à lista</a></p>;
  const pains = data.pains.filter((p) => p.diagnostic_id === d.id);

  // se a pessoa selecionou um pedaço da resposta, é ele que vai para o formulário
  const mark = (q: Question) => {
    const box = document.getElementById(`resposta-${q.id}`);
    const selection = window.getSelection();
    const picked = selection && selection.anchorNode && box?.contains(selection.anchorNode) && box.contains(selection.focusNode) ? selection.toString().trim() : '';
    setMarking({ question: q.number, text: picked || (d.answers[q.id]?.text ?? answerText(q, d.answers[q.id])) });
  };

  return (
    <>
      <a className="backlink" href="#/admin">Voltar aos diagnósticos</a>
      <div className="head">
        <h1>{d.business_name}</h1>
        <p>{[d.responsible_name, d.role, d.city, d.contact, d.daily_volume && `veículos por dia: ${d.daily_volume.toLowerCase()}`].filter(Boolean).join(', ')}</p>
        <p>Protocolo {d.protocol}. Entrevista iniciada em {formatDateTime(d.started_at)} e enviada em {formatDateTime(d.submitted_at)}.</p>
        <div className="row">
          <Button variant="ghost" onClick={() => void run(() => api.update('diagnostics', d.id, { reviewed: !d.reviewed }))}>
            {d.reviewed ? 'Desmarcar como analisado' : 'Marcar como analisado'}
          </Button>
          <Button
            variant="text" onBlur={() => setConfirming(false)}
            onClick={async () => {
              if (!confirming) return setConfirming(true);
              if (await run(() => api.remove('diagnostics', d.id))) navigate('admin', true);
            }}
          >
            {confirming ? 'Confirmar: apagar para sempre?' : 'Excluir diagnóstico'}
          </Button>
        </div>
      </div>

      <div className="detail">
        <ol className="transcript">
          {QUESTIONS.map((q) => (
            <li key={q.id}>
              <h2>{q.number}. {q.text}</h2>
              <p id={`resposta-${q.id}`} className="quote">{answerText(q, d.answers[q.id])}</p>
              {q.kind === 'three' ? (
                <div className="row">
                  {(d.answers[q.id]?.items ?? []).map((item, i) => (
                    <Button key={i} variant="text" onClick={() => setMarking({ question: q.number, text: item })}>Marcar o {i + 1}º</Button>
                  ))}
                </div>
              ) : (
                <Button variant="text" onMouseDown={(e) => e.preventDefault()} onClick={() => mark(q)}>Marcar problema</Button>
              )}
              {marking?.question === q.number && (
                <MarkForm
                  key={marking.text} initial={marking.text} themes={data.themes} onCancel={() => setMarking(null)}
                  onSave={async (v) => {
                    const ok = await run(async () =>
                      api.insert('pains', { diagnostic_id: d.id, question: q.number, excerpt: v.excerpt, important: v.important, theme_id: await themeId(v.theme, data.themes) }));
                    if (ok) setMarking(null);
                  }}
                />
              )}
            </li>
          ))}
        </ol>
        <aside>
          <h2>Problemas marcados ({pains.length})</h2>
          {pains.length === 0 && <p className="empty">Selecione um trecho de uma resposta e use Marcar problema.</p>}
          <ul>{pains.map((p) => <PainItem key={p.id} pain={p} data={data} run={run} source={`Pergunta ${p.question}`} />)}</ul>
          <label className="notes">Anotações da equipe
            <textarea
              rows={4} maxLength={4000} defaultValue={d.team_notes}
              onBlur={(e) => { if (e.target.value !== d.team_notes) void run(() => api.update('diagnostics', d.id, { team_notes: e.target.value })); }}
            />
          </label>
        </aside>
      </div>
    </>
  );
}

export function Compare({ data }: { data: Data }) {
  const [index, setIndex] = useState(1);
  const q = QUESTIONS[index]!;
  const total = data.diagnostics.length;
  return (
    <>
      <div className="head"><h1>Comparar respostas</h1><p>A mesma pergunta, lado a lado entre os lava-jatos.</p></div>
      <div className="numbers" role="group" aria-label="Pergunta">
        {QUESTIONS.map((item, i) => (
          <button key={item.id} type="button" aria-pressed={i === index} title={item.short} onClick={() => setIndex(i)}>{item.number}</button>
        ))}
      </div>
      <h2 className="compare__q">{q.text}</h2>
      {q.choices && total > 0 && (
        <ul className="bars">
          {q.choices.map((c) => {
            const n = data.diagnostics.filter((d) => d.answers[q.id]?.choice === c.value).length;
            return (
              <li key={c.value}>
                <span>{c.label}</span><span className="bar"><i style={{ width: `${(n / total) * 100}%` }} /></span><span>{n} de {total}</span>
              </li>
            );
          })}
        </ul>
      )}
      {total === 0 && <p className="empty">Ainda não há respostas para comparar.</p>}
      <ul className="compare">
        {data.diagnostics.map((d) => (
          <li key={d.id}><a href={`#/admin/d/${d.id}`}>{d.business_name}</a><p>{answerText(q, d.answers[q.id])}</p></li>
        ))}
      </ul>
    </>
  );
}

export function Pains({ data, run }: { data: Data; run: Run }) {
  const stats = themeStats(data.themes, data.pains);
  const terms = recurringTerms(data.diagnostics);
  const total = data.diagnostics.length;
  const name = (id: string) => data.diagnostics.find((d) => d.id === id)?.business_name ?? '?';
  const loose = data.pains.filter((p) => !p.theme_id);
  const columns = data.diagnostics.slice(0, 12);

  return (
    <>
      <div className="head"><h1>Dores recorrentes</h1><p>Ordenadas por quantos lava-jatos relataram cada uma.</p></div>
      {stats.length === 0 && <p className="empty">Abra um diagnóstico e marque os problemas: eles se agrupam aqui.</p>}
      <ul className="themes">
        {stats.map((s) => (
          <li key={s.theme.id}>
            <details>
              <summary>
                <span className="themes__name">{s.theme.name}</span>
                <span className="bar"><i style={{ width: `${total ? (s.businesses / total) * 100 : 0}%` }} /></span>
                <span>{s.businesses} de {total}</span>
                <span className="amber">{s.important > 0 && plural(s.important, 'importante', 'importantes')}</span>
              </summary>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = String(new FormData(e.currentTarget).get('nome') ?? '').trim();
                  if (value.length >= 2) void run(() => api.update('themes', s.theme.id, { name: value }));
                }}
              >
                <input name="nome" aria-label="Nome da dor" defaultValue={s.theme.name} maxLength={80} />
                <Button type="submit" variant="text">Renomear</Button>
                <Button variant="text" onClick={() => void run(() => api.remove('themes', s.theme.id))}>Excluir dor (mantém os trechos)</Button>
              </form>
              <ul>{s.pains.map((p) => <PainItem key={p.id} pain={p} data={data} run={run} source={`${name(p.diagnostic_id)}, pergunta ${p.question}`} />)}</ul>
            </details>
          </li>
        ))}
      </ul>

      {loose.length > 0 && (
        <section>
          <h2>Trechos sem dor definida ({loose.length})</h2>
          <ul>{loose.map((p) => <PainItem key={p.id} pain={p} data={data} run={run} source={`${name(p.diagnostic_id)}, pergunta ${p.question}`} />)}</ul>
        </section>
      )}

      {stats.length > 0 && columns.length > 0 && (
        <section>
          <h2>Mapa de recorrência</h2>
          <p className="legend"><i className="dot" /> relatada <i className="dot dot--important" /> marcada como importante{data.diagnostics.length > 12 && '. Mostrando os 12 mais recentes'}</p>
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">Dor</th>{columns.map((d) => <th key={d.id} scope="col">{d.business_name}</th>)}</tr></thead>
              <tbody>
                {stats.map((s) => (
                  <tr key={s.theme.id}>
                    <th scope="row">{s.theme.name}</th>
                    {columns.map((d) => {
                      const own = s.pains.filter((p) => p.diagnostic_id === d.id);
                      const strong = own.some((p) => p.important);
                      return (
                        <td key={d.id}>
                          {own.length > 0 && <i className={strong ? 'dot dot--important' : 'dot'} />}
                          <span className="sr-only">{own.length ? (strong ? 'importante' : 'relatada') : 'não relatada'}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {terms.length > 0 && (
        <section>
          <h2>Assuntos que se repetem no texto</h2>
          <p className="empty">Pista automática por palavras-chave. Leia os trechos antes de concluir.</p>
          <ul className="themes">
            {terms.map((t) => (
              <li key={t.name}>
                <details>
                  <summary>
                    <span className="themes__name">{t.name}</span>
                    <span className="bar"><i style={{ width: `${(t.businesses / total) * 100}%` }} /></span>
                    <span>{t.businesses} de {total}</span>
                  </summary>
                  <ul>
                    {t.hits.slice(0, 30).map((h, i) => (
                      <li key={i} className="pain">
                        <blockquote>{h.excerpt}</blockquote>
                        <p><a href={`#/admin/d/${h.diagnosticId}`}>{name(h.diagnosticId)}</a>, pergunta {h.question}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function Scope({ data, run }: { data: Data; run: Run }) {
  const stats = themeStats(data.themes, data.pains);
  return (
    <>
      <div className="head">
        <h1>Escopo do sistema</h1>
        <p>Decida o que entra primeiro, a partir das dores marcadas.</p>
        <div className="row">
          <Button onClick={() => download('escopo.md', scopeMarkdown(data.diagnostics, data.themes, data.pains), 'text/markdown')}>Baixar documento de escopo</Button>
          <Button variant="ghost" onClick={() => download('respostas.csv', toCsv(data.diagnostics), 'text/csv')}>Respostas (CSV)</Button>
          <Button variant="ghost" onClick={() => download('dados.json', JSON.stringify(data, null, 2), 'application/json')}>Tudo (JSON)</Button>
        </div>
      </div>
      {stats.length === 0 && <p className="empty">Marque problemas nos diagnósticos para montar o escopo.</p>}
      {BUCKETS.map((bucket) => {
        const items = stats.filter((s) => s.theme.bucket === bucket.id);
        if (!items.length) return null;
        return (
          <section key={bucket.id} className="bucket" data-bucket={bucket.id}>
            <h2>{bucket.label}</h2>
            <ul>
              {items.map((s) => (
                <li key={s.theme.id}>
                  <div>
                    <h3>{s.theme.name}</h3>
                    <p>{plural(s.businesses, 'lava-jato', 'lava-jatos')}, {plural(s.important, 'trecho importante', 'trechos importantes')}</p>
                  </div>
                  <select aria-label={`Prioridade de ${s.theme.name}`} value={s.theme.bucket} onChange={(e) => void run(() => api.update('themes', s.theme.id, { bucket: e.target.value }))}>
                    {BUCKETS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                  </select>
                  <textarea
                    aria-label={`Anotação sobre ${s.theme.name}`} placeholder="O que o sistema precisa resolver aqui?" rows={2} maxLength={2000} defaultValue={s.theme.note}
                    onBlur={(e) => { if (e.target.value !== s.theme.note) void run(() => api.update('themes', s.theme.id, { note: e.target.value })); }}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
