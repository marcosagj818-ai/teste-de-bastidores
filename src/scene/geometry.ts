/**
 * Geometria procedural do cupê. Desenho próprio, sem arquivos externos:
 * o carro é "loftado" a partir das curvas de perfil (topo, linha de cintura, largura).
 * Eixos: x = comprimento (frente +x), y = altura (piso 0), z = largura.
 */
export interface Mesh {
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  /** x = parâmetro v da seção (0 assoalho .. 1 centro do teto), y = material */
  info: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

export const MAT = { paint: 0, rubber: 1, metal: 2, dark: 3, glow: 4 } as const;

type Curve = ReadonlyArray<readonly [number, number]>;

// Perfis laterais e de planta (pares x, valor).
const TOP: Curve = [[-2.22, 0.66], [-2.17, 0.86], [-1.98, 0.935], [-1.62, 0.955], [-1.12, 1.085], [-0.55, 1.225], [0, 1.262], [0.34, 1.222], [0.98, 0.915], [1.45, 0.855], [1.86, 0.755], [2.1, 0.63], [2.22, 0.47]];
const BELT: Curve = [[-2.22, 0.62], [-2.0, 0.82], [-1.42, 0.9], [-0.7, 0.835], [0.3, 0.805], [0.95, 0.815], [1.42, 0.815], [1.86, 0.675], [2.1, 0.55], [2.22, 0.43]];
const WIDTH: Curve = [[-2.22, 0.7], [-2.06, 0.87], [-1.42, 0.975], [-0.55, 0.89], [0.35, 0.885], [1.4, 0.955], [1.88, 0.885], [2.1, 0.73], [2.22, 0.5]];
const ROOF: Curve = [[-2.22, 0.56], [-1.62, 0.7], [-1.12, 0.62], [-0.55, 0.56], [0, 0.565], [0.34, 0.6], [0.98, 0.73], [1.45, 0.66], [1.86, 0.58], [2.22, 0.34]];
const BOTTOM: Curve = [[-2.22, 0.44], [-2.04, 0.29], [-1.1, 0.185], [1.1, 0.185], [2.0, 0.2], [2.22, 0.3]];

export const WHEEL_X = [1.4, -1.4] as const;
export const WHEEL_R = 0.355;
const ARCH_R = 0.41;

/** Catmull-Rom não uniforme sobre pares (x, valor). */
function sample(curve: Curve, x: number): number {
  const n = curve.length;
  if (x <= curve[0]![0]) return curve[0]![1];
  if (x >= curve[n - 1]![0]) return curve[n - 1]![1];
  let i = 0;
  while (x > curve[i + 1]![0]) i++;
  const p1 = curve[i]!, p2 = curve[i + 1]!;
  const p0 = curve[i - 1] ?? p1, p3 = curve[i + 2] ?? p2;
  const h = p2[0] - p1[0];
  const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * h;
  const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * h;
  const t = (x - p1[0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Meia seção transversal: 10 pontos de controle (z, y), do assoalho ao centro do teto. */
function section(x: number): Array<[number, number]> {
  const top = sample(TOP, x), belt = Math.min(sample(BELT, x), top - 0.005);
  const w = sample(WIDTH, x), roof = Math.min(sample(ROOF, x), w * 0.86), bot = sample(BOTTOM, x);
  const h = top - belt, side = belt - bot;
  return [
    [0, bot],
    [w * 0.8, bot],
    [w * 0.95, bot + 0.07],
    [w * 0.935, bot + side * 0.38],
    [w * 1.0, bot + side * 0.76],
    [w * 0.955, belt],
    [Math.max(roof, w * 0.86 - h * 0.12), belt + h * 0.1],
    [roof, belt + h * 0.84],
    [roof * 0.66, top - h * 0.025],
    [0, top],
  ];
}

const SEG = 6; // amostras por trecho da seção
const HALF = 9 * SEG + 1;

function halfRing(x: number): Array<[number, number, number]> {
  const c = section(x);
  const out: Array<[number, number, number]> = [];
  for (let s = 0; s < 9; s++) {
    for (let k = 0; k < SEG; k++) {
      const t = k / SEG, t2 = t * t, t3 = t2 * t;
      const p0 = c[s - 1] ?? c[s]!, p1 = c[s]!, p2 = c[s + 1]!, p3 = c[s + 2] ?? c[s + 1]!;
      // tensão baixa mantém os vincos da carroceria definidos
      const at = (a: 0 | 1) => {
        const m1 = (p2[a] - p0[a]) * 0.34, m2 = (p3[a] - p1[a]) * 0.34;
        return (2 * t3 - 3 * t2 + 1) * p1[a] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[a] + (t3 - t2) * m2;
      };
      out.push([at(0), at(1), (s + t) / 9]);
    }
  }
  out.push([0, c[9]![1], 1]);
  // caixas de roda: o que ficaria dentro do arco é empurrado para a borda dele
  for (const p of out) {
    if (p[0] < sample(WIDTH, x) * 0.55) continue;
    for (const wx of WHEEL_X) {
      const dx = x - wx;
      if (Math.abs(dx) < ARCH_R) {
        const arch = WHEEL_R + Math.sqrt(ARCH_R * ARCH_R - dx * dx);
        if (p[1] < arch) p[1] = arch;
      }
    }
  }
  return out;
}

class Builder {
  private p: number[] = [];
  private i: number[] = [];
  private m: number[] = [];
  private v: number[] = [];

  vertex(x: number, y: number, z: number, v: number, mat: number): number {
    this.p.push(x, y, z);
    this.v.push(v);
    this.m.push(mat);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  build(): Mesh {
    const n = new Float32Array(this.p.length);
    const P = this.p;
    for (let t = 0; t < this.i.length; t += 3) {
      const a = this.i[t]! * 3, b = this.i[t + 1]! * 3, c = this.i[t + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { n[k] = n[k]! + nx; n[k + 1] = n[k + 1]! + ny; n[k + 2] = n[k + 2]! + nz; }
    }
    for (let k = 0; k < n.length; k += 3) {
      const l = Math.hypot(n[k]!, n[k + 1]!, n[k + 2]!) || 1;
      n[k] = n[k]! / l; n[k + 1] = n[k + 1]! / l; n[k + 2] = n[k + 2]! / l;
    }
    const info = new Float32Array((this.p.length / 3) * 2);
    this.v.forEach((v, k) => { info[k * 2] = v; info[k * 2 + 1] = this.m[k]!; });
    return { positions: new Float32Array(this.p), normals: n, info, indices: new Uint16Array(this.i) };
  }
}

/** Carroceria: anel fechado (lado direito + esquerdo espelhado) varrido ao longo de x. */
export function buildBody(stations = 190): Mesh {
  const b = new Builder();
  const RING = HALF * 2 - 2;
  const x0 = -2.22, x1 = 2.22;
  const ids: number[][] = [];
  for (let s = 0; s <= stations; s++) {
    // concentra estações nas pontas, onde a curvatura é maior
    const u = s / stations;
    const x = mix(x0, x1, mix(u, u * u * (3 - 2 * u), 0.35));
    const half = halfRing(x);
    const row: number[] = [];
    for (let k = 0; k < RING; k++) {
      const left = k >= HALF;
      const p = half[left ? RING - k : k]!;
      row.push(b.vertex(x, p[1], left ? -p[0] : p[0], p[2], MAT.paint));
    }
    ids.push(row);
  }
  for (let s = 0; s < stations; s++) {
    for (let k = 0; k < RING; k++) {
      const n = (k + 1) % RING;
      b.quad(ids[s]![k]!, ids[s]![n]!, ids[s + 1]![n]!, ids[s + 1]![k]!);
    }
  }
  // fechamento das pontas, com leve abaulamento
  for (const end of [0, stations]) {
    const x = end === 0 ? x0 - 0.035 : x1 + 0.045;
    const mid = (sample(BOTTOM, end === 0 ? x0 : x1) + sample(TOP, end === 0 ? x0 : x1)) / 2;
    const row = ids[end]!;
    const ringIdx = row.map((_, k) => {
      const left = k >= HALF;
      const p = halfRing(end === 0 ? x0 : x1)[left ? RING - k : k]!;
      return b.vertex(end === 0 ? x0 : x1, p[1], left ? -p[0] : p[0], p[2], MAT.paint);
    });
    const c = b.vertex(x, mid, 0, 0.5, MAT.paint);
    for (let k = 0; k < RING; k++) {
      const n = (k + 1) % RING;
      if (end === 0) b.tri(c, ringIdx[n]!, ringIdx[k]!);
      else b.tri(c, ringIdx[k]!, ringIdx[n]!);
    }
  }
  return b.build();
}

/** Uma roda centrada na origem, com a face externa voltada para +z. */
export function buildWheel(radial = 56): Mesh {
  const b = new Builder();
  const lathe = (profile: ReadonlyArray<readonly [number, number]>, mat: number) => {
    // cada faixa do perfil tem vértices próprios: as quinas ficam nítidas
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, z0] = profile[j]!, [r1, z1] = profile[j + 1]!;
      const a: number[] = [], c: number[] = [];
      for (let k = 0; k <= radial; k++) {
        const t = (k / radial) * Math.PI * 2;
        a.push(b.vertex(Math.cos(t) * r0, Math.sin(t) * r0, z0, j / profile.length, mat));
        c.push(b.vertex(Math.cos(t) * r1, Math.sin(t) * r1, z1, j / profile.length, mat));
      }
      for (let k = 0; k < radial; k++) b.quad(a[k]!, a[k + 1]!, c[k + 1]!, c[k]!);
    }
  };
  const R = WHEEL_R;
  lathe([[R * 0.7, -0.13], [R * 0.92, -0.14], [R, -0.1], [R, 0.1], [R * 0.95, 0.135], [R * 0.83, 0.142], [R * 0.7, 0.115]], MAT.rubber);
  lathe([[R * 0.7, 0.115], [R * 0.685, 0.138], [R * 0.645, 0.134], [R * 0.625, 0.09], [R * 0.6, 0.045]], MAT.metal);
  lathe([[R * 0.6, 0.045], [R * 0.2, 0.015], [0.001, 0.015]], MAT.dark);
  lathe([[R * 0.46, 0.05], [R * 0.24, 0.052]], MAT.metal); // disco de freio
  lathe([[R * 0.17, 0.105], [R * 0.14, 0.128], [0.001, 0.132]], MAT.metal); // cubo
  // cinco pares de raios; cada face tem vértices próprios para o sombreamento ficar limpo
  type P = [number, number, number];
  const face = (a: P, c: P, d: P, e: P) =>
    b.quad(...([a, c, d, e].map((p) => b.vertex(p[0], p[1], p[2], 0.5, MAT.metal)) as [number, number, number, number]));
  for (let s = 0; s < 5; s++) {
    for (const off of [-0.13, 0.13]) {
      const a0 = (s / 5) * Math.PI * 2 + off * 0.45, a1 = (s / 5) * Math.PI * 2 + off * 1.25;
      const pt = (a: number, r: number, side: number, z: number, w: number): P =>
        [Math.cos(a) * r - Math.sin(a) * side * w, Math.sin(a) * r + Math.cos(a) * side * w, z];
      const i0 = [pt(a0, R * 0.13, -1, 0.118, 0.017), pt(a0, R * 0.13, 1, 0.118, 0.017)] as const;
      const i1 = [pt(a1, R * 0.64, -1, 0.128, 0.013), pt(a1, R * 0.64, 1, 0.128, 0.013)] as const;
      const d0 = [pt(a0, R * 0.13, -1, 0.07, 0.017), pt(a0, R * 0.13, 1, 0.07, 0.017)] as const;
      const d1 = [pt(a1, R * 0.64, -1, 0.08, 0.013), pt(a1, R * 0.64, 1, 0.08, 0.013)] as const;
      face(i0[0], i1[0], i1[1], i0[1]);
      face(d0[0], d1[0], i1[0], i0[0]);
      face(i0[1], i1[1], d1[1], d0[1]);
    }
  }
  return b.build();
}

/** Pórtico de luz (arco retangular com cantos arredondados) no plano x = 0. */
export function buildGate(width = 2.7, height = 1.92, thick = 0.028, depth = thick): Mesh {
  const b = new Builder();
  const hw = width / 2, rad = 0.42;
  const path: Array<[number, number]> = [[hw, 0], [hw, height - rad]];
  for (let k = 1; k <= 12; k++) {
    const t = (k / 12) * (Math.PI / 2);
    path.push([hw - rad + Math.cos(t) * rad, height - rad + Math.sin(t) * rad]);
  }
  const full = path.concat(path.slice().reverse().map(([z, y]) => [-z, y] as [number, number]));
  const rows = full.map(([z, y], k) => {
    const a = full[Math.max(0, k - 1)]!, c = full[Math.min(full.length - 1, k + 1)]!;
    let tz = c[0] - a[0], ty = c[1] - a[1];
    const l = Math.hypot(tz, ty) || 1;
    tz /= l; ty /= l;
    const nz = ty, ny = -tz;
    return [
      b.vertex(-depth, y + ny * thick, z + nz * thick, 0, MAT.glow),
      b.vertex(depth, y + ny * thick, z + nz * thick, 0, MAT.glow),
      b.vertex(depth, y - ny * thick, z - nz * thick, 1, MAT.glow),
      b.vertex(-depth, y - ny * thick, z - nz * thick, 1, MAT.glow),
    ];
  });
  for (let k = 0; k < rows.length - 1; k++) {
    for (let s = 0; s < 4; s++) b.quad(rows[k]![s]!, rows[k]![(s + 1) % 4]!, rows[k + 1]![(s + 1) % 4]!, rows[k + 1]![s]!);
  }
  return b.build();
}
