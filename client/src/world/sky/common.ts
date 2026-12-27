/** Общее для неба, воды и погоды: картинка шума, карта поверхности, функции цвета неба. */
import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RGFormat, RepeatWrapping, UniformsLib, UniformsUtils, Matrix4, Vector2, Vector3, Vector4 } from 'three';
import type { IUniform } from 'three';
import { shared } from '../../engine/shared.ts';
import type { WorldData } from '../data.ts';

export const N = 256;
let noise: { data: Uint8Array; tex: DataTexture } | undefined;

/** Бесшовный шум 256²: R крупные облака, G мелкая рвань, BA наклон ряби. Считается один раз. */
export function noiseMap() {
  if (noise) return noise;
  const lattice = (seed: number, n: number) => {
    const a = new Float32Array(n * n);
    for (let i = 0; i < a.length; i++) { let t = Math.imul(i + 1, 374761393) + Math.imul(seed, 668265263) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); a[i] = ((t ^ (t >>> 16)) >>> 0) / 4294967296; }
    return a;
  };
  const layer = (out: Float32Array, seed: number, n: number, w: number) => {
    const g = lattice(seed, n), k = n / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, j = fy | 0, b = fy - j, v = b * b * b * (b * (b * 6 - 15) + 10), r0 = j * n, r1 = ((j + 1) % n) * n;
      for (let x = 0; x < N; x++) {
        const fx = x * k, i = fx | 0, a = fx - i, u = a * a * a * (a * (a * 6 - 15) + 10), i1 = (i + 1) % n;
        out[y * N + x]! += w * ((g[r0 + i]! * (1 - u) + g[r0 + i1]! * u) * (1 - v) + (g[r1 + i]! * (1 - u) + g[r1 + i1]! * u) * v);
      }
    }
  };
  const field = (seed: number, from: number, octaves: number, gain: number) => {
    const f = new Float32Array(N * N);
    for (let o = 0, w = 1, n = from; o < octaves; o++, w *= gain, n *= 2) layer(f, seed + o, n, w);
    let lo = Infinity, hi = -Infinity;
    for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < f.length; i++) f[i] = (f[i]! - lo) / (hi - lo);
    return f;
  };
  const big = field(11, 4, 6, 0.52), fine = field(31, 16, 4, 0.6), wave = field(53, 8, 4, 0.5), data = new Uint8Array(N * N * 4);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = wave[y * N + ((x + 1) % N)]! - wave[y * N + ((x + N - 1) % N)]!, dy = wave[((y + 1) % N) * N + x]! - wave[((y + N - 1) % N) * N + x]!;
    data[i * 4] = byte(big[i]!); data[i * 4 + 1] = byte(fine[i]!); data[i * 4 + 2] = byte(0.5 + dx * 4); data[i * 4 + 3] = byte(0.5 + dy * 4);
  }
  const tex = new DataTexture(data, N, N, RGBAFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return (noise = { data, tex });
}

/** Тот же шум на процессоре, канал R: облакам нужно знать, закрыли ли они луну. */
export function noiseAt(u: number, v: number, channel = 0): number {
  const d = noiseMap().data, x = (u - Math.floor(u)) * N - 0.5, y = (v - Math.floor(v)) * N - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const at = (p: number, q: number) => d[(((q + N) % N) * N + ((p + N) % N)) * 4 + channel]! / 255;
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

export interface Surface {
  size: number;
  /** RG половинной точности: высота поверхности (земля или вода), глубина со знаком (на берегу минус) */
  ground: DataTexture;
  /** R до берега /16 м, G запас, BA течение */
  water: DataTexture;
  /** уровень воды в клетке, NaN — воды рядом нет */
  level: Float32Array;
  /** 1 — вода, 2 — суша у воды, куда уровень продолжен */
  wet: Uint8Array;
  bed: Float32Array;
}
const surfaces = new WeakMap<WorldData, Surface>();

export function surfaceOf(d: WorldData): Surface {
  const had = surfaces.get(d);
  if (had) return had;
  const n = d.size, c = n * n, bed = new Float32Array(c), level = new Float32Array(c).fill(NaN), wet = new Uint8Array(c), H = d.heights, m = n + 1, fixed = new Uint8Array(c);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * m + i; bed[j * n + i] = (H[k]! + H[k + 1]! + H[k + m]! + H[k + m + 1]!) / 4; }
  if (d.depth) {
    for (let k = 0; k < c; k++) if (d.depth[k]! > 0) { wet[k] = 1; level[k] = bed[k]! + d.depth[k]! / 20; }
    // Глубина записана шагом 5 см. Самый частый уровень водоёма делаем ровным, склоны ручья сглаживаем.
    const seen = new Uint8Array(c), queue = new Int32Array(c), bins = new Map<number, number>();
    for (let s = 0; s < c; s++) {
      if (!wet[s] || seen[s]) continue;
      let a = 0, b = 0; queue[b++] = s; seen[s] = 1; bins.clear();
      while (a < b) {
        const k = queue[a++]!, x = k % n, q = Math.round(level[k]! * 20); bins.set(q, (bins.get(q) ?? 0) + 1);
        for (const o of [x > 0 ? k - 1 : -1, x < n - 1 ? k + 1 : -1, k - n, k + n]) if (o >= 0 && o < c && wet[o] && !seen[o]) { seen[o] = 1; queue[b++] = o; }
      }
      let best = 0, mode = 0; for (const [q, v] of bins) if (v > best) { best = v; mode = q; }
      for (let t = 0; t < b; t++) { const k = queue[t]!; if (Math.abs(level[k]! - mode / 20) < 0.13) { level[k] = mode / 20; fixed[k] = 1; } }
    }
    const spread = (into: number) => {
      const add: number[] = [];
      for (let k = 0; k < c; k++) if (!wet[k]) {
        const x = k % n; let v = 0, w = 0;
        for (const o of [x > 0 ? k - 1 : -1, x < n - 1 ? k + 1 : -1, k - n, k + n]) if (o >= 0 && o < c && wet[o]) { v += level[o]!; w++; }
        if (w) add.push(k, v / w);
      }
      for (let t = 0; t < add.length; t += 2) { level[add[t]!] = add[t + 1]!; wet[add[t]!] = into; }
    };
    for (let r = 0; r < 4; r++) spread(2);
    for (let r = 0; r < 6; r++) for (let k = n; k < c - n; k++) if (wet[k] && !fixed[k]) {
      let v = level[k]! * 2, w = 2; for (const o of [k - 1, k + 1, k - n, k + n]) if (wet[o]) { v += level[o]!; w++; } level[k] = v / w;
    }
  }
  // Расстояние до берега в два прохода.
  const far = new Float32Array(c);
  for (let k = 0; k < c; k++) far[k] = wet[k] === 1 ? 99 : 0;
  for (let k = n + 1; k < c; k++) far[k] = Math.min(far[k]!, far[k - 1]! + 1, far[k - n]! + 1, far[k - n - 1]! + 1.41, far[k - n + 1]! + 1.41);
  for (let k = c - n - 2; k >= 0; k--) far[k] = Math.min(far[k]!, far[k + 1]! + 1, far[k + n]! + 1, far[k + n + 1]! + 1.41, far[k + n - 1]! + 1.41);
  const g = new Uint16Array(c * 2), w = new Uint8Array(c * 4), half = DataUtils.toHalfFloat;
  for (let k = 0; k < c; k++) {
    const l = level[k]!, dry = Number.isNaN(l);
    g[k * 2] = half(dry ? bed[k]! : Math.max(bed[k]!, l)); g[k * 2 + 1] = half(dry ? -4 : l - bed[k]!);
    let fx = 0, fz = 0;
    if (!dry && !fixed[k] && k > n * 2 && k < c - n * 2) { const e = (o: number) => (Number.isNaN(level[o]!) ? l : level[o]!); fx = e(k - 2) - e(k + 2); fz = e(k - 2 * n) - e(k + 2 * n); const s = Math.hypot(fx, fz), q = s > 0 ? Math.min(1, 0.25 + s * 6) * Math.min(1, s * 60) / s : 0; fx *= q; fz *= q; }
    w[k * 4] = Math.min(255, far[k]! * 16); w[k * 4 + 2] = Math.round(127.5 + fx * 127); w[k * 4 + 3] = Math.round(127.5 + fz * 127);
  }
  const ground = new DataTexture(g, n, n, RGFormat, HalfFloatType), water = new DataTexture(w, n, n, RGBAFormat);
  for (const t of [ground, water]) { t.magFilter = t.minFilter = LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; }
  const s: Surface = { size: n, ground, water, level, wet, bed };
  surfaces.set(d, s);
  return s;
}

/** Откуда погода узнаёт высоту: подходит World, подходит и заглушка. water — глубина воды. */
export interface Ground { height(x: number, z: number): number; water?(x: number, z: number): number }

/** Окно 128×128 м вокруг камеры: R высота поверхности, G глубина воды (на суше −4). Едет за камерой, за кадр дописывает только новые строки. */
export class GroundWindow {
  static readonly SIZE = 128;
  private readonly data = new Uint16Array(GroundWindow.SIZE ** 2 * 2);
  readonly tex = new DataTexture(this.data, GroundWindow.SIZE, GroundWindow.SIZE, RGFormat, HalfFloatType);
  private x = NaN; private z = NaN;
  constructor(private readonly g: Ground | undefined) {
    const t = this.tex, h = DataUtils.toHalfFloat(-4); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = t.minFilter = LinearFilter; t.generateMipmaps = false;
    for (let i = 1; i < this.data.length; i += 2) this.data[i] = h; t.needsUpdate = true;
  }
  private put(i: number, j: number): void {
    const n = GroundWindow.SIZE, g = this.g!, y = g.height(i + 0.5, j + 0.5), w = g.water?.(i + 0.5, j + 0.5) ?? 0, k = ((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 2;
    this.data[k] = DataUtils.toHalfFloat(y + w); this.data[k + 1] = DataUtils.toHalfFloat(w > 0 ? w : -4);
  }
  update(cx: number, cz: number): void {
    if (!this.g) return;
    const n = GroundWindow.SIZE, h = n / 2, x = Math.floor(cx), z = Math.floor(cz), dx = x - this.x, dz = z - this.z;
    if (dx === 0 && dz === 0) return;
    if (!(Math.abs(dx) + Math.abs(dz) < 24)) for (let j = z - h; j < z + h; j++) for (let i = x - h; i < x + h; i++) this.put(i, j);
    else {
      for (let i = dx > 0 ? x + h - dx : x - h, e = i + Math.abs(dx); i < e; i++) for (let j = z - h; j < z + h; j++) this.put(i, j);
      for (let j = dz > 0 ? z + h - dz : z - h, e = j + Math.abs(dz); j < e; j++) for (let i = x - h; i < x + h; i++) this.put(i, j);
    }
    this.x = x; this.z = z; this.tex.needsUpdate = true;
  }
  /** Землю под нами поменяли: перечитать всё окно. */
  reset(): void { this.x = NaN; }
}

/** Своё состояние неба, которое нужно и воде, и погоде. */
export const sky = {
  tNoise: { value: null as DataTexture | null },
  /** 0 ясно, 1 сплошные облака. Ставит погода */
  uCover: { value: 0.3 },
  uCloud: { value: new Vector2() },
  /** цвет огня, линейный */
  uFireColor: { value: new Color('#ff7a2c') },
  uMoonColor: { value: new Color('#c4d2de') },
  uDawnLow: { value: new Color('#ffc98f') },
  uDawnHigh: { value: new Color('#c9603f') },
  uZenithNight: { value: new Color('#07090c') },
  uZenithDusk: { value: new Color('#39454f') },
  /** силы: дождь, снег, метель, туман у земли */
  uRains: { value: new Vector4() },
};

/** Лучи: 0 фонарь, 1 прожектор. Появятся такие же имена в shared — возьмутся оттуда. */
export const beams = {
  /** место и дальность, 0 — выключен */
  uBeamPos: { value: [new Vector4(), new Vector4()] },
  /** направление и косинус внешнего края */
  uBeamDir: { value: [new Vector4(0, 0, 1, 0.9), new Vector4(0, 0, 1, 0.9)] },
  /** линейный цвет × сила */
  uBeamColor: { value: [new Color(0, 0, 0), new Color(0, 0, 0)] },
};
/** Коробки паровоза и вагонов: внутри нет ни тумана, ни осадков. */
export const shelter = {
  uBox: { value: [new Matrix4(), new Matrix4(), new Matrix4()] },
  uHalf: { value: [new Vector3(-1, -1, -1), new Vector3(-1, -1, -1), new Vector3(-1, -1, -1)] },
};

export function uniforms(own: Record<string, IUniform>): Record<string, IUniform> {
  sky.tNoise.value = noiseMap().tex;
  return { ...UniformsUtils.clone(UniformsLib.fog), ...beams, ...shelter, ...shared, ...sky, ...own };
}

export const GLSL = /* glsl */ `
uniform sampler2D tNoise;
uniform vec4 uMoon, uDawn, uFire, uRains;
uniform vec4 uBeamPos[2], uBeamDir[2]; uniform vec3 uBeamColor[2]; uniform mat4 uBox[3]; uniform vec3 uHalf[3];
#ifndef USE_FOG
uniform vec3 uFogA, uFogB;
#endif
uniform vec3 uWind, uFireColor, uMoonColor, uDawnLow, uDawnHigh, uZenithNight, uZenithDusk;
uniform vec2 uCloud;
uniform float uTime, uNight, uFlash, uCover;
float sat(float x){ return clamp(x, 0., 1.); }
/* дымка вдали: только от направления взгляда, та же формула у движка */
vec3 hazeColor(vec3 d){ return mix(uFogA, uFogB, smoothstep(0., .35, d.y)); }
/* облака: плотность по направлению */
float cloudAt(vec2 q){ return textureLod(tNoise, q, 0.).r * .68 + textureLod(tNoise, q * 3.1 + uCloud * .7, 0.).r * .32; }
vec2 cloudPlane(vec3 d){ return d.xz / (max(d.y, 0.) + .16) * .085 + uCloud; }
float cloudShape(float n){ float e = mix(.74, .2, uCover); return smoothstep(e, e + .3, n); }
/* небо без звёзд, облаков и диска: его же отражает вода */
vec3 skyBase(vec3 d){
  float up = smoothstep(0., .07, d.y), m = max(dot(d, uMoon.xyz), 0.);
  vec3 c = mix(hazeColor(d), mix(uZenithDusk, uZenithNight, uNight), smoothstep(.02, .7, d.y));
  c += uMoonColor * uMoon.w * up * (.018 * pow(m, 5.) + .05 * pow(m, 28.));
  if (uDawn.w > .001) {
    float w = uDawn.w, a = dot(normalize(d.xz + 1e-5), uDawn.xz) * .5 + .5, y = max(d.y, 0.);
    float side = pow(a, mix(34., 5., w)), band = exp(-y / mix(.028, .13, w)) * smoothstep(0., .018, d.y);
    c += (mix(uDawnHigh, uDawnLow, exp(-y / mix(.014, .06, w)) * (.35 + .65 * w)) * band + uDawnHigh * .12 * w * exp(-y * 4.) * up) * side * mix(.35, 1.5, w);
  }
  return c + vec3(.55, .75, .8) * uFlash * .22 * up;
}
/* свет фонаря и прожектора в точке */
vec3 beamAt(vec3 p){
  vec3 c = vec3(0.);
  for (int i = 0; i < 2; i++) if (uBeamPos[i].w > 0.) {
    vec3 v = p - uBeamPos[i].xyz; float d = length(v), k = sat(1. - d / uBeamPos[i].w), e = uBeamDir[i].w;
    c += uBeamColor[i] * smoothstep(e, mix(e, 1., .6), dot(v, uBeamDir[i].xyz) / max(d, .01)) * k * k / (1. + d * d * .012);
  }
  return c;
}
/* 0 внутри вагона, 1 снаружи */
float outside(vec3 p){
  float o = 1.;
  for (int i = 0; i < 3; i++) if (uHalf[i].x > 0.) { vec3 q = abs((uBox[i] * vec4(p, 1.)).xyz) - uHalf[i]; o *= smoothstep(0., .12, max(q.x, max(q.y, q.z))); }
  return o;
}
/* тепло костра в точке */
float fireAt(vec3 p){ vec3 q = p - uFire.xyz; float r = max(uFire.w, .01), k = sat(1. - dot(q, q) / (r * r)); return uFire.w > 0. ? k * k / (1. + dot(q, q) * .09) : 0.; }
`;
