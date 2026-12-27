/**
 * Устройства у пути: столбы с проводами, семафор, стрелочный станок, пикеты, переезд, тупиковый упор. Один материал, по вызову на вид.
 * Местные оси: +z по ходу, y = 0 — верх рельса (у столбов и пикетов — земля).
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Sphere, SRGBColorSpace, Vector2, type Frustum, type Group, type IUniform } from 'three';
import { fogUniforms } from '../../engine/index.ts';
import { shared, BEAMS } from '../../engine/shared.ts';
import { ground } from '../ground.ts';

type V3 = [number, number, number];
/** Поверхности. digit — цифры номера, lens — стекло огня: цвет по состоянию. */
export const S = { wood: 0, iron: 1, white: 2, red: 3, black: 4, glass: 5, digit: 6, lens: 7, stone: 8 } as const;
type Part = [axis: number, a: number, b: number, turn: number];
const STILL: Part = [0, 0, 0, 0];

class Kit {
  P: number[] = []; N: number[] = []; U: number[] = []; F: number[] = []; T: number[] = []; X: number[] = [];
  part: Part = STILL;
  v(p: V3, n: V3, u: number, v: number, s: number): number { this.P.push(...p); this.N.push(...n); this.U.push(u, v); this.F.push(s); this.T.push(...this.part); return this.P.length / 3 - 1; }
  quad(a: V3, b: V3, c: V3, d: V3, s: number, uv: number[]): void {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n: V3 = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n) || 1, m: V3 = [n[0] / l, n[1] / l, n[2] / l];
    const k = this.v(a, m, uv[0]!, uv[1]!, s); this.v(b, m, uv[2]!, uv[1]!, s); this.v(c, m, uv[2]!, uv[3]!, s); this.v(d, m, uv[0]!, uv[3]!, s); this.X.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** Брусок с поворотом вокруг середины (Эйлер z, потом x). Волокно вдоль длинной стороны. */
  box(c: V3, size: V3, s: number, rz = 0, rx = 0): void {
    const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2], cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx);
    const t = (x: number, y: number, z: number): V3 => { const X = x * cz - y * sz, Y = x * sz + y * cz; return [c[0] + X, c[1] + Y * cx - z * sx, c[2] + Y * sx + z * cx]; };
    const p = [t(-w, -h, -d), t(w, -h, -d), t(w, h, -d), t(-w, h, -d), t(-w, -h, d), t(w, -h, d), t(w, h, d), t(-w, h, d)] as const, r = c[0] * 3.1 + c[1] * 1.7 + c[2] * 0.7;
    const f = (a: number, b: number, e: number, g: number, l: number, m: number) => { if (l >= m) this.quad(p[a]!, p[b]!, p[e]!, p[g]!, s, [r, 0, r + l, m]); else this.quad(p[g]!, p[a]!, p[b]!, p[e]!, s, [r, 0, r + m, l]); };
    f(4, 5, 6, 7, size[0], size[1]); f(1, 0, 3, 2, size[0], size[1]); f(5, 1, 2, 6, size[2], size[1]); f(0, 4, 7, 3, size[2], size[1]); f(7, 6, 2, 3, size[0], size[2]); f(0, 1, 5, 4, size[0], size[2]);
  }
  /** Тело вращения вдоль оси от a: пары [шаг вдоль, радиус]. axis 0 x, 1 y, 2 z. */
  lathe(at: V3, axis: 0 | 1 | 2, prof: number[][], n: number, s: number, bend = 0): void {
    const base = this.P.length / 3, put = (h: number, a: number, b: number): V3 => (axis === 1 ? [a, h, b] : axis === 0 ? [h, b, a] : [b, a, h]);
    prof.forEach(([h, r], j) => { const q = prof[Math.min(prof.length - 1, j + 1)]!, o = prof[Math.max(0, j - 1)]!, dh = q[0]! - o[0]!, dr = q[1]! - o[1]!, l = Math.hypot(dh, dr) || 1; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), w = Math.sin(a), p = put(h!, c * r! + bend * h! * h!, w * r!), m = put(-dr / l, c * dh / l, w * dh / l); this.v([at[0] + p[0], at[1] + p[1], at[2] + p[2]], m, h!, i / n * Math.PI * 2 * 0.13, s); } });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const k = base + j * (n + 1) + i, m = k + n + 1; this.X.push(k, m, k + 1, k + 1, m, m + 1); }
  }
  /** Круг лицом к ±z; uv −1…1. */
  disc(c: V3, r: number, face: number, s: number, n = 14): void {
    const k = this.v(c, [0, 0, face], 0, 0, s); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; this.v([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]], [0, 0, face], Math.cos(a), Math.sin(a), s); }
    for (let i = 1; i <= n; i++) if (face > 0) this.X.push(k, k + i, k + i + 1); else this.X.push(k, k + i + 1, k + i);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry(), f = (k: string, a: number[], c: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(a), c));
    f('position', this.P, 3); f('normal', this.N, 3); f('uv', this.U, 2); f('aSkin', this.F, 1); f('aPart', this.T, 4); g.setIndex(this.X); g.computeBoundingSphere(); return g;
  }
}

/** Крепления проводов: вбок, вверх. */
export const HOOKS = [[-0.62, 6.52], [-0.3, 6.52], [0.3, 6.52], [0.62, 6.52], [-0.42, 5.92], [0.42, 5.92]] as const;
function pole(): BufferGeometry {
  const k = new Kit();
  k.lathe([0, -0.5, 0], 1, [[0, 0.145], [1.4, 0.135], [3.2, 0.122], [5, 0.108], [7.25, 0.09], [7.34, 0.02]], 9, S.wood, 0.0022);
  for (const [y, w] of [[6.36, 1.5], [5.76, 1.1]] as const) { k.box([0.08, y, 0.11], [w, 0.1, 0.085], S.wood); for (const s of [-1, 1]) k.box([0.08 + s * w * 0.18, y - 0.17, 0.12], [0.035, 0.42, 0.012], S.iron, s * 0.75); }
  for (const [x, y] of HOOKS) { k.lathe([x + 0.08, y - 0.11, 0.11], 1, [[0, 0.011], [0.09, 0.011]], 5, S.iron); k.lathe([x + 0.08, y - 0.035, 0.11], 1, [[0, 0.044], [0.03, 0.048], [0.05, 0.03], [0.07, 0.037], [0.1, 0.028], [0.112, 0.004]], 8, S.glass); }
  return k.build();
}
/** Крыло на мачте. Состояние 0 — крыло поперёк и красный, 1 — опущено вниз по-старому и зелёный. Огонь смотрит навстречу поезду. */
export const SIGNAL = { x: -0.06, y: 5.05, z: -0.2 };
function semaphore(): BufferGeometry {
  const k = new Kit(), H = 6.1, B = -0.9;
  // Решётчатая мачта из уголков.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box([sx * 0.105, (H + B) / 2, sz * 0.105], [0.04, H - B, 0.04], S.white, sx * 0.0085, sz * -0.0085);
  for (let i = 0; i < 9; i++) { const y = B + 0.55 + i * 0.7, w = 0.2 - i * 0.008; for (const s of [-1, 1]) { k.box([0, y, s * 0.115], [w * 1.75, 0.022, 0.008], S.white, (i % 2 ? 1 : -1) * 1.1); k.box([s * 0.115, y, 0], [0.008, w * 1.75, 0.022], S.white, 0, (i % 2 ? 1 : -1) * 0.5); } }
  k.box([0, B + 0.1, 0], [0.55, 0.5, 0.55], S.stone); k.lathe([0, H - 0.02, 0], 1, [[0, 0.13], [0.05, 0.14], [0.16, 0.05], [0.3, 0.02], [0.34, 0.002]], 8, S.black);
  // Лесенка сзади.
  for (const s of [-1, 1]) k.box([s * 0.15, 2.4, 0.42], [0.022, 6, 0.022], S.iron, 0, -0.045); for (let i = 0; i < 16; i++) k.box([0, -0.3 + i * 0.34, 0.3 + (15 - i) * 0.0153], [0.3, 0.018, 0.018], S.iron);
  // Фонарь: коробка, козырёк, стекло.
  k.box([SIGNAL.x, SIGNAL.y, -0.04], [0.2, 0.26, 0.2], S.black); k.lathe([SIGNAL.x, SIGNAL.y, -0.24], 2, [[0, 0.092], [0.1, 0.088]], 12, S.black); k.disc([SIGNAL.x, SIGNAL.y, SIGNAL.z], 0.078, -1, S.lens);
  k.lathe([SIGNAL.x, SIGNAL.y + 0.13, -0.04], 1, [[0, 0.09], [0.06, 0.05], [0.1, 0.05], [0.12, 0.002]], 8, S.black);
  // Крыло с очками поворачивается вокруг оси у мачты.
  k.part = [3, 0.16, 5.5, 0.82];
  k.box([0.83, 5.5, -0.17], [1.15, 0.24, 0.018], S.red); k.box([1.17, 5.5, -0.181], [0.13, 0.24, 0.006], S.white); k.disc([1.42, 5.5, -0.18], 0.2, -1, S.red); k.disc([1.42, 5.5, -0.16], 0.2, 1, S.white); k.box([0.83, 5.5, -0.158], [1.15, 0.24, 0.006], S.white);
  k.box([0.02, 5.36, -0.17], [0.3, 0.05, 0.02], S.black, 0.9); k.box([0.3, 5.5, -0.15], [0.5, 0.04, 0.03], S.iron); k.part = STILL;
  k.lathe([0.16, 5.5, -0.2], 2, [[0, 0.03], [0.32, 0.03]], 7, S.iron); k.box([0.125, 2.4, -0.135], [0.012, 6, 0.012], S.iron); k.part = [1, 0.2, -0.13, 0.35]; k.box([0.125, 0.2, 0.12], [0.03, 0.05, 0.6], S.iron); k.lathe([0.125, 0.2, 0.36], 0, [[-0.05, 0.01], [-0.05, 0.1], [0.05, 0.1], [0.05, 0.01]], 10, S.iron); k.part = STILL;
  return k.build();
}
/** Станок стрелки за габаритом поезда: рычаг с противовесом и флюгарка-фонарь, к острякам идёт тяга. */
export const STAND = { x: 2.32, lamp: 1.12 };
function stand(lever = true): BufferGeometry {
  const k = new Kit(), X = STAND.x;
  // Два длинных бруса лежат на насыпи у шпал, дальше их держат стойки: длинные, на крутом откосе они уходят в снег.
  for (const z of [-0.2, 0.2]) { k.box([X - 0.75, -0.17, z], [2.3, 0.12, 0.17], S.wood); k.box([X + 0.2, -1.2, z], [0.15, 2, 0.15], S.wood); }
  k.box([X, 0.02, 0], [0.4, 0.2, 0.32], S.iron); k.box([X / 2 + 0.17, -0.095, 0], [X - 0.34, 0.025, 0.05], S.iron); k.lathe([X, 0.1, -0.3], 2, [[0, 0.026], [0.6, 0.026]], 7, S.iron);
  k.lathe([X, 0.1, 0.02], 1, [[0, 0.028], [0.92, 0.022]], 7, S.iron); k.box([X, STAND.lamp, 0.02], [0.17, 0.22, 0.17], S.black); k.lathe([X, STAND.lamp + 0.11, 0.02], 1, [[0, 0.1], [0.05, 0.04], [0.09, 0.03], [0.1, 0.001]], 8, S.black); for (const f of [-1, 1]) k.disc([X, STAND.lamp, 0.02 + f * 0.09], 0.055, f, S.lens, 12);
  if (!lever) return k.build();
  k.part = [3, X, 0.1, 0.84]; const a = -0.42, L = (d: number): V3 => [X + Math.sin(-a) * d, 0.1 + Math.cos(a) * d, -0.24]; k.box(L(0.48), [0.036, 0.96, 0.024], S.iron, a); k.lathe([L(0.62)[0], L(0.62)[1], -0.3], 2, [[0, 0.01], [0, 0.13], [0.06, 0.13], [0.06, 0.01]], 14, S.white); k.lathe([L(0.93)[0], L(0.93)[1], -0.265], 2, [[0, 0.004], [0, 0.028], [0.05, 0.028], [0.05, 0.004]], 7, S.iron); k.part = STILL;
  return k.build();
}
function picket(): BufferGeometry {
  const k = new Kit(); k.box([0, 0.35, 0], [0.16, 1.7, 0.14], S.stone, 0.03, 0.02); k.box([0.0, 1.02, 0], [0.44, 0.26, 0.035], S.white, 0.03); k.quad([0.2, 0.92, -0.022], [-0.2, 0.92, -0.022], [-0.2, 1.12, -0.022], [0.2, 1.12, -0.022], S.digit, [0, 0, 3, 1]); k.quad([-0.2, 0.92, 0.022], [0.2, 0.92, 0.022], [0.2, 1.12, 0.022], [-0.2, 1.12, 0.022], S.digit, [0, 0, 3, 1]); return k.build();
}
function crossing(): BufferGeometry {
  const k = new Kit(); let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) { const g = -0.28 + i * 0.14; k.box([g, -0.036 - rnd() * 0.012, (rnd() - 0.5) * 0.12], [0.132, 0.07, 3.5 - rnd() * 0.25], S.wood, (rnd() - 0.5) * 0.03); }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box([s * (0.53 + i * 0.145), -0.034 - i * 0.02 - rnd() * 0.012, (rnd() - 0.5) * 0.14], [0.137, 0.07, 3.5 - rnd() * 0.4], S.wood, s * -0.1 + (rnd() - 0.5) * 0.03);
  for (const s of [-1, 1]) { const x = s * 2.15, z = s * 2.4; k.lathe([x, -1.3, z], 1, [[0, 0.06], [3.5, 0.05], [3.52, 0.004]], 8, S.white); for (const d of [-1, 1]) { k.box([x, 1.82, z - s * 0.06], [1.05, 0.13, 0.022], S.white, d * 0.62); for (const e of [-1, 1]) k.box([x + e * 0.36 * Math.cos(0.62), 1.82 + e * d * 0.36 * Math.sin(0.62), z - s * 0.073], [0.2, 0.131, 0.004], S.red, d * 0.62); } }
  return k.build();
}
function buffer(): BufferGeometry {
  const k = new Kit(); for (const s of [-1, 1]) { k.box([s * 0.42, 0.28, 0], [0.24, 1.5, 0.24], S.wood); k.box([s * 0.42, 0.12, 0.62], [0.2, 1.5, 0.2], S.wood, 0, -0.85); }
  k.box([0, 0.66, -0.16], [2.1, 0.32, 0.18], S.white, 0.015); for (let i = 0; i < 4; i++) k.box([-0.78 + i * 0.52, 0.66 + (-0.78 + i * 0.52) * 0.015, -0.255], [0.24, 0.32, 0.006], S.red, 0.015); k.box([0, 0.3, -0.13], [1.5, 0.14, 0.12], S.wood);
  k.lathe([0, 0.9, -0.16], 1, [[0, 0.07], [0.16, 0.07], [0.2, 0.03]], 8, S.black); k.disc([0, 0.98, -0.235], 0.05, -1, S.lens, 12); return k.build();
}

const dwarf = () => stand(false);
export const MAKE = { pole, semaphore, stand, dwarf, picket, crossing, buffer };
export type Kind = keyof typeof MAKE;
export interface Thing { kind: Kind; name: string; x: number; y: number; z: number; yaw: number; scale: number; state: number; want: number; no: number; r: number }
/** Огонь в тумане: место, цвет, размер ореола. */
export interface Lamp { x: number; y: number; z: number; color: V3; size: number; /** лицо по ходу: yaw, 9 — во все стороны */ yaw: number }

/** Ниже этого остряк прижат: стрелка на прямом. */
export const SHUT = 0.02;
const TURN = /* glsl */`
attribute float aSkin; attribute vec4 aPart; attribute vec2 aState; flat varying float vSkin; flat varying vec2 vState; varying vec2 vQ; varying vec3 vL;
void turn(inout vec3 p, bool point) {
  if (aPart.x < .5) return; float a = aPart.w * aState.x, c = cos(a), s = sin(a);
  if (aPart.x > 2.5) { vec2 o = point ? aPart.yz : vec2(0.); p.xy = mat2(c, s, -s, c) * (p.xy - o) + o; } else { vec2 o = point ? aPart.yz : vec2(0.); p.yz = mat2(c, s, -s, c) * (p.yz - o) + o; }
}`;
const SKIN = /* glsl */`
float kRough = .8, kMetal = 0.; vec3 kGlow = vec3(0.), kTilt = vec3(0.);
{
  float d = length(vViewPosition), fade = 1. - smoothstep(6., 26., d), big = texture(tGround, vec3(vL.xy * .31 + vL.z * .17 + vState.y * .37, 2.)).a, chip = texture(tGround, vec3(vQ.yx * 1.9 + vState.y * .13, 4.)).a, fine = texture(tGround, vec3(vQ * 2.7, 2.)).a;
  vec3 iron = mix(vec3(.034, .02, .014), vec3(.1, .045, .022), smoothstep(.3, .75, big * .6 + fine * .45));
  if (vSkin < .5) { vec2 q = vec2(vQ.y * 1.6 + vState.y * .21, vQ.x * .55); vec4 c = texture(tGround, vec3(q, 4.)); vec2 t = texture(tGroundN, vec3(q, 4.)).xy * 2. - 1.004; diffuseColor.rgb *= c.rgb * (1. + .5 * big) * mix(vec3(1.), vec3(.8, 1., .7), smoothstep(.55, .75, big)); kTilt = vec3(t.x, 0., t.x) * fade * .9; kRough = .52 + c.a * .2; }
  else if (vSkin < 1.5) { diffuseColor.rgb *= iron; kRough = .4 + fine * .25; kMetal = .2; }
  else if (vSkin < 4.5) {
    vec3 paint = vSkin < 2.5 ? vec3(.36, .35, .31) : vSkin < 3.5 ? vec3(.24, .022, .014) : vec3(.016, .017, .018);
    // Эмаль облезла: потёки, сколы до ржавчины, грязь снизу.
    float bare = smoothstep(.6, .72, big * .62 + (1. - chip) * .5 + fine * .16); paint *= .55 + .55 * big; paint = mix(paint, paint * vec3(.75, .5, .33), smoothstep(.4, .6, big * .8 + (1. - chip) * .3) * .7);
    diffuseColor.rgb *= mix(paint, iron, bare); kRough = mix(.34, .55, bare); }
  else if (vSkin < 5.5) { diffuseColor.rgb *= vec3(.09, .13, .12); kRough = .12; }
  else if (vSkin < 6.5) {
    float at = floor(vQ.x), n = vState.y, two = step(10., n), three = step(100., n), digit = -1.; float cell = floor(vQ.x + (2. - two - three) * -.5 + 0.);
    float x = vQ.x - (3. - 1. - two - three) * .5; cell = floor(x); if (x >= 0. && cell <= two + three) digit = mod(floor(n / pow(10., two + three - cell) + .001), 10.);
    float ink = digit < -.5 ? 0. : texture2D(tDigits, vec2((digit + fract(x)) / 10., vQ.y)).r; if (ink * smoothstep(.9, .6, big) < .4) discard; diffuseColor.rgb *= vec3(.012); kRough = .5; }
  else if (vSkin < 7.5) { float r = dot(vQ, vQ), rib = .75 + .25 * sin(sqrt(r) * 22.); vec3 c = mix(vec3(1., .035, .012), vec3(.03, .85, .32), vState.y < -.5 ? step(vState.x, ${SHUT}) : step(.5, vState.x)); kGlow = c * (exp(-r * 5.) * 16. + 2.6 * rib); diffuseColor.rgb *= .02; kRough = .1; }
  else { diffuseColor.rgb *= texture(tGround, vec3(vQ * .9 + vState.y * .3, 3.)).rgb * .4 + vec3(.075, .073, .065) * (.5 + big * .7); kRough = .75; }
}`;

/** Цифры для пикетов: рисуем сами, чужих шрифтов не тянем. */
function digits(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 640; c.height = 96; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 640, 96); x.fillStyle = '#fff'; x.font = '700 88px "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) x.fillText(String(i), i * 64 + 32, 52, 50); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

export interface Devices { update(bx: number, bz: number, ex: number, ez: number, frustum: Frustum, pix: number, stats: { calls: number; tris: number }): void; lamps: Lamp[]; dispose(): void }

export function createDevices(root: Group, things: Thing[], wires: { a: Thing; b: Thing }[], see = 150): Devices {
  const g = ground(), art = digits(), material = new MeshStandardMaterial({ color: 0xffffff });
  material.customProgramCacheKey = () => 'kintseva-kit';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tGround: g.color, tGroundN: g.normal, tDigits: { value: art } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${TURN}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; turn(objectNormal, false);')
      .replace('#include <begin_vertex>', 'vec3 transformed = position; turn(transformed, true); vSkin = aSkin; vState = aState; vQ = uv; vL = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray tGround, tGroundN; uniform sampler2D tDigits; flat varying float vSkin; flat varying vec2 vState; varying vec2 vQ; varying vec3 vL;')
      .replace('#include <map_fragment>', SKIN).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + kTilt);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kGlow;');
  };
  const sets = (Object.keys(MAKE) as Kind[]).map((kind) => {
    const list = things.filter((t) => t.kind === kind); if (!list.length) return null;
    const geo = MAKE[kind](), m = new InstancedMesh(geo, material, list.length), st = new InstancedBufferAttribute(new Float32Array(list.length * 2), 2);
    geo.setAttribute('aState', st); st.setUsage(DynamicDrawUsage); m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = `track-${kind}`; m.count = 0; root.add(m);
    return { list, m, st, r: geo.boundingSphere!.radius + geo.boundingSphere!.center.length(), tris: geo.index!.count / 3 };
  }).filter((q) => q !== null);

  // Провода: лента шириной не меньше пикселя, тоньше — прозрачнее.
  const line = new InstancedBufferGeometry(), at: number[] = [], ix: number[] = [], CUT = 10;
  HOOKS.forEach(([x, y], w) => { for (let i = 0; i <= CUT; i++) for (const s of [-1, 1]) at.push(x + 0.08, y + 0.045, i / CUT, s * (w % 2 ? 1 : 1.001)); for (let i = 0; i < CUT; i++) { const k = (w * (CUT + 1) + i) * 2; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } });
  line.setAttribute('aAt', new BufferAttribute(new Float32Array(at), 4)); line.setAttribute('position', new BufferAttribute(new Float32Array(at.length / 4 * 3), 3)); line.setIndex(ix);
  const cap = Math.max(1, wires.length), wa = new InstancedBufferAttribute(new Float32Array(cap * 4), 4), wb = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); for (const q of [wa, wb]) q.setUsage(DynamicDrawUsage); line.setAttribute('aFrom', wa); line.setAttribute('aTo', wb);
  const pix: IUniform<number> = { value: 0.001 }, beams = { kBeamPos: shared.uBeamPos, kBeamDir: shared.uBeamDir, kBeamColor: shared.uBeamColor, kHaze: shared.uFogLow, kTime: shared.uTime, kWind: shared.uWind };
  const wire = new Mesh(line, new ShaderMaterial({ fog: true, transparent: true, depthWrite: false, side: 2, uniforms: { ...fogUniforms(), ...beams, kPix: pix }, vertexShader: /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec4 aAt, aFrom, aTo; uniform float kPix, kTime; uniform vec3 kWind; varying float vThin; varying vec3 vP;
vec3 hook(vec4 q) { return q.xyz + vec3(cos(q.w) * aAt.x + sin(q.w) * .11, aAt.y, -sin(q.w) * aAt.x + cos(q.w) * .11); }
void main() {
  vec3 a = hook(aFrom), b = hook(aTo); float t = aAt.z, sag = (.55 + .22 * fract(aAt.x * 7.3)) * 4. * t * (1. - t), sway = sin(kTime * 1.1 + aAt.x * 4. + aFrom.z) * .05 * kWind.z * 4. * t * (1. - t);
  vec3 p = mix(a, b, t); p.y -= sag; p.xz += kWind.xy * sway; vec4 w = modelMatrix * vec4(p, 1.); vP = w.xyz;
  vec3 along = mat3(modelMatrix) * (b - a), side = normalize(cross(along, w.xyz - cameraPosition)); float px = distance(w.xyz, cameraPosition) * kPix, wide = max(.0028, px * .6); vThin = min(1., .0028 / wide * 2.2);
  w.xyz += side * wide * sign(aAt.w); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`, fragmentShader: /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec4 kBeamPos[${BEAMS}], kBeamDir[${BEAMS}], kBeamColor[${BEAMS}]; uniform vec3 kHaze; varying float vThin; varying vec3 vP;
void main() {
  vec3 c = kHaze * .12;
  for (int i = 0; i < ${BEAMS}; i++) { if (kBeamPos[i].w <= 0.) continue; vec3 v = vP - kBeamPos[i].xyz; float d = length(v); c += kBeamColor[i].rgb * smoothstep(kBeamDir[i].w, kBeamColor[i].w, dot(v / d, kBeamDir[i].xyz)) * .035 / (1. + d * d) * max(0., 1. - d / kBeamPos[i].w); }
  gl_FragColor = vec4(c, vThin);
  #include <fog_fragment>
}` })); wire.frustumCulled = false; wire.name = 'track-wires'; wire.renderOrder = 3; root.add(wire); line.instanceCount = 0;

  // Ореолы огней.
  const lamps: Lamp[] = [], LC = 12, halo = new InstancedBufferGeometry(), sq = new PlaneGeometry(2, 2); halo.setAttribute('position', sq.attributes.position!); halo.setIndex(sq.index);
  const la = new InstancedBufferAttribute(new Float32Array(LC * 4), 4), lb = new InstancedBufferAttribute(new Float32Array(LC * 4), 4); for (const q of [la, lb]) q.setUsage(DynamicDrawUsage); halo.setAttribute('aLamp', la); halo.setAttribute('aTint', lb);
  const glow = new Mesh(halo, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { kPull: { value: new Vector2(0.25, 0) } }, vertexShader: /* glsl */`
attribute vec4 aLamp, aTint; varying vec2 vC; varying vec3 vT;
void main() {
  vec4 w = modelMatrix * vec4(aLamp.xyz, 1.); vec3 to = cameraPosition - w.xyz; float d = length(to), size = aLamp.w * (1. + d * .012) * mix(.4, 1., smoothstep(8., 32., d)); // вблизи ореол мал: иначе у проходящего поезда он протыкает стенку вагона
  vec3 face = vec3(-sin(aTint.w), 0., -cos(aTint.w)); float seen = aTint.w > 8. ? 1. : .12 + .88 * smoothstep(-.15, .5, dot(face, to / d));
  // Туман съедает и огонь, и ореол, но ореол вдали шире.
  vT = aTint.rgb * seen * exp(-d * .021) * smoothstep(.3, 1.6, d); vC = position.xy; vec4 v = viewMatrix * w; v.xyz += normalize(-v.xyz) * .25; v.xy += position.xy * size; gl_Position = projectionMatrix * v;
}`, fragmentShader: /* glsl */`
varying vec2 vC; varying vec3 vT;
void main() { float r = length(vC); if (r > 1.) discard; float f = 1. - r; gl_FragColor = vec4(vT * (exp(-r * 9.) * .55 + f * f * f * .085), 1.); }` })); glow.frustumCulled = false; glow.name = 'track-halo'; glow.renderOrder = 8; root.add(glow); halo.instanceCount = 0;

  const ball = new Sphere();
  return {
    lamps,
    update(bx, bz, ex, ez, frustum, px, stats) {
      pix.value = px;
      const see2 = see * see;
      for (const q of sets) {
        let n = 0; const M = q.m.instanceMatrix.array, T = q.st.array;
        for (let i = 0; i < q.list.length; i++) {
          const t = q.list[i]!, dx = t.x - ex, dz = t.z - ez; if (dx * dx + dz * dz > see2) continue;
          ball.center.set(t.x, t.y, t.z); ball.radius = q.r * t.scale; if (!frustum.intersectsSphere(ball)) continue;
          const o = n * 16, c = Math.cos(t.yaw) * t.scale, s = Math.sin(t.yaw) * t.scale; M[o] = c; M[o + 1] = 0; M[o + 2] = -s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = t.scale; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = s; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = t.x - bx; M[o + 13] = t.y; M[o + 14] = t.z - bz; M[o + 15] = 1;
          T[n * 2] = t.state; T[n * 2 + 1] = t.no; n++;
        }
        q.m.count = n; q.m.visible = n > 0; if (n) { q.m.instanceMatrix.needsUpdate = q.st.needsUpdate = true; stats.calls++; stats.tris += n * q.tris; }
      }
      let n = 0; const a = wa.array, b = wb.array;
      for (let i = 0; i < wires.length; i++) { const w = wires[i]!, p = w.a, q = w.b, mx = (p.x + q.x) / 2 - ex, mz = (p.z + q.z) / 2 - ez; if (mx * mx + mz * mz > see2) continue; const o = n++ * 4; a[o] = p.x - bx; a[o + 1] = p.y; a[o + 2] = p.z - bz; a[o + 3] = p.yaw; b[o] = q.x - bx; b[o + 1] = q.y; b[o + 2] = q.z - bz; b[o + 3] = q.yaw; }
      line.instanceCount = n; wire.visible = n > 0; if (n) { wa.needsUpdate = wb.needsUpdate = true; stats.calls++; stats.tris += n * ix.length / 3; }
      n = 0; const l = la.array, k = lb.array;
      for (let i = 0; i < lamps.length && n < LC; i++) { const q = lamps[i]!, dx = q.x - ex, dz = q.z - ez; if (dx * dx + dz * dz > 220 * 220) continue; const o = n++ * 4; l[o] = q.x - bx; l[o + 1] = q.y; l[o + 2] = q.z - bz; l[o + 3] = q.size; k[o] = q.color[0]; k[o + 1] = q.color[1]; k[o + 2] = q.color[2]; k[o + 3] = q.yaw; }
      halo.instanceCount = n; glow.visible = n > 0; if (n) { la.needsUpdate = lb.needsUpdate = true; stats.calls++; stats.tris += n * 2; }
    },
    dispose() { for (const q of sets) { q.m.removeFromParent(); q.m.geometry.dispose(); q.m.dispose(); } line.dispose(); halo.dispose(); (wire.material as ShaderMaterial).dispose(); (glow.material as ShaderMaterial).dispose(); material.dispose(); art.dispose(); },
  };
}
