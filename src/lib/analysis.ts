/** Leitura cruzada das respostas: termos recorrentes, ranking de dores e exportações. */
import { QUESTIONS } from '../content/questions';
import { answerText } from './validation';
import type { Bucket, DiagnosticRow, PainRow, ThemeRow } from './types';

export const BUCKETS: ReadonlyArray<{ id: Bucket; label: string }> = [
  { id: 'essencial', label: 'Essencial' },
  { id: 'importante', label: 'Importante' },
  { id: 'depois', label: 'Depois' },
  { id: 'a_definir', label: 'A definir' },
  { id: 'fora', label: 'Fora do escopo' },
];

// Radicais sem acento. É uma pista para a equipe, não uma conclusão.
const LEXICON: ReadonlyArray<[string, string[]]> = [
  ['Fila e espera', ['fila', 'esper', 'demor', 'vez']],
  ['Atrasos', ['atras']],
  ['Esquecimentos', ['esquec', 'sumi', 'perdemos o', 'confus']],
  ['Dinheiro e lucro', ['dinheiro', 'caixa', 'lucr', 'prejuiz', 'pagamento', 'fiado', 'cobr']],
  ['Equipe', ['funcionari', 'equipe', 'lavador', 'contrat']],
  ['Contato com o cliente', ['whatsapp', 'zap', 'mensage', 'ligac', 'avisar']],
  ['Horários marcados', ['agend', 'horario', 'marcad']],
  ['Controle manual', ['caderno', 'papel', 'memoria', 'cabeca', 'planilha', 'anot']],
  ['Reclamações e retrabalho', ['reclam', 'refaz', 'retrabalho', 'riscad', 'dano']],
  ['Produtos e estoque', ['produto', 'estoque', 'shampoo', 'cera']],
];

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface TermHit { diagnosticId: string; question: number; excerpt: string }
export interface Term { name: string; businesses: number; hits: TermHit[] }

export function recurringTerms(diagnostics: DiagnosticRow[]): Term[] {
  return LEXICON.map(([name, stems]) => {
    const pattern = new RegExp(`\\b(?:${stems.join('|')})`);
    const hits: TermHit[] = [];
    for (const d of diagnostics) {
      for (const q of QUESTIONS) {
        // sem o rótulo das opções, para não contar palavras que nós mesmos escrevemos
        const a = d.answers[q.id];
        const excerpt = q.kind === 'choice' ? (a?.text ?? '') : answerText(q, a);
        if (pattern.test(plain(excerpt))) hits.push({ diagnosticId: d.id, question: q.number, excerpt });
      }
    }
    return { name, hits, businesses: new Set(hits.map((h) => h.diagnosticId)).size };
  })
    .filter((t) => t.businesses > 0)
    .sort((a, b) => b.businesses - a.businesses || b.hits.length - a.hits.length);
}

export interface ThemeStat { theme: ThemeRow; pains: PainRow[]; businesses: number; important: number }

export function themeStats(themes: ThemeRow[], pains: PainRow[]): ThemeStat[] {
  return themes
    .map((theme) => {
      const own = pains.filter((p) => p.theme_id === theme.id);
      return {
        theme,
        pains: own,
        businesses: new Set(own.map((p) => p.diagnostic_id)).size,
        important: own.filter((p) => p.important).length,
      };
    })
    .sort((a, b) => b.businesses - a.businesses || b.important - a.important || a.theme.name.localeCompare(b.theme.name, 'pt-BR'));
}

export function toCsv(diagnostics: DiagnosticRow[]): string {
  const cell = (value: string) => {
    // impede que uma resposta vire fórmula ao abrir na planilha
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const head = ['Protocolo', 'Enviado em', 'Lava-jato', 'Responsável', 'Função', 'Cidade', 'Contato', 'Veículos por dia',
    ...QUESTIONS.map((q) => `${q.number}. ${q.text}`)];
  const rows = diagnostics.map((d) => [d.protocol, d.submitted_at, d.business_name, d.responsible_name, d.role, d.city,
    d.contact, d.daily_volume, ...QUESTIONS.map((q) => answerText(q, d.answers[q.id]))]);
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}

export function scopeMarkdown(diagnostics: DiagnosticRow[], themes: ThemeRow[], pains: PainRow[]): string {
  const stats = themeStats(themes, pains);
  const name = new Map(diagnostics.map((d) => [d.id, d.business_name]));
  const out = ['# Escopo do sistema', '', `Base: ${diagnostics.length} diagnóstico(s).`];
  for (const bucket of BUCKETS) {
    const items = stats.filter((s) => s.theme.bucket === bucket.id);
    if (!items.length) continue;
    out.push('', `## ${bucket.label}`);
    for (const s of items) {
      out.push('', `### ${s.theme.name}`, `Citada por ${s.businesses} lava-jato(s); ${s.important} trecho(s) importante(s).`);
      if (s.theme.note.trim()) out.push('', s.theme.note.trim());
      if (s.pains.length) out.push('');
      for (const p of s.pains) {
        out.push(`- "${p.excerpt.replace(/\s+/g, ' ')}" (${name.get(p.diagnostic_id) ?? '?'}, pergunta ${p.question})`);
      }
    }
  }
  return out.join('\n') + '\n';
}
