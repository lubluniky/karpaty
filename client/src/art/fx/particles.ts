/**
 * Все частицы игры в одном вызове отрисовки. Процессор только записывает рождение частицы в кольцо,
 * дальше её путь целиком считает вершинный шейдер по формуле от времени: в кадре ничего не перебирается и не создаётся.
 */
import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, Sphere, Vector3, Vector4,
} from 'three';
import { atlas, CELL } from './atlas.ts';

interface Look {
  cell: number; cells?: number;
  /** рост вверх положительный */ g: number; drag: number; turb?: number; wind?: number;
  size: [number, number]; stretch?: number; spin?: number;
  a: [string, number]; b?: [string, number];
  /** 1 — светится, 0 — обычная, со светом сцены */ glow: number; alpha?: number;
  fade?: [number, number]; life: [number, number]; lit?: number; twinkle?: number;
}

/** Виды частиц. Порядок и есть номер вида в шейдере. */
export const LOOKS = {
  spark: { cell: CELL.streak, g: 0.75, drag: 0.7, turb: 0.55, wind: 0.8, size: [0.017, 0.006], stretch: 0.030, a: ['#ffb057', 9], b: ['#e8330c', 3], glow: 1, fade: [0.02, 0.55], life: [0.9, 2.6], twinkle: 0.5 },
  ember: { cell: CELL.glow, g: 0.32, drag: 1.1, turb: 0.8, wind: 1, size: [0.026, 0.010], a: ['#ff8a2b', 7], b: ['#c51d06', 2], glow: 1, fade: [0.05, 0.5], life: [2.2, 5], twinkle: 0.7 },
  smoke: { cell: CELL.smokeA, cells: 2, g: 0.42, drag: 0.5, turb: 0.16, wind: 1, size: [0.28, 1.25], spin: 0.35, a: ['#5b5551', 1], b: ['#31484a', 1], glow: 0.12, alpha: 0.20, fade: [0.22, 0.75], life: [3.2, 5.5], lit: 1.4 },
  mist: { cell: CELL.smokeA, cells: 2, g: 0, drag: 1, turb: 0.25, wind: 0.05, size: [3.2, 4.2], spin: 0.02, a: ['#5f9a97', 1], glow: 0.35, alpha: 0.10, fade: [0.2, 0.3], life: [14, 22], lit: 0.5 },
} satisfies Record<string, Look>;

export type Kind = keyof typeof LOOKS;
const names = Object.keys(LOOKS) as Kind[];
const looks = names.map((n) => LOOKS[n] as Look);
const id = Object.fromEntries(names.map((n, i) => [n, i])) as Record<Kind, number>;
const STRIDE = 12;

const vert = /* glsl */ `
attribute vec4 p0, p1, p2; // место+рождение; скорость+жизнь; вид, зерно, размер, пол
uniform vec4 K[KINDS * 6];
uniform float uTime, uPx;
uniform vec3 uWind, uAmb;
uniform vec4 uFire[4]; uniform vec3 uFireC[4];
varying vec2 vUv; varying vec4 vC; varying vec3 vE;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  float age = uTime - p0.w, u = age / p1.w;
  if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int k = int(p2.x) * 6;
  vec4 A = K[k], B = K[k + 1], C = K[k + 2], D = K[k + 3], E = K[k + 4], F = K[k + 5];
  float sd = p2.y, dr = A.y, e = exp(-dr * age), s1 = (1.0 - e) / dr;
  vec3 g = vec3(0.0, A.x, 0.0) + uWind * A.w * dr, vt = g / dr;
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
  al *= smoothstep(0.25, 1.1, -mv.z / max(size, 0.4));
  vec3 col = mix(C.rgb, D.rgb, u);
  if (F.z > 0.0) col *= 1.0 - F.z * 0.5 * (1.0 + sin(age * (9.0 + 14.0 * h1(sd + 2.0)) + ph));
  if (E.z > 0.0) {
    vec3 li = uAmb;
    for (int i = 0; i < 4; i++) { vec3 d = uFire[i].xyz - pos; li += uFireC[i] * uFire[i].w / (0.35 + dot(d, d)); }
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
      K.push(new Vector4(l.cell, l.cells ?? 1, l.lit ?? 0, l.size[1] > l.size[0] ? 1 : 0), new Vector4(0, l.fade?.[1] ?? 0.3, l.twinkle ?? 0, l.glow));
    }
    const m = new ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, premultipliedAlpha: true, toneMapped: false, defines: { KINDS: looks.length },
      uniforms: {
        K: { value: K }, uTime: { value: 0 }, uPx: { value: 1000 }, uWind: { value: new Vector3() }, uAmb: { value: new Color(0.10, 0.17, 0.18) }, uAtlas: { value: atlas() },
        uFire: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] }, uFireC: { value: [new Color(), new Color(), new Color(), new Color()] },
      },
    });
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; this.mesh.name = 'fx-particles';
  }
  rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 8) / 16777216; }
  /** Одна частица. Скорость в м/с, size — множитель, life — множитель, floor — высота земли. */
  spawn(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1, life = 1, floor = -1e4): void {
    const k = id[kind], l = looks[k]!, d = this.data, o = this.head * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.time;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = (l.life[0] + (l.life[1] - l.life[0]) * this.rnd()) * life;
    d[o + 8] = k; d[o + 9] = this.rnd(); d[o + 10] = size; d[o + 11] = floor;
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
