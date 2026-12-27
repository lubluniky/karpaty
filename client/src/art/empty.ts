/**
 * Порожняк: мёртвый паровоз и два пустых вагона. Огней нет, внутри никого, а целые стёкла запотевают изнутри: состав дышит. Больше ничего странного в нём нет и не добавляем.
 * root стоит на рельсе у носа, вперёд +Z. Игра даёт rail (вагоны сами ложатся на путь, колёса крутятся от пройденного) и gap (метров до нашего хвоста: близко — дышит чаще).
 */
import { BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RedFormat, RepeatWrapping, Vector3, type BatchedMesh, type Object3D } from 'three';
import { carPose, newPose, railAt, type Car } from '../net/rail.ts';
import { nearestS } from '../world/data.ts';
import { model, named, surfaces, type Move } from './assets.ts';
import { Batch } from './batch.ts';
import { surfaceMaterial } from './surface.ts';
import type { Lod, MonsterView } from './types.ts';

/** Дыхание для звука и всех, кому нужно. phase 0–1: до EXHALE выдох (пар растёт), дальше вдох (тает). level 0–1 — сколько пара на стекле. */
export const emptyBreath = { on: false, phase: 0, level: 0, period: 5.2, gap: 1e9, at: new Vector3() };
export const EXHALE = 0.34;
/** Цикл, с: спокойный, у самого хвоста; метры, где начинает частить и где чаще некуда. */
const CALM = 5.2, FAST = 3.5, FROM = 22, TO = 8;
/** Ступень проще — дальше этих метров от середины вагона. Ближняя у паровоза короткая: весь состав держим в 60 тыс. */
const FAR = [[13, 45], [20, 45], [20, 45]] as const;
const CARS: { ids: string; car: Car; tint: [number, number, number] }[] = [
  { ids: 'loco-dead', car: { id: 'loco', len: 7.6, half: 1.2, offset: -3.8, bogies: 3.2, floor: 1.05, roof: 3.45 }, tint: [1, 1, 1] },
  { ids: 'wagon-ext', car: { id: 'home', len: 10.4, half: 1.25, offset: -13.25, bogies: 6.6, floor: 1.05, roof: 3.55 }, tint: [0.52, 0.36, 0.28] },
  { ids: 'wagon-ext', car: { id: 'shop', len: 10.4, half: 1.25, offset: -24.1, bogies: 6.6, floor: 1.05, roof: 3.55 }, tint: [0.44, 0.33, 0.27] },
];
const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
export const breathAt = (phase: number): number => (phase < EXHALE ? smooth(phase / EXHALE) : 1 - smooth((phase - EXHALE) / (1 - EXHALE)));
export const breathPeriod = (gap: number): number => FAST + (CALM - FAST) * smooth((gap - TO) / (FROM - TO));

/** Клочья: бесшовный шум, один на все стёкла. */
let clouds: DataTexture | null = null;
function noise(): DataTexture {
  if (clouds) return clouds; const N = 128, px = new Uint8Array(N * N), h = (x: number, y: number, n: number): number => { const s = Math.sin(((x + n) % n) * 127.1 + ((y + n) % n) * 311.7 + n) * 43758.5453; return s - Math.floor(s); };
  const v = (x: number, y: number, n: number): number => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (h(i, j, n) * (1 - a) + h(i + 1, j, n) * a) * (1 - b) + (h(i, j + 1, n) * (1 - a) + h(i + 1, j + 1, n) * a) * b; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (const [n, k] of [[6, 0.5], [13, 0.28], [29, 0.14], [61, 0.08]] as const) s += k * v(x / N * n, y / N * n, n); px[y * N + x] = 255 * Math.min(1, Math.max(0, (s - 0.5) * 1.9 + 0.5)); }
  clouds = new DataTexture(px, N, N, RedFormat); clouds.wrapS = clouds.wrapT = RepeatWrapping; clouds.magFilter = LinearFilter; clouds.minFilter = LinearMipmapLinearFilter; clouds.generateMipmaps = true; clouds.needsUpdate = true; return clouds;
}
/** Стёкла и чёрное нутро вагона одной сеткой. aPane: место на стекле 0–1 и номер; у нутра номер −1. */
function panes(loco: boolean): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], ix: number[] = []; let n = 0;
  const quad = (c: number[], u: number[], v: number[], o: number[], id: number): void => { const b = pos.length / 3; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) { pos.push(...[0, 1, 2].map((k) => c[k]! + u[k]! * (i - 0.5) + v[k]! * (j - 0.5))); nor.push(...o); at.push(i, j, id); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const side = (s: number, y: number, z: number, x: number, w: number, h: number): void => quad([s * x, y, z], [0, 0, -s * w], [0, h, 0], [s, 0, 0], n++);
  const dark = (y: number, z: number, w: number, h: number, l: number): void => { for (const s of [-1, 1]) { quad([s * w / 2, y, z], [0, 0, -s * l], [0, h, 0], [s, 0, 0], -1); quad([0, y, z + s * l / 2], [s * w, 0, 0], [0, h, 0], [0, 0, s], -1); quad([0, y + s * h / 2, z], [w, 0, 0], [0, 0, -s * l], [0, s, 0], -1); } };
  if (loco) { for (const s of [-1, 1]) { quad([s * 0.535, 2.785, -0.956], [0.99, 0, 0], [0, 0.81, 0], [0, 0, 1], n++); side(s, 2.305, -1.35, 1.136, 0.5, 0.69); quad([s * 0.74, 2.6, -3.322], [-0.38, 0, 0], [0, 0.48, 0], [0, 0, -1], n++); } dark(2.1, -2.14, 2.2, 2.2, 2.3); }
  else { for (const z of [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5]) for (const s of [-1, 1]) side(s, 2.3, z, 1.15, 0.86, 0.82); dark(2.15, 0, 2.24, 2.1, 8.5); }
  const g = new BufferGeometry(), f = (a: number[]): BufferAttribute => new BufferAttribute(new Float32Array(a), 3); g.setAttribute('position', f(pos)); g.setAttribute('normal', f(nor)); g.setAttribute('aPane', f(at)); g.setIndex(ix); return g;
}
function glassMaterial(u: { uBreath: { value: number }; uMelt: { value: number } }, shift: number): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ name: 'empty-glass', color: 0x56646a, roughness: 0.95 });
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, u, { uClouds: { value: noise() }, uShift: { value: shift } });
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPane;\nvarying vec3 vPane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = aPane;');
    // Пар садится от углов и снизу, к середине верха доходит последним. Пока тает, по нему сбегают капли.
    p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPane;\nuniform sampler2D uClouds;\nuniform float uBreath, uMelt, uShift;')
      .replace('#include <color_fragment>', `float fogged = 0.0;
if ( vPane.z > - 0.5 ) {
  vec2 q = vPane.xy, e = 1.0 - abs( q * 2.0 - 1.0 ), s = vec2( floor( vPane.z + 0.5 ) * 0.377 + uShift, floor( vPane.z + 0.5 ) * 0.619 );
  float far = min( 0.12 + q.y * 0.95, 0.10 + ( e.x + e.y ) * 0.62 ), c = texture2D( uClouds, q * vec2( 0.62, 0.58 ) + s ).r, run = texture2D( uClouds, vec2( q.x * 0.9 + s.x, q.y * 0.03 + s.y ) ).r;
  float drop = smoothstep( 0.60, 0.68, run ) * smoothstep( 0.0, 0.5, uMelt + 0.35 - q.y * 0.4 ) * 0.55;
  fogged = smoothstep( 0.0, 0.34, uBreath * 1.16 - far - ( c - 0.5 ) * 1.05 - 0.06 - drop ) * smoothstep( 0.0, 0.12, uBreath ) * ( 0.80 + 0.35 * ( c - 0.5 ) );
}
diffuseColor.rgb = mix( vPane.z < - 0.5 ? vec3( 0.002 ) : vec3( 0.006, 0.008, 0.009 ), diffuseColor.rgb, fogged );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPane.z < - 0.5 ? 1.0 : mix( 0.07, roughness, fogged );');
  };
  m.customProgramCacheKey = () => 'empty-glass'; return m;
}
/** Своя копия дерева вагона: у нашего поезда та же модель, а красим и крутим отдельно. Геометрия общая. */
function copy(o: Object3D, mat: MeshStandardMaterial): Object3D {
  const s = o as Mesh, c = s.isMesh ? new Mesh(s.geometry, mat) : new Group(); c.name = o.name; c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale);
  for (const k of o.children) if (!(k as BatchedMesh).isBatchedMesh && !/^(glass|glow)/.test(named(k))) c.add(copy(k, mat)); return c;
}
interface Step { root: Object3D; batch: Batch | null; roll: { o: Object3D; m: Move; at: Vector3 }[] }
async function step(id: string, tint: readonly [number, number, number]): Promise<Step | null> {
  const m = await model(id); if (!m) return null; const s = m.info.scale ?? [1, 1, 1]; let map = null; m.root.traverse((o) => { const l = ((o as Mesh).material as MeshStandardMaterial | undefined)?.lightMap; if (l) map = l; });
  // Лампы и топка в запечённом свете погашены: остаётся только улица.
  const mat = surfaceMaterial(await surfaces(m.info.layers ?? 'train'), { lightMap: map, scale: [0, s[1]!, 0] }); mat.color.setRGB(...tint);
  const root = copy(m.root, mat), roll: Step['roll'] = [], seen = new Set<string>(), mv = m.info.mv ?? {}; root.traverse((o) => { if (!o.name.startsWith('mv.') || seen.has(o.name)) return; seen.add(o.name); const k = mv[o.name.slice(3)]; if (k) roll.push({ o, m: k, at: o.position.clone() }); });
  const batch = Batch.of(root, mat); root.traverse((o) => { o.castShadow = false; }); return { root, batch, roll };
}

export class Empty implements MonsterView {
  readonly root = new Group();
  /** Путь главы: x, y, z через 4 м. Без него состав стоит прямо за носом. */
  rail: ArrayLike<number> | null = null;
  /** Метров от его носа до нашего хвоста. */
  gap = 1e9;
  readonly ready: Promise<void>;
  private readonly u = { uBreath: { value: 0 }, uMelt: { value: 0 } }; private readonly cars: { g: Group; car: Car; steps: (Step | null)[]; a: number }[] = [];
  private s = -1; private way = 0; private readonly eye = new Vector3(0, 0, 30); private readonly p = newPose(); private readonly head = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; private gone = false;
  constructor() {
    this.root.name = 'deadtrain';
    this.ready = Promise.all(CARS.map(async ({ ids, car, tint }, i) => {
      const g = new Group(); g.rotation.order = 'YXZ'; g.position.z = car.offset; this.root.add(g); const c = { g, car, steps: [] as (Step | null)[], a: -1 }; this.cars[i] = c;
      const w = new Mesh(panes(i === 0), glassMaterial(this.u, i * 0.271)); w.name = 'empty-glass'; w.castShadow = w.receiveShadow = true; g.add(w);
      c.steps = await Promise.all([ids, `${ids}-lod1`, `${ids}-lod2`].map((id) => step(id, tint))); if (this.gone) return; for (const s of c.steps) if (s) { s.root.visible = false; g.add(s.root); }
    })).then(() => { this.pick(); });
  }
  setState(): void {}
  /** Игра зовёт и тогда, когда убирает состав: дыхание смолкает, следующий update включит его снова. */
  setDissolve(k: number): void { this.root.visible = k < 0.5; emptyBreath.on = false; }
  /** Глаза игрока в осях root. */
  look(at: Vector3 | null): void { if (at) this.eye.copy(at); else this.eye.set(0, 0, 60); }
  /** Сколько колёса проехали; игра зовёт сама, если пути нет (песочница). */
  roll(ds: number): void { this.way += ds; }
  private pick(): void {
    this.cars.forEach((c, i) => {
      const d = c.g.position.distanceTo(this.eye), f = FAR[i]!; let n = d > f[1] ? 2 : d > f[0] ? 1 : 0; while (n && !c.steps[n]) n--;
      c.steps.forEach((s, k) => { if (s) s.root.visible = k === n; }); if (n !== c.a) { c.a = n; this.turn(c.steps[n]); }
    });
  }
  /** Те же формулы, что у нашего поезда в train.ts. */
  private turn(s: Step | null | undefined): void {
    if (!s?.roll.length) return; const w = s.roll.find((r) => r.m.wheel)?.m.wheel ?? 0.35, a = (this.way / w) % (Math.PI * 2);
    for (const { o, m, at } of s.roll) {
      if (m.wheel) o.rotation.x = (this.way / m.wheel) % (Math.PI * 2);
      else if (m.crank) { const [r, ph] = m.crank, q = a + ph; o.position.set(at.x, at.y + r * (Math.cos(q) - Math.cos(ph)), at.z + r * (Math.sin(q) - Math.sin(ph))); }
      else if (m.swing) { const [r, len, ph, arm] = m.swing, f = (q: number): number => Math.asin((r * Math.sin(q) + Math.sqrt(len * len - (r * Math.cos(q)) ** 2) - len) / arm); o.rotation.x = f(ph) - f(a + ph); }
      else if (m.rod || m.piston) { const [r, len, ph] = (m.rod ?? m.piston)!, q = a + ph, y = r * Math.cos(q), y0 = r * Math.cos(ph); o.position.z = at.z + r * (Math.sin(q) - Math.sin(ph)) + Math.sqrt(len * len - y * y) - Math.sqrt(len * len - y0 * y0); if (m.rod) o.rotation.x = Math.asin(y / len) - Math.asin(y0 / len); }
      s.batch?.sync(o);
    }
  }
  update(dt: number, _lod: Lod): void {
    const { root, rail, u } = this, b = emptyBreath, was = this.way;
    if (rail) {
      const s = nearestS(rail, root.position.x, root.position.z); if (this.s >= 0 && Math.abs(s - this.s) < 20) this.way += s - this.s; this.s = s; railAt(rail, s, this.head);
      const c = Math.cos(root.rotation.y), q = Math.sin(root.rotation.y);
      for (const k of this.cars) { const p = carPose(rail, k.car, s, this.p), dx = p.x - root.position.x, dz = p.z - root.position.z; k.g.position.set(dx * c - dz * q, p.y - root.position.y, dx * q + dz * c); k.g.rotation.set(-p.pitch, p.yaw - root.rotation.y, 0); }
    }
    this.pick(); if (this.way !== was) for (const c of this.cars) this.turn(c.steps[c.a]);
    b.on = root.visible && root.parent !== null; b.gap = this.gap; b.period = breathPeriod(this.gap); b.phase = (b.phase + dt / b.period) % 1; b.level = breathAt(b.phase); b.at.copy(root.position);
    u.uBreath.value = b.level; u.uMelt.value = b.phase < EXHALE ? 0 : (b.phase - EXHALE) / (1 - EXHALE);
  }
  dispose(): void { this.gone = true; emptyBreath.on = false; this.root.removeFromParent(); }
}
