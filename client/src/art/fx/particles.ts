/**
 * Все частицы игры в одном вызове отрисовки. Процессор только записывает рождение частицы в кольцо,
 * дальше её путь целиком считает вершинный шейдер по формуле от времени: в кадре ничего не перебирается и не создаётся.
 */
import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Mesh, ShaderMaterial, Sphere, Vector3, Vector4, type Object3D,
} from 'three';
import { shared } from '../../engine/shared.ts';
import { atlas, CELL } from './atlas.ts';

interface Look {
  cell: number; cells?: number;
  /** рост вверх положительный */ g: number; drag: number; turb?: number; wind?: number;
  size: [number, number]; stretch?: number; spin?: number; /** кувырок, рад/с */ flip?: number;
  a: [string, number]; b?: [string, number];
  /** 1 — светится, 0 — обычная, со светом сцены */ glow: number; alpha?: number;
  fade?: [number, number]; life: [number, number]; lit?: number; twinkle?: number;
}

/** Виды частиц. Порядок и есть номер вида в шейдере. */
export const LOOKS = {
  spark: { cell: CELL.streak, g: 0.75, drag: 0.7, turb: 0.55, wind: 0.8, size: [0.0062, 0.0026], stretch: 0.024, a: ['#ffb057', 12], b: ['#e8330c', 3], glow: 1, fade: [0.02, 0.55], life: [0.9, 2.6], twinkle: 0.5 },
  ember: { cell: CELL.glow, g: 0.32, drag: 1.1, turb: 0.8, wind: 1, size: [0.026, 0.010], a: ['#ff8a2b', 7], b: ['#c51d06', 2], glow: 1, fade: [0.05, 0.5], life: [2.2, 5], twinkle: 0.7 },
  smoke: { cell: CELL.smokeA, cells: 2, g: 0.42, drag: 0.5, turb: 0.16, wind: 1, size: [0.28, 1.25], spin: 0.35, a: ['#4a4642', 1], b: ['#3a3a3a', 1], glow: 0.05, alpha: 0.20, fade: [0.22, 0.75], life: [3.2, 5.5], lit: 1 },
  /** Дым из трубы: густой, чёрный, стелется над составом. */
  plume: { cell: CELL.smokeA, cells: 2, g: 0.55, drag: 0.75, turb: 0.45, wind: 0.7, size: [0.30, 2.9], spin: 0.5, a: ['#393634', 1], b: ['#454549', 1], glow: 0.02, alpha: 0.36, fade: [0.05, 0.8], life: [3.4, 6.2], lit: 1 },
  /** Отработанный пар: белый, тает за секунды. */
  steam: { cell: CELL.smokeA, cells: 2, g: 0.65, drag: 1.5, turb: 0.35, wind: 0.8, size: [0.12, 1.35], spin: 0.7, a: ['#e4e6e8', 1], b: ['#b9bec4', 1], glow: 0.10, alpha: 0.34, fade: [0.04, 0.85], life: [1.1, 2.4], lit: 1 },
  /** Струя из-под клапана: узкая и злая, потом клубится. */
  jet: { cell: CELL.smokeB, g: 0.2, drag: 4.2, turb: 0.2, size: [0.035, 0.55], spin: 0.9, a: ['#eef0f2', 1], b: ['#b9bec4', 1], glow: 0.10, alpha: 0.42, fade: [0.02, 0.8], life: [0.45, 1.0], lit: 1 },
  /** Пар изо рта на морозе. */
  breath: { cell: CELL.smokeA, cells: 2, g: 0.10, drag: 2.6, turb: 0.06, wind: 0.5, size: [0.030, 0.30], spin: 0.4, a: ['#d8dde2', 1], glow: 0.06, alpha: 0.15, fade: [0.15, 0.8], life: [0.9, 1.7], lit: 1 },
  /** Дымка от рук и губ: вытянутые клочья тянутся туда, куда летят, сквозь каждый всё видно. Цвет дают лампы вокруг. */ veil: { cell: CELL.smokeA, cells: 2, g: 0.30, drag: 1.5, turb: 0.5, wind: 0.6, size: [0.008, 0.034], stretch: 0.42, a: ['#b9ad9e', 1], glow: 0.04, alpha: 0.075, fade: [0.3, 0.75], life: [0.9, 1.7], lit: 0.7 },
/** холод от тающего безбілетника: стелется, фонарём не вспыхивает */
  cold: { cell: CELL.smokeA, cells: 2, g: -0.03, drag: 2.2, turb: 0.10, wind: 0.4, size: [0.10, 0.44], spin: 0.35, a: ['#3c4754', 1], glow: 0, alpha: 0.085, fade: [0.25, 0.7], life: [0.9, 1.7], lit: 1 },
  dust: { cell: CELL.smokeA, cells: 2, g: -0.05, drag: 2.4, turb: 0.10, wind: 0.3, size: [0.06, 0.55], spin: 0.4, a: ['#5a5148', 1], glow: 0, alpha: 0.26, fade: [0.05, 0.85], life: [0.8, 2.0], lit: 1 },
  /** земля вздрогнула: сырой туман и сор клубом, светлее пыли, ночью видно на тёмной хвое */ haze: { cell: CELL.smokeA, cells: 2, g: -0.03, drag: 1.7, turb: 0.16, wind: 0.4, size: [0.35, 1.7], spin: 0.35, a: ['#9aa09a', 1], b: ['#7d8580', 1], glow: 0.05, alpha: 0.32, fade: [0.04, 0.6], life: [1.3, 2.6], lit: 1 },
  chip: { cell: CELL.chip, g: -9.8, drag: 0.5, size: [0.030, 0.030], spin: 14, flip: 16, a: ['#b48a58', 1], glow: 0, fade: [0.001, 0.12], life: [1.6, 2.8], lit: 1 },
  /** опилки струйкой: светлые крупинки, в полёте чуть вытянуты */ crumb: { cell: CELL.soot, g: -9.8, drag: 1.6, size: [0.0021, 0.0021], stretch: 0.006, a: ['#cbb592', 1], glow: 0, fade: [0.001, 0.2], life: [0.5, 0.9], lit: 1.5 },
  bark: { cell: CELL.bark, g: -9.8, drag: 0.7, size: [0.026, 0.026], spin: 11, flip: 13, a: ['#4a382a', 1], glow: 0, fade: [0.001, 0.12], life: [1.6, 2.8], lit: 1 },
  shard: { cell: CELL.ice, g: -9.8, drag: 0.25, size: [0.022, 0.022], spin: 12, flip: 17, a: ['#c4d2d6', 1], glow: 0.25, alpha: 0.85, fade: [0.001, 0.15], life: [1.6, 3.0], lit: 1.6 },
  glint: { cell: CELL.ice, g: -9.8, drag: 0.25, size: [0.0065, 0.0045], flip: 21, a: ['#e8f0f2', 1.4], glow: 0.9, alpha: 0.9, fade: [0.001, 0.5], life: [0.5, 1.2], lit: 1.6, twinkle: 0.9 },
  /** Хлопья: безбілетник рассыпается сгоревшей бумагой. */
  ash: { cell: CELL.soot, g: -0.42, drag: 1.7, turb: 1.1, wind: 0.7, size: [0.013, 0.007], spin: 4, flip: 3.4, a: ['#6a6561', 1], b: ['#2a2725', 1], glow: 0, fade: [0.02, 0.4], life: [1.8, 4.6], lit: 1 },
  flake: { cell: CELL.snow, g: -0.9, drag: 1.3, turb: 0.7, wind: 1, size: [0.016, 0.010], a: ['#dfe6ec', 1], glow: 0, alpha: 0.9, fade: [0.02, 0.4], life: [1.2, 2.8], lit: 1 },
  /** Искры из-под колёс и от удара по железу: летят камнем, отскакивают вниз. */
  grit: { cell: CELL.streak, g: -8.5, drag: 0.6, size: [0.0055, 0.002], stretch: 0.020, a: ['#ffdf9a', 12], b: ['#ff6a18', 4], glow: 1, fade: [0.001, 0.4], life: [0.25, 0.75], twinkle: 0.3 },
  /** Капля с мокрого: летит вниз чертой, в свете блестит, сама не светится. */
  drip: { cell: CELL.streak, g: -9.8, drag: 0.25, size: [0.005, 0.004], stretch: 0.009, a: ['#a3b4bd', 1.2], glow: 0.06, alpha: 0.6, fade: [0.02, 0.25], life: [0.45, 0.75], lit: 1 },
} satisfies Record<string, Look>;

export type Kind = keyof typeof LOOKS;
const names = Object.keys(LOOKS) as Kind[];
const looks = names.map((n) => LOOKS[n] as Look);
const id = Object.fromEntries(names.map((n, i) => [n, i])) as Record<Kind, number>;
const STRIDE = 12;

const vert = /* glsl */ `
attribute vec4 p0, p1, p2; // место+рождение; скорость+жизнь; вид + 64 × система отсчёта, зерно, размер, пол
uniform vec4 K[KINDS * 6];
uniform float uTime, uPx;
uniform vec3 uWind, uAmb, uBake;
uniform vec4 uFire[4]; uniform vec3 uFireC[4];
uniform mat4 uFrame[4]; uniform vec4 uBeamPos[3], uBeamDir[3], uBeamColor[3];
varying vec2 vUv; varying vec4 vC; varying vec3 vE;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  float age = uTime - p0.w, u = age / p1.w;
  if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int fr = int(p2.x) / 64, k = (int(p2.x) - fr * 64) * 6; mat4 M = uFrame[fr]; vec3 wind = fr == 0 ? uWind : vec3(0.0);
  vec4 A = K[k], B = K[k + 1], C = K[k + 2], D = K[k + 3], E = K[k + 4], F = K[k + 5];
  float sd = p2.y, dr = A.y, e = exp(-dr * age), s1 = (1.0 - e) / dr;
  vec3 g = vec3(0.0, A.x, 0.0) + wind * A.w * dr, vt = g / dr;
  vec3 pos = p0.xyz + (p1.xyz - vt) * s1 + vt * age, vel = (p1.xyz - vt) * e + vt;
  // завихрение: сдвиг и его производная, чтобы искра летела носом по дуге
  float w1 = 2.1 + 1.7 * h1(sd), w2 = 3.3 + 2.1 * h1(sd + 3.1), ph = sd * 40.0;
  float am = A.z * smoothstep(0.0, 0.8, age) * (0.4 + 0.6 * h1(sd + 7.0));
  vec3 tw = vec3(sin(age * w1 + ph) + 0.5 * sin(age * w2 * 1.7 + ph * 1.3), 0.5 * sin(age * w2 + ph * 2.0), cos(age * w1 * 0.9 + ph * 1.7) + 0.5 * cos(age * w2 * 1.5 + ph));
  pos += tw * am * 0.30;
  vel += vec3(cos(age * w1 + ph) * w1, 0.5 * cos(age * w2 + ph * 2.0) * w2, -sin(age * w1 * 0.9 + ph * 1.7) * w1) * am * 0.30;
  float grounded = step(pos.y, p2.w);
  pos.y = max(pos.y, p2.w); vel *= 1.0 - grounded;
  float size = mix(B.x, B.y, E.w > 0.5 ? sqrt(u) : u) * p2.z;
  pos = (M * vec4(pos, 1.0)).xyz; vel = mat3(M) * vel;      // дальше — координаты сцены
  vec4 mv = viewMatrix * vec4(pos, 1.0);
  // меньше пикселя не рисуем: гасим яркость вместо мерцания
  float px = size * uPx / max(-mv.z, 0.05), dim = min(1.0, px / 1.2); size *= max(1.0, 1.2 / max(px, 1e-3));
  vec2 q = position.xy; vec2 o;
  if (B.z > 0.0) {
    vec2 sv = (viewMatrix * vec4(vel, 0.0)).xy; float l = length(sv); vec2 d = l > 1e-3 ? sv / l : vec2(0.0, 1.0);
    o = vec2(d.y, -d.x) * q.x * size * 1.6 + d * q.y * (size * 1.6 + l * B.z);
  } else {
    float an = (h1(sd + 1.3) - 0.5) * 6.283 * step(0.001, abs(B.w)) + age * B.w * (h1(sd + 5.0) - 0.5) * 2.0 * (1.0 - grounded), c = cos(an), s = sin(an);
    vec2 flip = vec2(F.x > 0.0 ? cos(age * F.x * (0.6 + h1(sd + 9.0)) + ph) : 1.0, 1.0);
    q *= mix(flip, vec2(1.0), grounded); o = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  }
  mv.xy += o;
  gl_Position = projectionMatrix * mv;
  float cell = E.x + floor(h1(sd + 11.0) * E.y);
  vUv = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + 0.5 + position.xy * vec2(0.48, -0.48)) / 4.0;
  float al = smoothstep(0.0, D.w, u) * (1.0 - smoothstep(1.0 - F.y, 1.0, u)) * C.w * dim;
  al *= smoothstep(0.25, 1.1, -mv.z / max(size, 0.4)) * exp(min(0.0, (mv.z + 6.0) * 0.012));      // вплотную к глазу и в дальнем тумане тает
  vec3 col = mix(C.rgb, D.rgb, u);
  if (F.z > 0.0) col *= 1.0 - F.z * 0.5 * (1.0 + sin(age * (9.0 + 14.0 * h1(sd + 2.0)) + ph));
  if (E.z > 0.0) {
    // под крышей светят лампы и топка, а не небо
    vec3 li = fr == 0 ? uAmb : uAmb * (0.25 + 0.35 * uBake.y) + vec3(0.30, 0.185, 0.085) * uBake.x + vec3(0.17, 0.055, 0.012) * uBake.z;
    for (int i = 0; i < 4; i++) { vec3 d = uFire[i].xyz - pos; li += uFireC[i] * uFire[i].w / (0.35 + dot(d, d)); }
    // фонарь и прожектор: пар и пыль в луче видно сразу
    for (int i = 0; i < 3; i++) if (uBeamPos[i].w > 0.0) { vec3 d = pos - uBeamPos[i].xyz; float q = dot(d, d), l = sqrt(q); li += uBeamColor[i].rgb * smoothstep(uBeamDir[i].w, uBeamColor[i].w, dot(d, uBeamDir[i].xyz) / max(l, 1e-3)) * (1.0 - smoothstep(0.7, 1.0, l / uBeamPos[i].w)) * 0.22 / (0.6 + q * 0.6); }
    col *= mix(vec3(1.0), li, min(E.z, 1.0)) * max(E.z, 1.0);
  }
  vC = vec4(col, al); vE = vec3(u, F.w, max(size, 0.02));
}`;

const frag = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv; varying vec4 vC; varying vec3 vE;
void main() {
  vec4 t = texture2D(uAtlas, vUv);
  float a = t.a * vC.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vC.rgb * t.rgb * a, a * (1.0 - vE.y));
}`;

export interface Lamp { pos: Vector3; color: number; intensity: number; range: number }

export class Particles {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  time = 0;
  private data: Float32Array;
  private buf: InstancedInterleavedBuffer;
  private head = 0; private from = 0; private fresh = 0; private used = 0; private seed = 1;
  private r1 = { start: 0, count: 0 }; private r2 = { start: 0, count: 0 };
  private col = new Color();
  constructor(readonly capacity: number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new Float32Array(capacity * STRIDE); for (let i = 0; i < capacity; i++) { this.data[i * STRIDE + 3] = -1e6; this.data[i * STRIDE + 7] = 1; }
    this.buf = new InstancedInterleavedBuffer(this.data, STRIDE); this.buf.setUsage(DynamicDrawUsage);
    for (let i = 0; i < 3; i++) g.setAttribute(`p${i}`, new InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.boundingSphere = new Sphere(new Vector3(), 1e6); g.instanceCount = 0;
    const K: Vector4[] = [], c = new Color();
    for (const l of looks) {
      const b = l.b ?? l.a;
      K.push(new Vector4(l.g, Math.max(l.drag, 0.01), l.turb ?? 0, l.wind ?? 0), new Vector4(l.size[0], l.size[1], l.stretch ?? 0, l.spin ?? 0));
      c.set(l.a[0]).multiplyScalar(l.a[1]); K.push(new Vector4(c.r, c.g, c.b, l.alpha ?? 1));
      c.set(b[0]).multiplyScalar(b[1]); K.push(new Vector4(c.r, c.g, c.b, l.fade?.[0] ?? 0.02));
      K.push(new Vector4(l.cell, l.cells ?? 1, l.lit ?? 0, l.size[1] > l.size[0] ? 1 : 0), new Vector4(l.flip ?? 0, l.fade?.[1] ?? 0.3, l.twinkle ?? 0, l.glow));
    }
    const m = new ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, premultipliedAlpha: true, toneMapped: false, defines: { KINDS: looks.length },
      uniforms: {
        K: { value: K }, uTime: { value: 0 }, uPx: { value: 1000 }, uWind: { value: new Vector3() }, uAmb: { value: new Color(0.05, 0.06, 0.07) }, uBake: shared.uBake,
        uFrame: { value: this.frames }, uBeamPos: shared.uBeamPos, uBeamDir: shared.uBeamDir, uBeamColor: shared.uBeamColor, uAtlas: { value: atlas() },
        uFire: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] }, uFireC: { value: [new Color(), new Color(), new Color(), new Color()] },
      },
    });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; this.mesh.name = 'fx-particles';
    // Движок двигает ноль уже после обновления систем, поэтому места считаем в последний миг перед отрисовкой.
    this.mesh.onBeforeRender = () => {
      const o = shared.uOrigin.value, h = shared.uFogLow.value, w = shared.uMoon.value.w, k = 1.1 * (0.35 + 0.65 * w); this.frames[0]!.makeTranslation(-o.x, -o.y, -o.z); (m.uniforms.uAmb!.value as Color).setRGB(0.012 + h.r * k + 0.020 * w, 0.014 + h.g * k + 0.026 * w, 0.018 + h.b * k + 0.036 * w);
      for (let i = 1; i < 4; i++) { const c = this.carriers[i]; if (c) this.frames[i]!.copy(c.o.matrixWorld); } m.uniformsNeedUpdate = true;
    };
  }
  /** 0 — земля в настоящих координатах, 1–3 — вагоны: частица живёт в их осях и едет вместе с ними. */
  readonly frames = [new Matrix4(), new Matrix4(), new Matrix4(), new Matrix4()];
  private readonly carriers: ({ o: Object3D; min: Vector3; max: Vector3 } | undefined)[] = [];
  private inv = new Matrix4();
  /** Вагон i (1–3) и его помещение в своих осях: что родилось внутри, поедет с ним. */
  carry(i: number, o: Object3D, min: Vector3, max: Vector3): void { this.carriers[i] = { o, min, max }; }
  leave(i: number): void { this.carriers[i] = undefined; }
  /** Перевести точку из настоящих координат (p) в оси вагона, если она внутри. Меняет p и d, возвращает номер системы. */
  frameOf(p: Vector3, d?: Vector3): number {
    const o = shared.uOrigin.value;
    for (let i = 1; i < 4; i++) {
      const c = this.carriers[i]; if (!c) continue; this.inv.copy(c.o.matrixWorld).invert(); const x = p.x, y = p.y, z = p.z; p.sub(o).applyMatrix4(this.inv);
      if (p.x > c.min.x && p.x < c.max.x && p.y > c.min.y && p.y < c.max.y && p.z > c.min.z && p.z < c.max.z) { if (d) { const l = d.length(); d.transformDirection(this.inv).multiplyScalar(l); } return i; }
      p.set(x, y, z);
    }
    return 0;
  }
  rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 8) / 16777216; }
  /** Одна частица. Скорость в м/с, size — множитель, life — множитель, floor — высота земли, frame — чьи это координаты: 0 — настоящие, 1–3 — оси вагона. */
  spawn(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1, life = 1, floor = -1e4, frame = 0): void {
    const k = id[kind], l = looks[k]!, d = this.data, o = this.head * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.time;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = (l.life[0] + (l.life[1] - l.life[0]) * this.rnd()) * life;
    d[o + 8] = k + frame * 64; d[o + 9] = this.rnd(); d[o + 10] = size; d[o + 11] = floor;
    this.head = (this.head + 1) % this.capacity; this.fresh++; this.used = Math.max(this.used, this.head || this.capacity);
  }
  set wind(v: { x: number; z: number }) { (this.mesh.material.uniforms.uWind!.value as Vector3).set(v.x, 0, v.z); }
  lamp(i: number, l: Lamp | undefined): void {
    const u = this.mesh.material.uniforms, p = (u.uFire!.value as Vector4[])[i]!, c = (u.uFireC!.value as Color[])[i]!;
    if (!l) { p.w = 0; c.setRGB(0, 0, 0); return; }
    p.set(l.pos.x, l.pos.y, l.pos.z, l.intensity * 0.12); c.copy(this.col.setHex(l.color));
  }
  /** Только новые куски кольца уходят в память видеокарты. */
  commit(px: number): void {
    const u = this.mesh.material.uniforms; u.uTime!.value = this.time; u.uPx!.value = px;
    this.mesh.geometry.instanceCount = this.used; this.mesh.visible = this.used > 0;
    if (!this.fresh) return;
    const r = this.buf.updateRanges as { start: number; count: number }[]; r.length = 0;
    if (this.fresh < this.capacity) {
      const end = this.from + this.fresh, a = Math.min(end, this.capacity);
      this.r1.start = this.from * STRIDE; this.r1.count = (a - this.from) * STRIDE; r.push(this.r1);
      if (end > this.capacity) { this.r2.start = 0; this.r2.count = (end - this.capacity) * STRIDE; r.push(this.r2); }
    }
    this.buf.needsUpdate = true; this.from = this.head; this.fresh = 0;
  }
}
