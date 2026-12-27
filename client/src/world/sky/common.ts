/** Общее для неба, тумана и погоды: картинка шума, высоты вокруг камеры, свет лучей, цвет неба. Координаты в шейдерах сдвинутые, как у движка. */
import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RGFormat, RepeatWrapping, Vector2, Vector4 } from 'three';
import type { IUniform } from 'three';
import { fogU, fogUniforms, litU } from '../../engine/chunks.ts';
import { shared } from '../../engine/shared.ts';

export { fogU };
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

/** Своё состояние неба, которое нужно туману и погоде. */
export const sky = {
  /** высоты вокруг камеры, ведёт погода */
  tGround: { value: null as DataTexture | null },
  tNoise: { value: null as DataTexture | null },
  /** 0 ясно, 1 сплошные облака. Ставит погода */
  uCover: { value: 0.3 },
  uCloud: { value: new Vector2() },
  /** куда уплыл туман, м */
  uDrift: { value: new Vector2() },
  uMoonColor: { value: new Color('#c4d2de') },
  uDawnLow: { value: new Color('#ffdcae') },
  uDawnHigh: { value: new Color('#a9705a') },
  /** солнце: направление на диск и его сила, 0 — ночь */
  uSun: { value: new Vector4(0, -1, 0, 0) },
  /** сколько осталось от диска луны */
  uDisc: { value: 1 },
  uZenithNight: { value: new Color('#07090c') },
  uZenithDusk: { value: new Color('#39454f') },
  /** силы: дождь, снег, метель, туман у земли */
  uRains: { value: new Vector4() },
};

export function uniforms(own: Record<string, IUniform>): Record<string, IUniform> {
  sky.tNoise.value = noiseMap().tex; sky.tGround.value ??= new GroundWindow(undefined).tex;
  return { ...fogUniforms(), uRoom: litU.uRoom, uRoomInfo: litU.uRoomInfo, ...shared, ...sky, ...own };
}

export const GLSL = /* glsl */ `
uniform sampler2D tNoise, tGround;
uniform vec4 uMoon, uSun, uDawn, uRains, uRoomInfo;
uniform vec4 uBeamPos[3], uBeamDir[3]; uniform vec4 uBeamColor[3]; uniform vec3 uOrigin; uniform mat4 uRoom[3];
#ifndef USE_FOG
uniform vec3 uFogA, uFogB, uFogSun, uFogSunDir;
#endif
uniform vec3 uWind, uMoonColor, uDawnLow, uDawnHigh, uZenithNight, uZenithDusk;
uniform vec2 uCloud, uDrift;
uniform float uTime, uNight, uFlash, uCover, uDisc;
uniform vec4 uCaveA, uCaveB, uCaveTop, uCave; uniform vec3 uCaveHaze;
/* метров до портала изнутри горы, 0 снаружи: та же формула у движка */
float caveAt(vec3 p){
  if (uCave.x <= 0.) return 0.;
  float a = dot(p.xz - uCaveA.xy, uCaveA.zw), b = dot(p.xz - uCaveB.xy, uCaveB.zw), d = min(a, b); vec2 t = a < b ? uCaveTop.xy : uCaveTop.zw;
  return d > 0. && p.y < t.x + (t.y + .03) * d ? d : 0.;
}
float sat(float x){ return clamp(x, 0., 1.); }
/* дымка вдали: только от направления взгляда, та же формула у движка */
vec3 hazeColor(vec3 d){ float s = max(dot(d, uFogSunDir), 0.); s *= s; return mix(uFogA, uFogB, smoothstep(0., .35, d.y)) + uFogSun * (s * s * (.3 + .7 * s * s)); }
/* облака: плотность по направлению */
float cloudAt(vec2 q){ return textureLod(tNoise, q, 0.).r * .68 + textureLod(tNoise, q * 3.1 + uCloud * .7, 0.).r * .32; }
vec2 cloudPlane(vec3 d){ return d.xz / (max(d.y, 0.) + .16) * .085 + uCloud; }
float cloudShape(float n){ float e = mix(.74, .2, uCover); return smoothstep(e, e + .3, n); }
/* небо без звёзд, облаков и диска */
vec3 skyBase(vec3 d){
  float up = smoothstep(0., .07, d.y), m = max(dot(d, uMoon.xyz), 0.);
  vec3 c = mix(hazeColor(d), mix(uZenithDusk, uZenithNight, uNight), smoothstep(.02, .7, d.y));
  c += uMoonColor * uMoon.w * up * (.018 * pow(m, 5.) + .05 * pow(m, 28.));
  if (uDawn.w > .001) {
    float w = uDawn.w, a = sat(dot(normalize(d.xz + 1e-5), uDawn.xz) * .5 + .5), y = max(d.y, 0.);
    float side = pow(a, mix(34., 5., w)), band = exp(-y / mix(.028, .13, w)) * mix(smoothstep(0., .018, d.y), exp(min(d.y, 0.) * 9.), smoothstep(.2, .4, w));
    c += (mix(uDawnHigh, uDawnLow, exp(-y / mix(.014, .06, w)) * (.35 + .65 * w)) * band + uDawnHigh * .12 * w * exp(-y * 4.) * up) * side * mix(.35, 1.5, w);
  }
  return c + vec3(.55, .75, .8) * uFlash * .22 * up;
}
/* свет фонаря и прожектора в точке */
vec3 beamAt(vec3 p){
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) if (uBeamPos[i].w > 0.) {
    vec3 v = p - uBeamPos[i].xyz; float d = length(v), k = sat(1. - d / uBeamPos[i].w), e = uBeamDir[i].w;
    c += uBeamColor[i].rgb * smoothstep(e, mix(e, 1., .6), dot(v, uBeamDir[i].xyz) / max(d, .01)) * k * k / (1. + d * d * .05);
  }
  return c;
}
/* 0 внутри вагона, 1 снаружи */
float outside(vec3 p){
  float o = 1.;
  int n = int(uRoomInfo.x + .5);
  for (int i = 0; i < 3; i++) { if (i >= n) break; vec3 q = abs((uRoom[i] * vec4(p, 1.)).xyz); o *= smoothstep(.99, 1.04, max(q.x, max(q.y, q.z))); }
  return o;
}
/* под открытым небом: не в вагоне и не в тоннеле */
float openSky(vec3 p){ return outside(p) * (1. - step(.001, caveAt(p))); }
/* R высота земли или воды, G глубина воды */
vec2 groundAt(vec2 p){ return textureLod(tGround, (p + uOrigin.xz) / 128., 0.).rg; }
`;
