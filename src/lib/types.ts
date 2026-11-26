import type { QuestionId } from '../content/questions';

export interface Answer {
  text?: string;
  choice?: string;
  items?: string[];
}

export type Answers = Partial<Record<QuestionId, Answer>>;

export interface Identity {
  businessName: string;
  responsibleName: string;
  role: string;
  city: string;
  contact: string;
  dailyVolume: string;
}

export interface Draft {
  version: 1;
  /** identificador gerado no aparelho; impede que o mesmo envio seja gravado duas vezes */
  clientRef: string;
  startedAt: string;
  updatedAt: string;
  identity: Identity;
  answers: Answers;
}

export interface Receipt {
  protocol: string;
  submittedAt: string;
  businessName: string;
}

/* Linhas do banco (área da equipe) */
export interface DiagnosticRow {
  id: string;
  protocol: string;
  business_name: string;
  responsible_name: string;
  role: string;
  city: string;
  contact: string;
  daily_volume: string;
  answers: Answers;
  started_at: string;
  submitted_at: string;
  reviewed: boolean;
  team_notes: string;
}

export type Bucket = 'a_definir' | 'essencial' | 'importante' | 'depois' | 'fora';

export interface ThemeRow {
  id: string;
  name: string;
  bucket: Bucket;
  note: string;
  created_at: string;
}

export interface PainRow {
  id: string;
  diagnostic_id: string;
  question: number;
  excerpt: string;
  theme_id: string | null;
  important: boolean;
  created_at: string;
}
