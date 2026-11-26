import type { Shot } from './renderer';

export type Viewport = 'wide' | 'narrow';

/** Posição do pórtico ao longo do carro conforme o progresso (0..1). */
export const gateAt = (progress: number) => 2.55 - progress * 5.1;

interface Angle { az: number; el: number; dist: number; target: [number, number, number] }

/** Um ângulo por pergunta: a troca de assunto é também troca de olhar. */
const QUESTION_ANGLES: Angle[] = [
  { az: 28, el: 9, dist: 8.2, target: [0.5, 0.62, 0] },    // chegada: frente
  { az: 64, el: 15, dist: 8.6, target: [0.2, 0.62, 0] },
  { az: 52, el: 6, dist: 5.2, target: [1.4, 0.5, 0.5] },   // roda dianteira
  { az: 90, el: 7, dist: 9.2, target: [0, 0.6, 0] },       // perfil
  { az: 38, el: 38, dist: 9.0, target: [0.1, 0.55, 0] },   // fila, visto do alto
  { az: 116, el: 12, dist: 7.6, target: [-0.4, 0.7, 0] },
  { az: 74, el: 24, dist: 5.8, target: [-0.1, 0.95, 0] },  // cabine
  { az: 132, el: 8, dist: 6.4, target: [-1.2, 0.62, 0.2] },// roda traseira
  { az: 148, el: 14, dist: 8.4, target: [-0.5, 0.62, 0] }, // traseira
  { az: 42, el: 8, dist: 7.4, target: [0.4, 0.62, 0] },
];

export type Stage =
  | { kind: 'opening' }
  | { kind: 'identify' }
  | { kind: 'question'; index: number }
  | { kind: 'review' }
  | { kind: 'done' }
  | { kind: 'quiet' };

export function shotFor(stage: Stage, viewport: Viewport): Shot {
  const wide = viewport === 'wide';
  const aside: [number, number] = wide ? [0.265, 0.04] : [0, 0.305];
  switch (stage.kind) {
    case 'opening':
      return {
        az: 38, el: 8.5, dist: wide ? 9.4 : 9.0, target: [0.05, 0.6, 0],
        shift: wide ? [0.195, 0.13] : [0, 0.225], gate: -0.45, dim: 0,
      };
    case 'identify':
      return { az: 58, el: 11, dist: 9.4, target: [0, 0.62, 0], shift: aside, gate: gateAt(0), dim: wide ? 0.12 : 0.1 };
    case 'question': {
      const angle = QUESTION_ANGLES[stage.index] ?? QUESTION_ANGLES[0]!;
      // no celular a faixa do carro é pequena: nada de close
      const dist = wide ? angle.dist : Math.max(angle.dist, 8.2);
      return { ...angle, dist, shift: aside, gate: gateAt((stage.index + 0.5) / 10), dim: wide ? 0.14 : 0.1 };
    }
    case 'review':
      return { az: 90, el: 10, dist: 10, target: [0, 0.6, 0], shift: aside, gate: gateAt(0.97), dim: 0.45 };
    case 'done':
      return { az: 34, el: 7, dist: 9.2, target: [0, 0.6, 0], shift: wide ? [0.17, 0.06] : [0, 0.24], gate: gateAt(1), dim: 0 };
    case 'quiet':
      return { az: 90, el: 8, dist: 11, target: [0, 0.6, 0], shift: [0.2, 0], gate: gateAt(0.5), dim: 0.7 };
  }
}
