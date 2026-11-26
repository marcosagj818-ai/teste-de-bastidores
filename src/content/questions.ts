/**
 * As 10 perguntas do diagnóstico. Os enunciados são os do briefing, sem alteração.
 * As explicações e opções não citam funcionalidades, para não induzir respostas.
 */
export type QuestionId = 'q1' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6' | 'q7' | 'q8' | 'q9' | 'q10';

export interface Choice { value: string; label: string }

export interface Question {
  id: QuestionId;
  number: number;
  text: string;
  hint: string;
  /** nome curto usado na área da equipe */
  short: string;
  kind: 'text' | 'choice' | 'three';
  choices?: Choice[];
  /** rótulo do campo de texto que acompanha uma escolha */
  detail?: Record<string, { label: string; required: boolean }>;
  placeholder?: string;
}

export const QUESTIONS: readonly Question[] = [
  {
    id: 'q1', number: 1, short: 'Atendimento hoje', kind: 'text',
    text: 'Como funciona hoje o atendimento no seu lava-jato, desde a chegada do veículo até a entrega ao cliente?',
    hint: 'Conte passo a passo, do jeito que acontece num dia comum.',
    placeholder: 'O cliente chega e…',
  },
  {
    id: 'q2', number: 2, short: 'Maior dificuldade', kind: 'text',
    text: 'Qual é a maior dificuldade que você enfrenta para administrar o negócio no dia a dia?',
    hint: 'Pode ser qualquer coisa, grande ou pequena. O que mais tira o seu sossego?',
  },
  {
    id: 'q3', number: 3, short: 'Onde se perde tempo', kind: 'text',
    text: 'Em quais atividades você sente que perde mais tempo durante a operação?',
    hint: 'Pense na última semana de trabalho.',
  },
  {
    id: 'q4', number: 4, short: 'Perdas', kind: 'choice',
    text: 'Já aconteceu de perder dinheiro ou clientes por causa de desorganização, atrasos ou falhas no atendimento? Conte um exemplo.',
    hint: 'Um caso real ajuda muito. Ninguém vai julgar.',
    choices: [
      { value: 'sim', label: 'Já aconteceu' },
      { value: 'nao', label: 'Não que eu saiba' },
    ],
    detail: {
      sim: { label: 'Conte um exemplo', required: true },
      nao: { label: 'Quer comentar? (opcional)', required: false },
    },
  },
  {
    id: 'q5', number: 5, short: 'Controle da fila', kind: 'text',
    text: 'Como você controla atualmente os veículos que chegam, os serviços em andamento e a fila de atendimento?',
    hint: 'Do momento em que o carro chega até a hora em que sai.',
  },
  {
    id: 'q6', number: 6, short: 'Dinheiro e lucro', kind: 'choice',
    text: 'Como você acompanha o dinheiro que entra e sai do negócio? Consegue saber facilmente quanto realmente lucra?',
    hint: 'Primeiro escolha o que mais se parece com a sua situação. Não pedimos valores.',
    choices: [
      { value: 'sim', label: 'Sei com facilidade' },
      { value: 'parcial', label: 'Sei mais ou menos' },
      { value: 'nao', label: 'Não consigo saber' },
    ],
    detail: {
      sim: { label: 'Como você acompanha?', required: true },
      parcial: { label: 'Como você acompanha?', required: true },
      nao: { label: 'Como é o acompanhamento hoje?', required: true },
    },
  },
  {
    id: 'q7', number: 7, short: 'Clientes e histórico', kind: 'text',
    text: 'Como você organiza as informações dos clientes e o histórico dos serviços realizados?',
    hint: 'Conte o que você guarda, onde guarda e quando precisa consultar. Se não guarda, diga isso.',
  },
  {
    id: 'q8', number: 8, short: 'Memória e manuais', kind: 'text',
    text: 'Quais tarefas dependem de anotações, memória, conversas no WhatsApp ou controles manuais?',
    hint: 'Pense no que para de andar quando alguém esquece ou falta.',
  },
  {
    id: 'q9', number: 9, short: 'Três problemas', kind: 'three',
    text: 'Se pudesse eliminar três problemas do seu lava-jato hoje, quais seriam?',
    hint: 'Comece pelo que mais incomoda. O primeiro é obrigatório.',
  },
  {
    id: 'q10', number: 10, short: 'O que faria valer a pena', kind: 'text',
    text: 'Na sua opinião, qual problema um sistema precisaria resolver para realmente valer a pena utilizá-lo?',
    hint: 'Se ele resolvesse uma única coisa, qual faria você usar todos os dias?',
  },
];

export const ROLES = ['Proprietário(a)', 'Gerente', 'Outro'] as const;
export const VOLUMES = ['Até 10', 'De 11 a 25', 'De 26 a 50', 'Mais de 50'] as const;

export const LIMITS = {
  name: 120,
  city: 80,
  contact: 60,
  text: 4000,
  item: 300,
  minText: 3,
} as const;
