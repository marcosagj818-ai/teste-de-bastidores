/**
 * Renderizador WebGL enxuto, sem bibliotecas: carro, reflexo, piso e pórtico de luz.
 * A câmera persegue o "plano" pedido com amortecimento; quando tudo assenta,
 * o laço de desenho reduz o ritmo para poupar bateria.
 */
import { buildBody, buildGate, buildWheel, WHEEL_R, WHEEL_X, type Mesh } from './geometry';
import { FRAG_CAR, FRAG_FLOOR, FRAG_GLOW, VERT } from './shaders';

export interface Shot {
  /** ângulo horizontal em graus (0 = de frente) */
  az: number;
  el: number;
  dist: number;
  target: [number, number, number];
  /** deslocamento do carro na tela, em fração da largura/altura */
  shift: [number, number];
  gate: number;
  dim: number;
}

export interface SceneController {
  setShot(shot: Shot, immediate?: boolean): void;
  setPointer(x: number, y: number): void;
  setReducedMotion(reduced: boolean): void;
  destroy(): void;
}

interface Program {
  program: WebGLProgram;
  attribs: { position: number; normal: number; aInfo: number };
  uniform: (name: string) => WebGLUniformLocation | null;
}

interface GpuMesh {
  position: WebGLBuffer;
  normal: WebGLBuffer;
  info: WebGLBuffer;
  index: WebGLBuffer;
  count: number;
}

type Mat4 = Float32Array;

function perspective(fovY: number, aspect: number, near: number, far: number, sx: number, sy: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  // projeção fora de centro: move o assunto na tela sem distorcer a perspectiva
  m[8] = -sx * 2;
  m[9] = -sy * 2;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function lookAt(eye: number[], target: number[]): Mat4 {
  let zx = eye[0]! - target[0]!, zy = eye[1]! - target[1]!, zz = eye[2]! - target[2]!;
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = zz, xz = -zx;
  l = Math.hypot(xx, xz) || 1;
  xx /= l; xz /= l;
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    0, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0]! + xz * eye[2]!),
    -(yx * eye[0]! + yy * eye[1]! + yz * eye[2]!),
    -(zx * eye[0]! + zy * eye[1]! + zz * eye[2]!),
    1,
  ]);
}

function model(tx: number, ty: number, tz: number, mirrorY = false, flipZ = false, scale = 1): Mat4 {
  const m = new Float32Array(16);
  m[0] = scale;
  m[5] = mirrorY ? -scale : scale;
  m[10] = flipZ ? -scale : scale;
  m[12] = tx;
  m[13] = mirrorY ? -ty : ty;
  m[14] = tz;
  m[15] = 1;
  return m;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'Falha ao compilar shader');
  }
  return shader;
}

function link(gl: WebGLRenderingContext, vert: string, frag: string): Program {
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Falha ao ligar programa');
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    attribs: {
      position: gl.getAttribLocation(program, 'position'),
      normal: gl.getAttribLocation(program, 'normal'),
      aInfo: gl.getAttribLocation(program, 'aInfo'),
    },
    uniform: (name) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name)!;
    },
  };
}

function upload(gl: WebGLRenderingContext, mesh: Mesh): GpuMesh {
  const make = (target: number, data: BufferSource) => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  };
  return {
    position: make(gl.ARRAY_BUFFER, mesh.positions),
    normal: make(gl.ARRAY_BUFFER, mesh.normals),
    info: make(gl.ARRAY_BUFFER, mesh.info),
    index: make(gl.ELEMENT_ARRAY_BUFFER, mesh.indices),
    count: mesh.indices.length,
  };
}

function floorMesh(): Mesh {
  return {
    positions: new Float32Array([-14, 0, -9, 14, 0, -9, 14, 0, 9, -14, 0, 9]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    info: new Float32Array(8),
    indices: new Uint16Array([0, 2, 1, 0, 3, 2]),
  };
}

const flat = (s: Shot) => [s.az, s.el, s.dist, ...s.target, ...s.shift, s.gate, s.dim];

export function createScene(
  canvas: HTMLCanvasElement,
  options: { initial: Shot; lowPower: boolean; reducedMotion: boolean; onLost?: () => void },
): SceneController | null {
  const attributes: WebGLContextAttributes = { antialias: true, alpha: false, powerPreference: 'high-performance' };
  const gl = (canvas.getContext('webgl2', attributes) ?? canvas.getContext('webgl', attributes)) as WebGLRenderingContext | null;
  if (!gl) return null;

  let car: Program, floor: Program, glow: Program;
  let body: GpuMesh, wheel: GpuMesh, gate: GpuMesh, ground: GpuMesh, tube: GpuMesh, halo: GpuMesh;
  try {
    car = link(gl, VERT, FRAG_CAR);
    floor = link(gl, VERT, FRAG_FLOOR);
    glow = link(gl, VERT, FRAG_GLOW);
    body = upload(gl, buildBody(options.lowPower ? 120 : 190));
    wheel = upload(gl, buildWheel(options.lowPower ? 36 : 56));
    gate = upload(gl, buildGate(2.7, 1.92, 0.016));
    halo = upload(gl, buildGate(2.7, 1.92, 0.15, 0.001));
    tube = upload(gl, buildGate(0.001, 3.6, 0.012));
    ground = upload(gl, floorMesh());
  } catch (error) {
    console.warn('Cena 3D indisponível:', error);
    return null;
  }

  let reduced = options.reducedMotion;
  let goal = flat(options.initial);
  const now = goal.slice();
  // entrada: câmera começa um pouco mais longe e girada
  if (!reduced) {
    now[0] = now[0]! + 16;
    now[2] = now[2]! * 1.14;
    now[8] = 3.1;
  }
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let frame = 0;
  let last = 0;
  let lastDraw = 0;
  let elapsed = 0;
  let dead = false;
  let dirty = true;
  let stillFor = 0;
  // qualidade adaptativa: primeiro reduz a resolução; se não bastar, passa a quadros parados
  let scale = 1;
  let staticMode = false;
  let drewLast = false;
  let sampled = 0;
  let sampledTime = 0;

  function measure(interval: number) {
    if (staticMode || !drewLast || interval > 1.5 || elapsed < 0.3) return;
    sampled += 1;
    sampledTime += interval;
    const average = sampledTime / sampled;
    const verySlow = sampled >= 4 && average > 0.11;
    if (!verySlow && sampled < 20) return;
    if (verySlow || (average > 0.04 && scale <= 0.6)) {
      staticMode = true;
      scale = 1;
      canvas.dataset.quality = 'static';
      dirty = true;
    } else if (average > 0.028) {
      scale *= 0.75;
      canvas.dataset.quality = 'reduced';
      dirty = true;
    }
    sampled = 0;
    sampledTime = 0;
  }

  function resize() {
    const cap = options.lowPower ? 1.4 : 1.75;
    const dpr = Math.min(window.devicePixelRatio || 1, cap) * scale;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      dirty = true;
    }
  }

  function bind(p: Program, mesh: GpuMesh) {
    const attach = (location: number, buffer: WebGLBuffer, size: number) => {
      if (location < 0) return;
      gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
      gl!.enableVertexAttribArray(location);
      gl!.vertexAttribPointer(location, size, gl!.FLOAT, false, 0, 0);
    };
    for (let i = 0; i < 3; i++) gl!.disableVertexAttribArray(i);
    attach(p.attribs.position, mesh.position, 3);
    attach(p.attribs.normal, mesh.normal, 3);
    attach(p.attribs.aInfo, mesh.info, 2);
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, mesh.index);
  }

  function draw(p: Program, mesh: GpuMesh, matrix: Mat4) {
    gl!.uniformMatrix4fv(p.uniform('modelMatrix'), false, matrix);
    gl!.drawElements(gl!.TRIANGLES, mesh.count, gl!.UNSIGNED_SHORT, 0);
  }

  function render() {
    const [az, el, dist, tx, ty, tz, shiftX, shiftY, gateX, dim] = now as [number, number, number, number, number, number, number, number, number, number];
    const aspect = canvas.width / canvas.height;
    const a = ((az + pointer.sx * 3.2) * Math.PI) / 180;
    const e = (Math.max(2, el - pointer.sy * 1.6) * Math.PI) / 180;
    // em telas estreitas a câmera recua para o carro caber inteiro
    const d = dist * Math.max(1, 1.18 / Math.pow(aspect, 0.82));
    const eye = [tx + Math.cos(a) * Math.cos(e) * d, ty + Math.sin(e) * d, tz + Math.sin(a) * Math.cos(e) * d];
    const view = lookAt(eye, [tx, ty, tz]);
    const proj = perspective((27 * Math.PI) / 180, aspect, 0.1, 60, shiftX, shiftY);
    const power = reduced || staticMode ? 1 : Math.min(1, elapsed / 2.4);

    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0.0118, 0.0157, 0.0235, 1);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);

    const use = (p: Program) => {
      gl!.useProgram(p.program);
      gl!.uniformMatrix4fv(p.uniform('projectionMatrix'), false, proj);
      gl!.uniformMatrix4fv(p.uniform('viewMatrix'), false, view);
      gl!.uniform3f(p.uniform('cameraPosition'), eye[0]!, eye[1]!, eye[2]!);
      gl!.uniform1f(p.uniform('uGate'), gateX);
      gl!.uniform1f(p.uniform('uPower'), power);
      gl!.uniform1f(p.uniform('uDim'), dim);
      gl!.uniform1f(p.uniform('uTime'), elapsed);
    };

    const drawCar = (mirror: boolean) => {
      use(car);
      gl!.uniform1f(car.uniform('uMirror'), mirror ? 1 : 0);
      bind(car, body);
      draw(car, body, model(0, 0, 0, mirror));
      bind(car, wheel);
      for (const x of WHEEL_X) {
        draw(car, wheel, model(x, WHEEL_R, 0.84, mirror));
        draw(car, wheel, model(x, WHEEL_R, -0.84, mirror, true));
      }
    };
    const drawLights = (mirror: boolean) => {
      use(glow);
      gl!.uniform1f(glow.uniform('uMirror'), mirror ? 1 : 0);
      gl!.uniform1f(glow.uniform('uSoft'), 0);
      bind(glow, gate);
      gl!.uniform1f(glow.uniform('uIntensity'), 0.95);
      draw(glow, gate, model(gateX, 0, 0, mirror));
      // halo aditivo em volta do pórtico
      gl!.depthMask(false);
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE);
      bind(glow, halo);
      gl!.uniform1f(glow.uniform('uSoft'), 1);
      gl!.uniform1f(glow.uniform('uIntensity'), 0.24);
      draw(glow, halo, model(gateX, 0, 0, mirror));
      gl!.uniform1f(glow.uniform('uSoft'), 0);
      gl!.depthMask(true);
      gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);
      // tubos fixos ao fundo, dão profundidade ao estúdio
      bind(glow, tube);
      gl!.uniform1f(glow.uniform('uIntensity'), 0.16);
      for (const x of [-4.6, -2.7, -0.8, 1.1, 3.0]) draw(glow, tube, model(x, 0, -4.4, mirror));
    };

    // 1) reflexo, 2) piso semitransparente por cima, 3) cena real
    gl!.enable(gl!.DEPTH_TEST);
    gl!.depthMask(true);
    drawCar(true);
    drawLights(true);
    gl!.disable(gl!.DEPTH_TEST);
    use(floor);
    bind(floor, ground);
    draw(floor, ground, model(0, 0, 0));
    gl!.enable(gl!.DEPTH_TEST);
    gl!.clear(gl!.DEPTH_BUFFER_BIT);
    drawCar(false);
    drawLights(false);
  }

  function tick(time: number) {
    if (dead) return;
    frame = requestAnimationFrame(tick);
    const interval = last ? (time - last) / 1000 : 0.016;
    const dt = Math.min(0.05, interval);
    last = time;
    elapsed += dt;
    measure(interval);
    if (staticMode) elapsed = Math.max(elapsed, 3);
    resize();

    const calm = reduced || staticMode;
    const ease = calm ? 1 : 1 - Math.exp(-dt * 2.8);
    let moving = false;
    for (let i = 0; i < now.length; i++) {
      const delta = goal[i]! - now[i]!;
      if (Math.abs(delta) > 0.003) {
        now[i] = now[i]! + delta * ease;
        moving = true;
      } else now[i] = goal[i]!;
    }
    const px = calm ? 0 : pointer.x;
    const py = calm ? 0 : pointer.y;
    const pe = 1 - Math.exp(-dt * 3);
    if (Math.abs(px - pointer.sx) + Math.abs(py - pointer.sy) > 0.002) moving = true;
    pointer.sx += (px - pointer.sx) * pe;
    pointer.sy += (py - pointer.sy) * pe;
    if (!calm && elapsed < 2.5) moving = true;

    stillFor = moving ? 0 : stillFor + dt;
    const draw = calm ? dirty : moving || dirty || (stillFor < 0.3 && time - lastDraw > 30);
    drewLast = draw;
    if (draw) {
      render();
      lastDraw = time;
      dirty = false;
    }
  }

  const onLost = (event: Event) => {
    event.preventDefault();
    dead = true;
    cancelAnimationFrame(frame);
    options.onLost?.();
  };
  const onVisibility = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (!document.hidden && !dead) frame = requestAnimationFrame(tick);
  };
  const onResize = () => { dirty = true; };
  canvas.addEventListener('webglcontextlost', onLost);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('resize', onResize);
  frame = requestAnimationFrame(tick);

  return {
    setShot(shot, immediate) {
      goal = flat(shot);
      if (immediate) goal.forEach((value, i) => { now[i] = value; });
      dirty = true;
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    setReducedMotion(value) {
      reduced = value;
      dirty = true;
    },
    destroy() {
      dead = true;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      for (const mesh of [body, wheel, gate, tube, ground, halo]) {
        gl.deleteBuffer(mesh.position);
        gl.deleteBuffer(mesh.normal);
        gl.deleteBuffer(mesh.info);
        gl.deleteBuffer(mesh.index);
      }
      for (const p of [car, floor, glow]) gl.deleteProgram(p.program);
    },
  };
}
