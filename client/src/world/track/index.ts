/**
 * Узкоколейка 0,76: насыпь, шпалы, рельсы, стыки, щебень. Звено 4 м одно на весь путь, вершинный шейдер гнёт его по кривой railAt,
 * поэтому грузить на ходу нечего: каждый кадр собирается список видимых звеньев. Устройства ставятся по точкам файла мира с полем s:
 * bridge* (r — половина длины), crossing*, semaphore*, switch* (смещение точки вбок — сторона тупика); столбы — предметы вида pole.
 * points — стрелка со своей ветвью через stub1, stub2… до упора buffer; рычаг у неё игровой, поэтому рядом только фонарь.
 */
import { DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, Matrix4, Mesh, MeshStandardMaterial, Sphere, Vector3, type InstancedBufferGeometry } from 'three';
import type { Engine, Light, System } from '../../engine/types.ts';
import { heightAt, nearestS, railAt, RAIL_STEP, TILE, tileAt, type RailPose, type WorldData } from '../data.ts';
import { ground } from '../ground.ts';
import { shared } from '../../engine/shared.ts';
import { FRAG, FRAG_MAP, FRAG_NORMAL, FRAG_WET, VERT, wetUniforms } from './glsl.ts';
import { createDevices, SHUT, SIGNAL, STAND, type Kind, type Lamp, type Thing } from './kit.ts';
import { bedY, link, rubble, span } from './shape.ts';
import { away, SIDING, through, type Knot } from './siding.ts';
import { uRainWet } from '../wet/knob.ts';

export { GAUGE } from './shape.ts';
export interface Track extends System {
  readonly root: Group; readonly material: MeshStandardMaterial;
  /** Все устройства у пути: для проверки габарита. */
  readonly things: readonly Thing[];
  /** своё в прошлом кадре */
  readonly stats: { calls: number; tris: number };
  /** Стрелка: 0 прямо, 1 в тупик, между ними остряки на полпути. Весь ход занимает секунду. Фонарь зелёный, только когда остряк прижат к прямому. */
  setSwitch(name: string, way: number): void;
  /** Семафор: true — путь открыт, зелёный. */
  setSignal(name: string, open: boolean): void;
}

/** До скольких метров какая подробность. Камни кончаются плавно, поэтому у них две границы. Где путей два, всё ближе в PAIR раз. */
const NEAR = 3, MID = 18, FAR = 160, STONES = 5, BOULDERS = 11, PAIR = 0.5;

/** Путь: главный или боковой. Массивы по звеньям: flag — 1 без щебня, 2 без шпал, 4 сбоку другой путь, 8 тянется под него; grow — насколько тянется. */
interface Line { A: Float64Array; n: number; from: number; id: number; flag: Uint8Array; grow: Float32Array; near: Float32Array; blade: Int8Array; by: (Thing | null)[] }
/** Перевод остряков, с. */
const BLADE = 0.9;

interface Batch { geo: InstancedBufferGeometry; m: Mesh; a: InstancedBufferAttribute[]; n: number }

/** Рельсы за последней точкой пути: прямо по готовой насыпи, пока она есть, но не дальше FAR. Поезд туда не едет, это только видно из кабины. */
export function onward(d: WorldData): number[] {
  const r = Array.from(d.rail), n = r.length, dx = r[n - 3]! - r[n - 6]!, dy = r[n - 2]! - r[n - 5]!, dz = r[n - 1]! - r[n - 4]!, gap = (x: number, y: number, z: number) => tileAt(d, x, z) < 0 ? NaN : y - heightAt(d, x, z), bed = gap(r[n - 3]!, r[n - 2]!, r[n - 1]!);
  for (let i = 1; i <= FAR / RAIL_STEP; i++) { const x = r[n - 3]! + dx * i, y = r[n - 2]! + dy * i, z = r[n - 1]! + dz * i; if (!(Math.abs(gap(x, y, z) - bed) < 0.3)) break; r.push(x, y, z); }
  return r;
}

export function createTrack(d: WorldData): Track {
  const root = new Group(), g = ground(), pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; root.name = 'track';
  const lay = (rail: ArrayLike<number>, from: number, id: number): Line => {
    const n = rail.length / 3 - 1, A = new Float64Array((n + 1) * 5); for (let i = 0; i <= n; i++) { railAt(rail, i * RAIL_STEP, pose); A.set([pose.x, pose.y, pose.z, pose.yaw, pose.grade], i * 5); }
    return { A, n, from, id, flag: new Uint8Array(n), grow: new Float32Array(n + 1), near: new Float32Array(n).fill(1), blade: new Int8Array(n), by: Array.from({ length: n }, () => null) };
  };
  const main = lay(onward(d), 0, 0), lines = [main], things: Thing[] = [], lights: { l: Light; t: Thing; lamp: Lamp }[] = [], bridge = new Uint8Array(main.n), L = (d.rail.length / 3 - 1) * RAIL_STEP;
  const each = (kind: string, f: (name: string, s: number, side: number, r: number) => void) => { for (const [k, p] of Object.entries(d.points)) if (k.startsWith(kind) && p.s !== undefined) { railAt(d.rail, p.s, pose); f(k, p.s, (p.x - pose.x) * Math.cos(pose.yaw) - (p.z - pose.z) * Math.sin(pose.yaw), p.r); } };
  /** Поставить у главного пути: s, вбок x, вверх y. */
  const set = (kind: Kind, name: string, s: number, x: number, y: number, no = 0): Thing => { railAt(d.rail, s, pose); const t: Thing = { kind, name, x: pose.x + Math.cos(pose.yaw) * x, y: pose.y + y, z: pose.z - Math.sin(pose.yaw) * x, yaw: pose.yaw, scale: 1, state: 0, want: 0, no, r: 0 }; things.push(t); return t; };
  const shine = (t: Thing, x: number, y: number, z: number, size: number, power: number) => {
    const c = Math.cos(t.yaw), q = Math.sin(t.yaw), lamp: Lamp = { x: t.x + c * x + q * z, y: t.y + y, z: t.z - q * x + c * z, color: [1, 0.05, 0.015], size, yaw: t.kind === 'stand' || t.kind === 'dwarf' ? 9 : t.yaw };
    if (t.kind === 'stand' || t.kind === 'dwarf') lamp.color = [0.03, 0.8, 0.3];
    lights.push({ t, lamp, l: { kind: 'point', pos: new Vector3(lamp.x - q * 0.8, lamp.y - 0.1, lamp.z - c * 0.8), color: t.kind === 'stand' || t.kind === 'dwarf' ? 0x1cff6a : 0xff1c0a, intensity: power, range: 24 } });
  };
  each('bridge', (_k, s, _x, r) => { for (let i = Math.max(0, Math.floor((s - r) / RAIL_STEP)); i < Math.min(main.n, (s + r) / RAIL_STEP); i++) { bridge[i] = r > 40 ? 2 : 1; main.flag[i]! |= 1; } });
  each('semaphore', (k, s, x) => shine(set('semaphore', k, s, Math.abs(x) > 1.5 ? x : -2.35, 0), SIGNAL.x, SIGNAL.y, SIGNAL.z - 0.03, 1.7, 3.5));
  each('crossing', (k, s) => { set('crossing', k, s, 0, 0); });
  /** Ветвь от стрелки k в точке at: way — уход вбок (всегда ≥ 0), len — длина. */
  const branch = (k: string, at: number, side: 1 | -1, way: (u: number) => number, len: number, kind: Kind, stop?: { x: number; z: number; yaw: number }) => {
    const i0 = Math.round(at / RAIL_STEP), m = Math.ceil(len / RAIL_STEP), rail = new Float32Array((m + 2) * 3); if (i0 < 1 || (i0 + m) * RAIL_STEP > L) return;
    for (let i = 0; i < m + 2; i++) { const u = (i - 1) * RAIL_STEP, o = way(u) * side; railAt(d.rail, i0 * RAIL_STEP + u, pose); rail.set([pose.x + Math.cos(pose.yaw) * o, pose.y - (u > 0 ? 0.004 : 0), pose.z - Math.sin(pose.yaw) * o], i * 3); }
    const q = lay(rail, 1, 5000 * lines.length), t = set(kind, k, i0 * RAIL_STEP + 0.3, 0, 0, -1); if (side > 0) t.yaw += Math.PI;
    q.blade[1] = -side; main.blade[i0] = side; q.by[1] = main.by[i0] = t; lines.push(q); q.near.fill(PAIR); main.near.fill(PAIR, Math.max(0, i0 - 2), i0 + m + 2); shine(t, STAND.x, STAND.lamp, -0.09, 0.5, 2.5);
    for (let i = 0; i < m; i++) {
      const o = way((i + 1) * RAIL_STEP), own = way(i * RAIL_STEP) > 1.45, a = i0 + i; if (own && way(i * RAIL_STEP) > 5) break;
      main.flag[a]! |= 4; main.grow[a] ||= 1e-3 * side; main.grow[a + 1] = 1e-3 * side;
      if (!own) { q.flag[i + 1] = 3; main.flag[a]! |= 8; main.grow[a] = way(i * RAIL_STEP) * side || 1e-3 * side; main.grow[a + 1] = o * side; }
    }
    const j = q.n * 5, end = q.A, b: Thing = { kind: 'buffer', name: `${k}-end`, x: stop?.x ?? end[j]!, y: end[j + 1]!, z: stop?.z ?? end[j + 2]!, yaw: stop?.yaw ?? end[j + 3]!, scale: 1, state: 0, want: 0, no: 0, r: 0 }; things.push(b); shine(b, 0, 0.98, -0.25, 0.6, 2);
  };
  each('switch', (k, at, x) => branch(k, at, x < 0 ? -1 : 1, away, SIDING, 'stand'));
  each('points', (k, at) => {
    const knots: Knot[] = [[0, 0]], i0 = Math.round(at / RAIL_STEP) * RAIL_STEP, end = d.points.buffer; let side: 1 | -1 = 1; if (!end) return;
    for (const p of [...Object.keys(d.points).filter((n) => /^stub\d+$/.test(n)).sort().map((n) => d.points[n]!), end]) {
      const s = nearestS(d.rail, p.x, p.z); railAt(d.rail, s, pose); const o = (p.x - pose.x) * Math.cos(pose.yaw) - (p.z - pose.z) * Math.sin(pose.yaw); side = o < 0 ? -1 : 1;
      knots.push(p === end ? [s - i0, Math.abs(o), Math.tan((p.yaw - Math.PI - pose.yaw) * side)] : [s - i0, Math.abs(o)]);
    }
    branch(k, at, side, through(knots), knots.at(-1)![0], 'dwarf', { x: end.x, z: end.z, yaw: end.yaw - Math.PI });
  });
  for (let s = 100; s < L; s += 100) if (!bridge[Math.floor(s / RAIL_STEP)] && !main.by[Math.round(s / RAIL_STEP)]) set('picket', `pk${s / 100}`, s, -1.95, bedY(1.95) + 0.12, s / 100);
  // Столбы лежат в файле мира, провода идут от столба к столбу.
  const wires: { a: Thing; b: Thing }[] = [], kind = d.types.indexOf('pole'), row: { t: Thing; s: number }[] = [];
  if (kind >= 0) for (let i = 0; i < d.count; i++) if (d.type[i] === kind) { const s = nearestS(d.rail, d.x[i]!, d.z[i]!); railAt(d.rail, s, pose); const t: Thing = { kind: 'pole', name: '', x: d.x[i]!, y: d.y[i]!, z: d.z[i]!, yaw: pose.yaw, scale: 1, state: 0, want: 0, no: i % 97, r: 0 }; things.push(t); row.push({ t, s }); }
  row.sort((a, b) => a.s - b.s); for (let i = 1; i < row.length; i++) if (row[i]!.s - row[i - 1]!.s < 90) wires.push({ a: row[i - 1]!.t, b: row[i]!.t });

  const uniforms = { tGround: g.color, tGroundN: g.normal, kEye: { value: new Vector3() }, kPix: { value: 0.0016 }, uSnowy: shared.uSnowy, uOrigin: shared.uOrigin, uRainWet, ...wetUniforms };
  const material = new MeshStandardMaterial({ color: 0xffffff });
  material.customProgramCacheKey = () => 'kintseva-track';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float kTime, kPix;\n${VERT}`)
      .replace('#include <beginnormal_vertex>', 'vec3 bentN; vec3 transformed = bend(bentN); vec3 objectNormal = bentN;').replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', FRAG_MAP).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL).replace('#include <emissivemap_fragment>', FRAG_WET);
  };

  const batch = (name: string, geo: InstancedBufferGeometry, cap: number): Batch => {
    const a = ['aA', 'aB', 'aC', 'aD', 'aE'].map((k) => { const q = new InstancedBufferAttribute(new Float32Array(cap * 4), 4); q.setUsage(DynamicDrawUsage); geo.setAttribute(k, q); return q; }), m = new Mesh(geo, material);
    m.name = name; m.frustumCulled = false; m.receiveShadow = true; root.add(m); geo.instanceCount = 0; return { geo, m, a, n: 0 };
  };
  const links = ([0, 1, 2] as const).map((l) => batch(`track-${l}`, link(l), Math.ceil(FAR * 2 / RAIL_STEP) + 24)), small = batch('track-stones', rubble(false), 40), large = batch('track-boulders', rubble(true), 80), deck = bridge.some((b) => b > 0) ? batch('track-bridge', span(), 48) : null, all = deck ? [...links, small, large, deck] : [...links, small, large], kit = createDevices(root, things, wires); kit.lamps.push(...lights.map((q) => q.lamp));
  const frustum = new Frustum(), vp = new Matrix4(), inv = new Matrix4(), eye = new Vector3(), ball = new Sphere(new Vector3(), 3.6);
  let bx = 0, bz = 0;
  /** Добавить звено i; для камней cell — метр внутри него, near…far — где они тают. */
  const put = (q: Batch, w: Line, i: number, cell: number, near: number, far: number) => {
    const A = w.A, o = q.n++ * 4, j = i * 5, a = q.a[0]!.array, b = q.a[1]!.array, c = q.a[2]!.array, e = q.a[3]!.array, h = q.a[4]!.array, t = w.by[i];
    a[o] = A[j]! - bx; a[o + 1] = A[j + 1]!; a[o + 2] = A[j + 2]! - bz; a[o + 3] = A[j + 3]!;
    b[o] = A[j + 5]! - bx; b[o + 1] = A[j + 6]!; b[o + 2] = A[j + 7]! - bz; b[o + 3] = A[j + 8]!;
    c[o] = i + w.id; c[o + 1] = A[j + 4]!; c[o + 2] = A[j + 9]!; c[o + 3] = 0; e[o] = cell; e[o + 1] = near; e[o + 2] = far; e[o + 3] = 0;
    h[o] = w.flag[i]!; h[o + 1] = t ? w.blade[i]! * (1 + (w === main ? t.state : 1 - t.state)) : 0; h[o + 2] = w.grow[i]!; h[o + 3] = w.grow[i + 1]!;
  };
  const stats = { calls: 0, tris: 0 };
  return {
    root, material, things, stats,
    setSwitch(name, way) { for (const t of things) if ((t.kind === 'stand' || t.kind === 'dwarf') && t.name === name) t.want = way; },
    setSignal(name, open) { for (const t of things) if (t.kind === 'semaphore' && t.name === name) t.want = open ? 1 : 0; },
    async init(e) { ((e as { world?: Group }).world ?? e.scene).add(root); for (const q of lights) e.light?.(q.l); await g.load(Math.min(8, e.renderer.capabilities.getMaxAnisotropy()), e.renderer); },
    update(dt: number, e: Engine) {
      for (let i = 0; i < lights.length; i++) {
        const { t, l, lamp } = lights[i]!; if (t.state === t.want) continue; const v = dt / BLADE; t.state = t.state < t.want ? Math.min(t.want, t.state + v) : Math.max(t.want, t.state - v);
        const go = t.kind === 'semaphore' ? t.state >= 0.5 : t.state < SHUT; l.color = go ? 0x1cff6a : 0xff1c0a; lamp.color[0] = go ? 0.03 : 1; lamp.color[1] = go ? 0.8 : 0.05; lamp.color[2] = go ? 0.3 : 0.015;
      }
      // Всё считаем в осях родителя: движок сдвигает мир, а песочница может его и повернуть.
      const c = e.camera, home = root.parent; if (!home) return;
      c.updateMatrixWorld(); home.updateWorldMatrix(true, false); inv.copy(home.matrixWorld).invert(); eye.setFromMatrixPosition(c.matrixWorld).applyMatrix4(inv);
      vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).multiply(home.matrixWorld); frustum.setFromProjectionMatrix(vp);
      bx = Math.round(eye.x / TILE) * TILE; bz = Math.round(eye.z / TILE) * TILE; root.position.set(bx, 0, bz); root.updateMatrixWorld(true);
      uniforms.kEye.value.set(eye.x - bx, eye.y, eye.z - bz); uniforms.kPix.value = 1.1 / (c.projectionMatrix.elements[5]! * Math.max(300, e.renderer.domElement.height) * 0.5);
      const s = nearestS(d.rail, eye.x, eye.z);
      // С вагона камешек не разглядеть: глаза выше 2,35 м над рельсом — мелкая щебёнка уступает грубой, к 2,6 м вся.
      const low = Math.min(1, Math.max(0, (2.6 - eye.y + main.A[Math.min(main.n - 1, Math.max(0, Math.floor(s / RAIL_STEP))) * 5 + 1]!) / 0.25));
      for (const q of all) q.n = 0;
      for (let w = 0; w < lines.length; w++) {
        const q = lines[w]!, A = q.A, i0 = w ? q.from : Math.max(0, Math.floor((s - FAR) / RAIL_STEP)), i1 = w ? q.n - 1 : Math.min(q.n - 1, Math.floor((s + FAR) / RAIL_STEP));
        for (let i = i0; i <= i1; i++) {
          const j = i * 5; ball.center.set((A[j]! + A[j + 5]!) / 2, A[j + 1]!, (A[j + 2]! + A[j + 7]!) / 2); const x = ball.center.x - eye.x, y = ball.center.y - eye.y, z = ball.center.z - eye.z, far = Math.max(0, Math.sqrt(x * x + y * y + z * z) - 2);
          if (far > FAR || !frustum.intersectsSphere(ball)) continue;
          const z0 = q.near[i]!, stones = STONES * z0 * low, boulders = BOULDERS * z0;
          put(links[far < NEAR * z0 ? 0 : far < MID * z0 ? 1 : 2]!, q, i, 0, 0, 0); if (!w && deck && bridge[i] && (bridge[i] === 1 || far < 56) && deck.n < 48) put(deck, q, i, 0, 0, 0);
          if (far < boulders && !(q.flag[i]! & 1)) for (let k = 0; k < 4; k++) {
            const t = (k + 0.5) / 4, x = A[j]! + (A[j + 5]! - A[j]!) * t - eye.x, y = A[j + 1]! - eye.y, z = A[j + 2]! + (A[j + 7]! - A[j + 2]!) * t - eye.z, m = Math.sqrt(x * x + y * y + z * z);
            if (low && m < stones + 0.6) { if (small.n < 40) put(small, q, i, k, stones * 0.5, stones + 1); } else if (m < boulders && large.n < 80) put(large, q, i, k, boulders * 0.5, boulders + 1);
          }
        }
      }
      stats.calls = stats.tris = 0;
      for (const q of all) { if (q.n) { stats.calls++; stats.tris += q.n * q.geo.index!.count / 3; } q.geo.instanceCount = q.n; q.m.visible = q.n > 0; if (q.n) for (let k = 0; k < 5; k++) q.a[k]!.needsUpdate = true; }
      kit.update(bx, bz, eye.x, eye.z, frustum, uniforms.kPix.value, stats);
    },
    dispose() { root.removeFromParent(); for (const q of all) q.geo.dispose(); kit.dispose(); material.dispose(); },
  };
}
