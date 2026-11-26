/**
 * Iluminação de estúdio calculada no próprio shader: faixas de softbox refletidas
 * na pintura, o pórtico de inspeção e o piso molhado. GLSL ES 1.00 (WebGL 1 e 2).
 */
export const VERT = /* glsl */ `
attribute vec3 position;
attribute vec3 normal;
attribute vec2 aInfo;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec2 vInfo;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(modelMatrix) * normal;
  vLocal = position;
  vInfo = aInfo;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const COMMON = /* glsl */ `
precision highp float;
uniform vec3 cameraPosition;
uniform float uGate;     // posição x do pórtico
uniform float uPower;    // 0..1, luzes acendendo
uniform float uDim;      // escurece a cena atrás de texto
uniform float uTime;
const vec3 LUZ = vec3(0.50, 0.71, 1.0);
const vec3 FUNDO = vec3(0.0118, 0.0157, 0.0235); // #030406

float band(float x, float c, float half_, float soft) {
  return 1.0 - smoothstep(half_, half_ + soft, abs(x - c));
}
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Estúdio visto na direção r (o que a pintura reflete).
vec3 studio(vec3 r) {
  float p1 = smoothstep(0.05, 0.45, uPower);
  float p2 = smoothstep(0.30, 0.70, uPower);
  float p3 = smoothstep(0.55, 1.00, uPower);
  vec3 c = mix(vec3(0.003, 0.004, 0.007), vec3(0.016, 0.026, 0.045), smoothstep(-0.05, 0.9, r.y));
  c += vec3(0.020, 0.040, 0.075) * band(r.y, 0.03, 0.0, 0.16);
  // três faixas longas no teto
  float u = r.z / max(r.y, 0.08);
  float along = smoothstep(0.98, 0.55, abs(r.x)) * smoothstep(0.22, 0.5, r.y);
  c += vec3(0.95, 0.98, 1.0) * 1.5 * band(u, 0.0, 0.035, 0.06) * along * p2;
  c += vec3(0.80, 0.88, 1.0) * 0.95 * (band(u, 0.95, 0.05, 0.06) + band(u, -0.95, 0.05, 0.06)) * along * p3;
  // softbox lateral baixo, desenha a linha de cintura
  float side = smoothstep(0.30, 0.75, abs(r.z)) * smoothstep(0.95, 0.5, abs(r.x));
  c += vec3(0.70, 0.82, 1.0) * 0.62 * band(r.y, 0.20, 0.025, 0.07) * side * p1;
  // contraluz azul atrás e à frente
  c += vec3(0.10, 0.32, 0.85) * 0.9 * smoothstep(0.55, 0.95, -r.x) * band(r.y, 0.18, 0.12, 0.2) * p1;
  c += vec3(0.55, 0.68, 0.9) * 0.35 * smoothstep(0.7, 0.98, r.x) * band(r.y, 0.30, 0.08, 0.2) * p2;
  return c;
}
vec3 finish(vec3 c) {
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);   // curva fílmica
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  return c;
}
float dither() {
  return (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
}
`;

export const FRAG_CAR = COMMON + /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec2 vInfo;
uniform float uMirror;  // 1 quando desenhando o reflexo no piso

void main() {
  vec3 n = normalize(vNormal);
  vec3 view = normalize(cameraPosition - vWorld);
  if (dot(n, view) < 0.0) n = -n;
  vec3 world = vWorld;
  vec3 up = vec3(0.0, 1.0, 0.0);
  if (uMirror > 0.5) { world.y = -world.y; n.y = -n.y; view.y = -view.y; }

  float mat = floor(vInfo.y + 0.5);
  float v = vInfo.x * 9.0;
  float x = vLocal.x;
  float glass = 0.0, trim = 0.0, drl = 0.0, tail = 0.0;

  if (mat < 0.5) {
    // vidros laterais, com colunas inclinadas
    float front = 0.86 - (v - 5.6) * 0.34;
    float rear = -1.16 + (v - 5.6) * 0.38;
    if (v > 5.55 && v < 6.88 && x < front && x > rear) glass = 1.0;
    if (glass > 0.5 && abs(x + 0.2 - (v - 6.0) * 0.05) < 0.028) { glass = 0.0; trim = 1.0; }
    // para-brisa e vidro traseiro
    if (v > 7.25 && x > 0.42 && x < 0.94) glass = 1.0;
    if (v > 7.25 && x < -0.6 && x > -1.46) glass = 1.0;
    // saia, difusor e tomada de ar
    if (v < 2.42) trim = 1.0;
    if (x > 2.05 && vLocal.y < 0.40 && abs(vLocal.z) < 0.55) trim = 1.0;
    if (x < -2.12 && vLocal.y < 0.50) trim = 1.0;
    // assinatura de luz
    drl = smoothstep(1.90, 1.98, x) * band(vLocal.y - (0.628 - (x - 1.9) * 0.50), 0.0, 0.008, 0.008) * step(0.34, abs(vLocal.z));
    tail = smoothstep(-2.06, -2.12, x) * band(vLocal.y, 0.735, 0.013, 0.008);
  }

  float ndv = clamp(dot(n, view), 0.0, 1.0);
  vec3 r = reflect(-view, n);
  vec3 env = studio(r);
  float fres = pow(1.0 - ndv, 4.0);

  // parte ainda não inspecionada (atrás do pórtico) fica na penumbra
  float seen = smoothstep(-0.25, 0.25, world.x - uGate);
  float reveal = mix(0.48, 1.0, seen);

  vec3 color;
  if (mat < 0.5) {
    float f = mix(0.16, 1.0, fres);
    vec3 base = vec3(0.0035, 0.0065, 0.013) + vec3(0.006, 0.012, 0.026) * max(dot(n, up), 0.0);
    color = base + env * f * 1.9;
    // flocos metálicos
    float flake = step(0.992, hash(floor(vLocal * 130.0)));
    color += env * flake * 0.28;
    if (glass > 0.5) color = vec3(0.001, 0.002, 0.004) + env * mix(0.045, 0.7, fres);
    if (trim > 0.5) color = vec3(0.002, 0.003, 0.004) + env * mix(0.025, 0.25, fres);
  } else if (mat < 1.5) {
    color = vec3(0.0035) + env * mix(0.018, 0.2, fres) + vec3(0.012, 0.018, 0.028) * max(n.y, 0.0);
  } else if (mat < 2.5) {
    color = env * mix(0.55, 1.0, fres) * vec3(0.75, 0.82, 0.95) * 1.5 + vec3(0.012, 0.018, 0.03);
  } else {
    color = vec3(0.002, 0.003, 0.005) + env * 0.08;
  }
  color *= reveal * smoothstep(0.0, 0.35, uPower);

  // luz do pórtico: linha fina e halo sobre a superfície
  float d = world.x - uGate;
  float line = exp(-d * d * 1400.0);
  float spill = exp(-d * d * 22.0);
  float facing = 0.35 + 0.65 * clamp(abs(n.z) * 0.7 + max(n.y, 0.0), 0.0, 1.0);
  float gloss = mat < 0.5 ? 1.0 : 0.25;
  color += LUZ * (line * 0.85 + spill * 0.085) * facing * gloss * uPower;

  color += vec3(0.82, 0.91, 1.0) * drl * 3.2 * smoothstep(0.55, 0.8, uPower);
  color += vec3(1.0, 0.05, 0.035) * tail * 1.7 * smoothstep(0.55, 0.8, uPower);

  // escurece junto ao chão
  color *= mix(0.35, 1.0, smoothstep(0.05, 0.55, world.y));
  color = finish(color) * (1.0 - uDim * 0.55);

  float alpha = 1.0;
  if (uMirror > 0.5) alpha = 0.42 * exp(-max(world.y, 0.0) * 2.3);
  gl_FragColor = vec4(color + dither(), alpha);
}
`;

export const FRAG_FLOOR = COMMON + /* glsl */ `
varying vec3 vWorld;
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(vec3(i, 1.0)), b = hash(vec3(i + vec2(1.0, 0.0), 1.0));
  float c = hash(vec3(i + vec2(0.0, 1.0), 1.0)), d = hash(vec3(i + vec2(1.0, 1.0), 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  vec2 p = vWorld.xz;
  float wet = smoothstep(0.35, 0.72, noise(p * 0.9) * 0.65 + noise(p * 3.1) * 0.35);
  float radius = length(p * vec2(0.75, 1.0));
  float fade = 1.0 - smoothstep(2.6, 7.5, radius);

  vec3 color = vec3(0.0055, 0.0085, 0.015) * fade;
  // rastro de luz do pórtico no chão
  float d = vWorld.x - uGate;
  float inside = 1.0 - smoothstep(1.1, 2.1, abs(vWorld.z));
  color += LUZ * (exp(-d * d * 70.0) * 0.14 + exp(-d * d * 2.2) * 0.022) * inside * uPower * (0.7 + 0.6 * wet);
  // sombra de contato sob o carro
  vec2 q = vec2(p.x / 2.35, p.y / 1.02);
  float reach = pow(pow(abs(q.x), 4.0) + pow(abs(q.y), 4.0), 0.25);
  float shadow = 1.0 - smoothstep(0.62, 1.22, reach);
  color *= 1.0 - shadow * 0.85;

  color = FUNDO + finish(color) * (1.0 - uDim * 0.55);
  // quanto menos opaco, mais o reflexo desenhado antes aparece
  float alpha = mix(0.86, 0.52, wet);
  alpha = mix(alpha, 0.93, shadow * 0.35);
  alpha = mix(1.0, alpha, fade);
  // longe do carro não há reflexo a revelar
  alpha = mix(1.0, alpha, 1.0 - smoothstep(4.0, 6.5, radius));
  gl_FragColor = vec4(color + dither(), alpha);
}
`;

export const FRAG_GLOW = COMMON + /* glsl */ `
varying vec2 vInfo;
varying vec3 vWorld;
uniform float uIntensity;
uniform float uMirror;
uniform float uSoft;
void main() {
  float y = abs(vWorld.y);
  float foot = smoothstep(0.0, 0.5, y);
  vec3 c = mix(LUZ, vec3(1.0), 0.45) * uIntensity * uPower * foot;
  float alpha = uMirror > 0.5 ? 0.5 * exp(-y * 1.4) : 1.0;
  // no halo, só as faces largas aparecem, esmaecendo do centro para as bordas
  if (uSoft > 0.5) alpha *= pow(clamp(1.0 - abs(vInfo.x * 2.0 - 1.0), 0.0, 1.0), 2.4);
  gl_FragColor = vec4(c * (1.0 - uDim * 0.5), alpha);
}
`;
