import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Quaternion, Vector3, type BufferGeometry, type InstancedBufferAttribute } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Engine } from '../../engine/types.ts';
import { fakeWorld, heightAt, nearestS, parseWorld, railAt, railLength, type RailPose, type WorldData, type WorldFile } from '../data.ts';
import { createTrack, onward } from './index.ts';
import { MAKE } from './kit.ts';
import { away, lever, through } from './siding.ts';

// Цифры пикетов рисуются на canvas: в node хватает пустышки.
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => undefined, set: () => true }) }) };
globalThis.fetch = () => new Promise(() => { /* текстур в node нет */ });

const CALLS = 12, TRIS = 40_000, file = (n: number, e: string) => new URL(`../../../../assets/world/ch${n}.${e}`, import.meta.url);
const real = (n: number): WorldData => { const b = readFileSync(file(n, 'bin')); return parseWorld(JSON.parse(readFileSync(file(n, 'json'), 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const chapters = [1, 2, 3, 4, 5].filter((n) => existsSync(file(n, 'json')) && existsSync(file(n, 'bin')));

function setup(d: WorldData) {
  const track = createTrack(d), world = new Group(), camera = new PerspectiveCamera(60, 1194 / 834, 0.05, 400), pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
  world.add(track.root); camera.rotation.order = 'YXZ'; const e = { camera, renderer: { domElement: { height: 1668 } } } as unknown as Engine;
  /** Кадр: место, вбок, вверх, поворот от хода, наклон. */
  const look = (s: number, x: number, up: number, yaw: number, pitch: number, dt = 1 / 60) => { railAt(d.rail, s, pose); camera.position.set(pose.x + Math.cos(pose.yaw) * x, pose.y + up, pose.z - Math.sin(pose.yaw) * x); camera.rotation.set(pitch, pose.yaw + yaw + Math.PI, 0); track.update!(dt, e); };
  return { track, look };
}
/** Всё, что могло бы завестись на ходу: объекты сцены, геометрия, массивы на видеокарту. */
function things(root: Group): unknown[] {
  const all: unknown[] = []; root.traverse((o) => { all.push(o); const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as BufferGeometry; all.push(g, m.material, g.index?.array); for (const a of Object.values(g.attributes)) all.push(a, (a as InstancedBufferAttribute).array); if (o instanceof InstancedMesh) all.push(o.instanceMatrix.array); });
  return all;
}

for (const n of chapters) {
  test(`глава ${n}: весь путь укладывается в ${CALLS} вызовов и ${TRIS} треугольников`, (t) => {
    const d = real(n), { track, look } = setup(d), L = railLength(d.rail), top = { calls: 0, tris: 0, at: '' };
    for (let s = 2; s < L - 2; s += 3) for (const [x, up, yaw, pitch] of [[0.1, 1.73, 0, -0.23], [0.1, 1.73, Math.PI, -0.23], [-0.62, 2.67, 0, -0.14], [4.2, 0.9, -1.08, -0.09]] as const) {
      look(s, x, up, yaw, pitch); const { calls, tris } = track.stats; if (tris > top.tris) { top.tris = tris; top.at = `s=${s} x=${x} yaw=${yaw.toFixed(1)}`; } top.calls = Math.max(top.calls, calls);
    }
    t.diagnostic(`худшее: ${top.calls} вызовов, ${top.tris} треугольников (${top.at})`); assert.ok(top.calls <= CALLS && top.tris <= TRIS, JSON.stringify(top));
  });
  test(`глава ${n}: проезд 600 м на 14 м/с не заводит ни одного объекта`, (t) => {
    const d = real(n), { track, look } = setup(d), from = Math.min(400, railLength(d.rail) - 610), run = (a: number, b: number) => { let worst = 0; for (let s = a; s < b; s += 14 / 60) { const q = performance.now(); look(s, -0.62, 2.67, 0, -0.14); worst = Math.max(worst, performance.now() - q); } return worst; };
    run(from, from + 60); const before = things(track.root), time = performance.now(), worst = run(from, from + 600), mean = (performance.now() - time) / (600 * 60 / 14), after = things(track.root);
    assert.equal(after.length, before.length); for (let i = 0; i < before.length; i++) assert.ok(before[i] === after[i], `подменён объект ${i}`);
    t.diagnostic(`update в среднем ${mean.toFixed(3)} мс, худший кадр ${worst.toFixed(2)} мс`); assert.ok(mean < 1, `медленно: ${mean} мс`);
  });
}

test('стрелка и семафор переходят за секунду и меняют цвет огня', () => {
  const d = fakeWorld(), at = (s: number, x: number) => { const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; railAt(d.rail, s, p); return { x: p.x + Math.cos(p.yaw) * x, z: p.z - Math.sin(p.yaw) * x, yaw: p.yaw, r: 2, s }; };
  d.points['switch1'] = at(40, 1); d.points['semaphore1'] = at(60, 0); const { track, look } = setup(d), lights: { color: number }[] = [];
  void Promise.resolve(track.init!({ world: new Group(), light: (l: { color: number }) => lights.push(l), renderer: { capabilities: { getMaxAnisotropy: () => 1 } } } as unknown as Engine)).catch(() => { /* текстур в node нет */ });
  const red = () => lights.map((l) => l.color === 0xff1c0a); assert.deepEqual(red(), [true, false, true]); // семафор закрыт, стрелка прямо, упор
  track.setSwitch('switch1', 1); track.setSignal('semaphore1', true); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, true, true]);
  track.setSwitch('switch1', 0.3); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, true, true]); // рукоять не довели
  track.setSwitch('switch1', 0); for (let i = 0; i < 60; i++) look(20, 0, 1.7, 0, 0); assert.deepEqual(red(), [false, false, true]);
});

/** Борт вагона 1,25 м (data/train.json), крыша 3,55 м. Ближе GAP к борту ничего, станок стрелки ещё дальше. */
const SIDE = 1.25, GAP = 0.4, ROOF = 3.7;
/** Самое близкое к оси главного пути место: вбок от оси и вверх от рельса. Считаем только то, что на высоте вагона. */
function nearest(d: WorldData, each: (hit: (x: number, y: number, z: number, r?: number) => void) => void): { side: number; y: number; s: number } {
  const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, best = { side: 1e9, y: 0, s: 0 };
  each((x, y, z, r = 0) => { const s = nearestS(d.rail, x, z); if (s <= 0 || s >= railLength(d.rail)) return; railAt(d.rail, s, p); const up = y - p.y, side = Math.hypot(x - p.x, z - p.z) - r; if (up > 0.05 && up < ROOF && side < best.side) { best.side = side; best.y = up; best.s = s; } });
  return best;
}
for (const n of chapters) test(`глава ${n}: весь путь свободен, до борта не меньше ${GAP} м`, (t) => {
  const d = real(n), { track } = setup(d), low: string[] = [];
  for (const kind of Object.keys(MAKE) as (keyof typeof MAKE)[]) {
    const g = MAKE[kind](), p = g.getAttribute('position'), a = g.getAttribute('aPart'), list = track.things.filter((q) => q.kind === kind && !q.name.endsWith('-end')); if (!list.length) continue;
    const b = nearest(d, (hit) => { for (const q of list) for (const state of kind === 'semaphore' || kind === 'stand' ? [0, 0.5, 1] : [0]) for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i); const z = p.getZ(i), c = Math.cos(q.yaw), s = Math.sin(q.yaw); if (a.getX(i) > 2.5) { const w = a.getW(i) * state, u = x - a.getY(i), v = y - a.getZ(i); x = a.getY(i) + u * Math.cos(w) - v * Math.sin(w); y = a.getZ(i) + u * Math.sin(w) + v * Math.cos(w); }
      if (y > ROOF + 1.5) continue; hit(q.x + c * x + s * z, q.y + y, q.z - s * x + c * z);
    } });
    const need = SIDE + (kind === 'stand' || kind === 'dwarf' ? 0.6 : GAP); t.diagnostic(`${kind} ×${list.length}: до борта ${(b.side - SIDE).toFixed(2)} м (s=${b.s.toFixed(0)}, y=${b.y.toFixed(2)})`); if (b.side < need) low.push(`${kind}: ${b.side.toFixed(2)} м от оси на s=${b.s.toFixed(0)}`);
  }
  // Предметы мира: стволы, пни, камни. Трава, папоротник и поросль поезду не помеха.
  const soft = new Set(['fern', 'sapling']), o = nearest(d, (hit) => { for (let i = 0; i < d.count; i++) if (!soft.has(d.types[d.type[i]!]!)) hit(d.x[i]!, Math.max(d.y[i]!, 0) + 0.5, d.z[i]!, d.radius[d.type[i]!]! * d.scale[i]!); });
  t.diagnostic(`предметы: до борта ${(o.side - SIDE).toFixed(2)} м (s=${o.s.toFixed(0)})`); if (o.side < SIDE + GAP) low.push(`предмет: ${o.side.toFixed(2)} м от оси на s=${o.s.toFixed(0)}`);
  assert.deepEqual(low, []);
});
for (const n of chapters) for (const at of real(n).places) test(`глава ${n}: постройка ${at.id} не задевает поезд`, async (t) => {
  const d = real(n), at0 = new URL('../../../../assets/world/places/', import.meta.url), model = (JSON.parse(readFileSync(new URL(`${at.id}.json`, at0), 'utf8')) as { model?: string }).model ?? at.id; // дома посёлка — одна модель на всех
  const v = await shape(new URL(`${model}.glb`, at0)), c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  const b = nearest(d, (hit) => { for (let i = 0; i < v.length; i += 3) hit(at.x + c * v[i]! + s * v[i + 2]!, at.y + v[i + 1]!, at.z - s * v[i]! + c * v[i + 2]!); });
  t.diagnostic(`до борта ${(b.side - SIDE).toFixed(2)} м (s=${b.s.toFixed(0)}, y=${b.y.toFixed(2)})`);
  // Настил платформы ниже пола вагона, с него шагают в дверь: ему нужна только щель. Сейчас она 3 см.
  assert.ok(b.side >= SIDE + (at.id === 'platform' ? 0.02 : GAP), `${b.side.toFixed(2)} м от оси, y=${b.y.toFixed(2)}`);
});
/** Вещи, которые ставит сервер (server/internal/rules/scene_look.go, dress): точка мира, сдвиг вдоль её осей, свой поворот. */
interface Prop { id: string; type: string; frame?: number; point?: string; at?: [number, number, number]; yaw?: number }
for (const n of chapters) test(`глава ${n}: вещи сервера не ближе ${GAP} м к борту`, async (t) => {
  const d = real(n), low: string[] = [], { props = [] } = JSON.parse(readFileSync(new URL(`../../../../data/chapters/ch${n}.json`, import.meta.url), 'utf8')) as { props?: Prop[] };
  for (const q of props) {
    const o = q.point ? d.points[q.point] : undefined, f = new URL(`../../../../assets/models/props/${q.type}.glb`, import.meta.url); if (q.frame || !o || !existsSync(f)) continue;
    const [ax, ay, az] = q.at ?? [0, 0, 0], yaw = o.yaw ?? 0, x = o.x + ax * Math.cos(yaw) + az * Math.sin(yaw), z = o.z + az * Math.cos(yaw) - ax * Math.sin(yaw), y = heightAt(d, x, z) + ay, w = yaw + (q.yaw ?? 0), c = Math.cos(w), s = Math.sin(w), v = await shape(f, q.type === 'gate' ? 'mv.gate' : ''); // створ ворот стоит поперёк пути нарочно и уходит вверх, проверяем только раму
    // Подвижное качается вокруг своей оси и дальше модели не уходит больше чем на вынос: берём модель как стоит.
    const b = nearest(d, (hit) => { for (let i = 0; i < v.length; i += 3) hit(x + c * v[i]! + s * v[i + 2]!, y + v[i + 1]!, z - s * v[i]! + c * v[i + 2]!); });
    if (b.side > 50) continue; t.diagnostic(`${q.id} (${q.type}): до борта ${(b.side - SIDE).toFixed(2)} м (s=${b.s.toFixed(0)}, y=${b.y.toFixed(2)})`); if (b.side < SIDE + GAP) low.push(`${q.id}: ${b.side.toFixed(2)} м от оси, y=${b.y.toFixed(2)}`);
  }
  assert.deepEqual(low, []);
});
/** Вершины модели в её метрах. Сжатие meshopt, координаты целые: распаковываем сами, картинок в node нет. */
async function shape(file: URL, skip = ''): Promise<number[]> {
  await MeshoptDecoder.ready; const b = readFileSync(file), n = b.readUInt32LE(12), bin = b.subarray(20 + n + 8), out: number[] = [], m = new Matrix4(), v = new Vector3();
  interface Node { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] }
  interface View { extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }
  const j = JSON.parse(b.subarray(20, 20 + n).toString()) as { scene?: number; scenes: { nodes: number[] }[]; nodes: Node[]; meshes: { primitives: { attributes: { POSITION: number } }[] }[]; accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; normalized?: boolean }[]; bufferViews: View[] };
  const walk = (i: number, up: Matrix4) => {
    const q = j.nodes[i]!; if (skip && q.name === skip) return; const w = q.matrix ? new Matrix4().fromArray(q.matrix) : new Matrix4().compose(new Vector3(...(q.translation ?? [0, 0, 0])), new Quaternion(...(q.rotation ?? [0, 0, 0, 1])), new Vector3(...(q.scale ?? [1, 1, 1]))); w.premultiply(up);
    if (q.mesh !== undefined) for (const r of j.meshes[q.mesh]!.primitives) {
      const a = j.accessors[r.attributes.POSITION]!, e = j.bufferViews[a.bufferView]!.extensions!.EXT_meshopt_compression!, raw = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(raw, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter ?? 'NONE');
      const g = new DataView(raw.buffer), f = a.componentType === 5126, k = a.normalized ? (a.componentType === 5122 ? 32767 : 65535) : 1, get = (o: number) => (f ? g.getFloat32(o, true) : a.componentType === 5122 ? g.getInt16(o, true) / k : g.getUint16(o, true) / k), z = f ? 4 : 2;
      assert.ok(f || a.componentType === 5122 || a.componentType === 5123, `тип координат ${a.componentType}`);
      for (let c = 0; c < a.count; c++) { const o = (a.byteOffset ?? 0) + c * e.byteStride; v.set(get(o), get(o + z), get(o + z * 2)).applyMatrix4(w); out.push(v.x, v.y, v.z); }
    }
    for (const c of q.children ?? []) walk(c, w);
  };
  for (const i of j.scenes[j.scene ?? 0]!.nodes) walk(i, m); return out;
}

test('ветвь гладкая, проходит через свои точки и отходит от нуля', () => {
  const o = through([[0, 0], [14, 1.2], [28, 4.6], [46, 10.5, 0.331]]); for (const [u, w] of [[0, 0], [14, 1.2], [28, 4.6], [46, 10.5]] as const) assert.ok(Math.abs(o(u) - w) < 1e-6);
  for (const f of [o, away]) for (let u = 0.5; u < 60; u += 0.5) { assert.ok(f(u) >= f(u - 0.5) - 1e-9); assert.ok(Math.abs(f(u + 0.5) - 2 * f(u) + f(u - 0.5)) < 0.25 / 40, `излом на ${u}`); }
});

test('глава 5: за последней точкой пути рельсы лежат дальше, до края земли', (t) => {
  const d = real(5), n = d.rail.length, r = onward(d), far = (r.length - n) / 3 * 4; t.diagnostic(`продлено на ${far} м`); assert.ok(far >= 60, `${far} м`);
  assert.deepEqual(r.slice(0, n), Array.from(d.rail)); for (let i = n; i < r.length; i += 3) assert.ok(Math.abs(Math.hypot(r[i]! - r[i - 3]!, r[i + 2]! - r[i - 1]!) - 4) < 0.05);
});
