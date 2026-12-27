/**
 * Порожняк: мёртвый паровоз и два пустых вагона. Огней нет, внутри никого, а целые стёкла запотевают изнутри: состав дышит. Больше ничего странного в нём нет и не добавляем.
 * Второй вагон — тот же, задом наперёд и темнее. Кузова качаются каждый по-своему, тележки держатся рельсов, бортовая дверь ходит на петле, сцепка выбирает зазор и бьёт на разгоне и торможении.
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
/** Что у вагона своё: back — стоит задом наперёд, lean — осел набок, рад; hz — частота качки; joints — длины волн пути, м; phase — чтобы не в ногу. */
interface Way { back: boolean; lean: number; hz: number; joints: readonly [number, number]; phase: number }
/** tint больше единицы: в тумане перевала небо даёт мало, без прибавки с 12 м видно ровное чёрное пятно. */
const CARS: { ids: string; car: Car; tint: [number, number, number]; own: Way }[] = [
  { ids: 'loco-dead', car: { id: 'loco', len: 7.6, half: 1.2, offset: -3.8, bogies: 3.2, floor: 1.05, roof: 3.45 }, tint: [2.6, 2.5, 2.4], own: { back: false, lean: 0, hz: 1.25, joints: [9.1, 5.3], phase: 0 } },
  { ids: 'wagon-dead', car: { id: 'home', len: 10.4, half: 1.25, offset: -13.25, bogies: 6.6, floor: 1.05, roof: 3.55 }, tint: [2.2, 2.1, 2.0], own: { back: false, lean: 0.030, hz: 0.72, joints: [12.7, 7.3], phase: 1.9 } },
  { ids: 'wagon-dead', car: { id: 'shop', len: 10.4, half: 1.25, offset: -24.1, bogies: 6.6, floor: 1.05, roof: 3.55 }, tint: [1.6, 1.45, 1.4], own: { back: true, lean: -0.046, hz: 0.93, joints: [10.9, 6.1], phase: 4.4 } },
];
/** Окна мёртвого вагона: места по длине и выбитые по бортам (x > 0 первым), сзади слева вместо окна дверь. Близнец OUT и WZ в assets/models/src/wagon-dead/car.py. */
const WZ = [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5], OUT: readonly (readonly number[])[] = [[0.7, 3.5], [-3.5, -0.7, 2.1]], DOOR_AT = -2.1;
/** Зазор сцепки в каждую сторону, м; скорость удара, с которой он слышен кузову, м/с. */
const SLACK = 0.13, KNOCK = 0.05;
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
  else {
    // Осколок: номер −2, стекло чистое и не дышит.
    const shard = (s: number, z: number, p: readonly (readonly [number, number])[]): void => { const b = pos.length / 3; for (const [u, v] of p) { pos.push(s * 1.17, 1.9 + v * 0.8, z - s * (u - 0.5) * 0.85); nor.push(s, 0, 0); at.push(u, v, -2); } ix.push(b, b + 1, b + 2); };
    for (const z of WZ) for (const s of [1, -1]) {
      if (s > 0 && z === DOOR_AT) continue; if (!OUT[s > 0 ? 0 : 1]!.includes(z)) { side(s, 2.3, z, 1.15, 0.86, 0.82); continue; }
      const k = 0.16 * Math.sin(z * 9 + s); shard(s, z, [[0, 0], [0.42 + k, 0], [0, 0.52 - k]]); shard(s, z, [[1, 1], [0.70 + k, 1], [1, 0.36 - k]]); shard(s, z, [[0.5 + k, 0], [0.86, 0], [0.74, 0.27 + k]]);
    }
    dark(1.95, 0, 2.24, 1.7, 8.5); // ниже провисшей крыши
  }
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
float inner = step( - 1.5, vPane.z ) * step( vPane.z, - 0.5 );
diffuseColor.rgb = mix( inner > 0.5 ? vec3( 0.002 ) : vec3( 0.006, 0.008, 0.009 ), diffuseColor.rgb, fogged );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = inner > 0.5 ? 1.0 : mix( 0.34, roughness, fogged );'); // чистое стекло тоже мутное: гладкое возвращало игроку его фонарь, и в мёртвой кабине горел огонёк
  };
  m.customProgramCacheKey = () => 'empty-glass'; return m;
}
/** Своя копия дерева вагона: у нашего поезда та же модель, а красим и крутим отдельно. Геометрия общая. */
function copy(o: Object3D, mat: MeshStandardMaterial): Object3D {
  const s = o as Mesh, c = s.isMesh ? new Mesh(s.geometry, mat) : new Group(); c.name = o.name; c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale);
  for (const k of o.children) if (!(k as BatchedMesh).isBatchedMesh && !/^(glass|glow)/.test(named(k))) c.add(copy(k, mat)); return c;
}
interface Step { root: Object3D; batch: Batch | null; roll: { o: Object3D; m: Move; at: Vector3 }[]; /** кузов отдельно от тележек */ body: Group | null; door: Object3D | null }
async function step(id: string, tint: readonly [number, number, number]): Promise<Step | null> {
  const m = await model(id); if (!m) return null; const s = m.info.scale ?? [1, 1, 1]; let map = null; m.root.traverse((o) => { const l = ((o as Mesh).material as MeshStandardMaterial | undefined)?.lightMap; if (l) map = l; });
  // Лампы и топка в запечённом свете погашены: остаётся только улица.
  const mat = surfaceMaterial(await surfaces(m.info.layers ?? 'train'), { lightMap: map, scale: [0, s[1]!, 0] }); mat.color.setRGB(...tint);
  const root = copy(m.root, mat), roll: Step['roll'] = [], seen = new Set<string>(), mv = m.info.mv ?? {}; root.traverse((o) => { if (!o.name.startsWith('mv.') || seen.has(o.name)) return; seen.add(o.name); const k = mv[o.name.slice(3)]; if (k) roll.push({ o, m: k, at: o.position.clone() }); });
  let body: Group | null = null, door: Object3D | null = null;
  if (root.getObjectByName('mv.trucks')) { body = new Group(); body.name = 'body'; for (const o of [...root.children]) if (!/^mv\.(wheel|trucks)/.test(o.name)) body.add(o); root.add(body); door = body.getObjectByName('mv.door') ?? null; }
  const batch = Batch.of(root, mat); root.traverse((o) => { o.castShadow = false; }); return { root, batch, roll, body, door };
}

/** Один экипаж в движении. rel, u — где он в зазоре сцепки относительно паровоза и как быстро; остальное — крен, клевок, дверь и их скорости. */
interface Unit { g: Group; /** место в зазоре и разворот */ inner: Group; /** кузов: стёкла и нутро */ body: Group; car: Car; own: Way; steps: (Step | null)[]; a: number; rel: number; u: number; roll: number; rollV: number; nod: number; nodV: number; door: number; doorV: number }
const TAU = Math.PI * 2, PIVOT = 0.55;

export class Empty implements MonsterView {
  readonly root = new Group();
  /** Путь главы: x, y, z через 4 м. Без него состав стоит прямо за носом. */
  rail: ArrayLike<number> | null = null;
  /** Метров от его носа до нашего хвоста. */
  gap = 1e9;
  readonly ready: Promise<void>;
  private readonly u = { uBreath: { value: 0 }, uMelt: { value: 0 } }; private readonly cars: Unit[] = [];
  private s = -1; private way = 0; private v = 0; private last = 0; private readonly eye = new Vector3(0, 0, 30); private readonly p = newPose(); private readonly head = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; private gone = false;
  constructor() {
    this.root.name = 'deadtrain';
    this.ready = Promise.all(CARS.map(async ({ ids, car, tint, own }, i) => {
      const g = new Group(); g.rotation.order = 'YXZ'; g.position.z = car.offset; this.root.add(g); const inner = new Group(), body = new Group(); inner.rotation.y = own.back ? Math.PI : 0; g.add(inner); inner.add(body);
      const c: Unit = this.cars[i] = { g, inner, body, car, own, steps: [], a: -1, rel: 0, u: 0, roll: own.lean, rollV: 0, nod: 0, nodV: 0, door: 1.1, doorV: 0 };
      const w = new Mesh(panes(i === 0), glassMaterial(this.u, i * 0.271)); w.name = 'empty-glass'; w.castShadow = w.receiveShadow = true; body.add(w);
      c.steps = await Promise.all([ids, `${ids}-lod1`, `${ids}-lod2`].map((id) => step(id, tint))); if (this.gone) return; for (const s of c.steps) if (s) { s.root.visible = false; (s.body ? inner : body).add(s.root); }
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
      c.steps.forEach((s, k) => { if (s) s.root.visible = k === n; }); if (n !== c.a) { c.a = n; this.turn(c); }
    });
  }
  /** Те же формулы, что у нашего поезда в train.ts. */
  private turn(c: Unit): void {
    const s = c.steps[c.a], dir = c.own.back ? -1 : 1; if (!s?.roll.length) return; const w = s.roll.find((r) => r.m.wheel)?.m.wheel ?? 0.35, a = (this.way / w) % (Math.PI * 2);
    for (const { o, m, at } of s.roll) {
      if (o === s.door) continue; if (m.wheel) o.rotation.x = dir * (this.way / m.wheel) % (Math.PI * 2);
      else if (m.crank) { const [r, ph] = m.crank, q = a + ph; o.position.set(at.x, at.y + r * (Math.cos(q) - Math.cos(ph)), at.z + r * (Math.sin(q) - Math.sin(ph))); }
      else if (m.swing) { const [r, len, ph, arm] = m.swing, f = (q: number): number => Math.asin((r * Math.sin(q) + Math.sqrt(len * len - (r * Math.cos(q)) ** 2) - len) / arm); o.rotation.x = f(ph) - f(a + ph); }
      else if (m.rod || m.piston) { const [r, len, ph] = (m.rod ?? m.piston)!, q = a + ph, y = r * Math.cos(q), y0 = r * Math.cos(ph); o.position.z = at.z + r * (Math.sin(q) - Math.sin(ph)) + Math.sqrt(len * len - y * y) - Math.sqrt(len * len - y0 * y0); if (m.rod) o.rotation.x = Math.asin(y / len) - Math.asin(y0 / len); }
      s.batch?.sync(o);
    }
  }
  /** Шаг качки. Сцепка: паровоз взял с места — вагоны ещё стоят, выбирают зазор и получают удар по очереди, на торможении набегают. Удар клюёт кузов и бросает дверь. */
  private shake(dt: number, a: number): void {
    const v = Math.min(1, Math.abs(this.v) / 7); let rel = 0, u = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i]!, o = c.own; let hit = 0;
      if (i) {
        c.u += (-a - 0.5 * c.u) * dt; c.rel += c.u * dt; const lag = rel - c.rel;
        if (Math.abs(lag) > SLACK) { const q = u - c.u; c.rel = rel - Math.sign(lag) * SLACK; if (q * lag > 0) { if (Math.abs(q) > KNOCK) hit = q; c.u = u + 0.22 * q; } }
      } else hit = -a * dt * 0.12;
      rel = c.rel; u = c.u;
      const k = this.way * TAU, soft = i ? 0.030 : 0.008, want = o.lean + soft * v * (Math.sin(k / o.joints[0] + o.phase) + 0.6 * Math.sin(k / o.joints[1] + o.phase * 1.7)), w = o.hz * TAU, z = w * 1.9;
      const ra = w * w * (want - c.roll) - 0.36 * w * c.rollV; c.rollV += ra * dt + hit * 0.05 * (i % 2 ? 1 : -1); c.roll += c.rollV * dt;
      c.nodV += (z * z * (0.005 * v * Math.sin(k / 4.1 + o.phase * 2.3) - c.nod) - 0.30 * z * c.nodV) * dt - hit * 0.16; c.nod += c.nodV * dt;
      // Встречный воздух прижимает дверь, а у вагона задом наперёд распахивает.
      const dir = o.back ? -1 : 1, rest = 1.12 - dir * 0.3 * v + 0.16 * v * Math.sin(k / 17.3 + o.phase); c.doorV += (6.5 * (rest - c.door) - 0.75 * c.doorV - 9 * (c.roll - o.lean) - 0.5 * ra) * dt + dir * hit * 1.7 * Math.sin(c.door + 0.25); c.door += c.doorV * dt;
      if (c.door < 0.08) { c.door = 0.08; c.doorV *= -0.35; } else if (c.door > 1.9) { c.door = 1.9; c.doorV *= -0.35; }
    }
  }
  /** Качку — на узлы. Кузов ходит вокруг шкворня, тележки остаются на рельсах. */
  private pose(): void {
    for (const c of this.cars) {
      const s = c.steps[c.a], b = c.body, dir = c.own.back ? -1 : 1; c.inner.position.z = c.rel; b.rotation.set(c.nod * dir, 0, c.roll * dir); b.position.set(PIVOT * Math.sin(c.roll * dir), 0, -PIVOT * Math.sin(c.nod * dir));
      if (s?.body) { s.body.position.copy(b.position); s.body.quaternion.copy(b.quaternion); if (s.door) s.door.rotation.y = -c.door; s.batch?.sync(s.body); }
    }
  }
  update(dt: number, _lod: Lod): void {
    const { root, rail, u } = this, b = emptyBreath, was = this.way;
    if (rail) {
      const s = nearestS(rail, root.position.x, root.position.z); if (this.s >= 0 && Math.abs(s - this.s) < 20) this.way += s - this.s; this.s = s; railAt(rail, s, this.head);
      const c = Math.cos(root.rotation.y), q = Math.sin(root.rotation.y);
      for (const k of this.cars) { const p = carPose(rail, k.car, s, this.p), dx = p.x - root.position.x, dz = p.z - root.position.z; k.g.position.set(dx * c - dz * q, p.y - root.position.y, dx * q + dz * c); k.g.rotation.set(-p.pitch, p.yaw - root.rotation.y, 0); }
    }
    this.pick(); if (this.way !== was) for (const c of this.cars) this.turn(c);
    // Место приходит с сервера ступеньками: ход берём сглаженный, рывок — из него.
    if (dt > 0) { const t = Math.min(dt, 0.1), raw = Math.max(-16, Math.min(16, (this.way - this.last) / dt)), v0 = this.v; this.last = this.way; this.v += (raw - this.v) * (1 - Math.exp(-t * 5)); const a = Math.max(-3, Math.min(3, (this.v - v0) / t)), n = Math.ceil(t / 0.034); for (let i = 0; i < n; i++) this.shake(t / n, a); }
    this.pose();
    b.on = root.visible && root.parent !== null; b.gap = this.gap; b.period = breathPeriod(this.gap); b.phase = (b.phase + dt / b.period) % 1; b.level = breathAt(b.phase); b.at.copy(root.position);
    u.uBreath.value = b.level; u.uMelt.value = b.phase < EXHALE ? 0 : (b.phase - EXHALE) / (1 - EXHALE);
  }
  dispose(): void { this.gone = true; emptyBreath.on = false; this.root.removeFromParent(); }
}
