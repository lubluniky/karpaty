/** Вещь предлагаем, только когда её видно: спинка лавки закрывает мелочь, как стена. Видно ли, спрашиваем у настоящих моделей вагона и вещи, а не у чисел из кода. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Net } from '../net/types.ts';
import type { Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Want } from './want.ts';

const data = new URL('../../../data/', import.meta.url).href, models = new URL('../../../assets/models/', import.meta.url); // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Reach } = await import('./action.ts'), { BODY, SOLID, car } = await import('./train.ts'), { Kind } = await import('../net/proto.gen.ts'); await MeshoptDecoder.ready;

/** Треугольники модели в её метрах, по девять чисел. skip — чего глаз не замечает: стекло и сетка для багажа. */
function solid(file: string, skip?: RegExp): number[] {
  interface Node { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: [number, number, number]; rotation?: [number, number, number, number]; scale?: [number, number, number] }
  interface View { byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }
  interface Acc { bufferView: number; byteOffset?: number; componentType: number; count: number; normalized?: boolean }
  const b = readFileSync(new URL(file, models)), n = b.readUInt32LE(12), bin = b.subarray(20 + n + 8), out: number[] = [], v = new Vector3();
  const j = JSON.parse(b.subarray(20, 20 + n).toString()) as { scene?: number; scenes: { nodes: number[] }[]; nodes: Node[]; meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[]; accessors: Acc[]; bufferViews: View[] };
  const read = (i: number, size: number): { a: Acc; get: (k: number, c: number) => number } => {
    const a = j.accessors[i]!, w = j.bufferViews[a.bufferView]!, e = w.extensions?.EXT_meshopt_compression, wide = a.componentType === 5126 || a.componentType === 5125 ? 4 : 2, step = e?.byteStride ?? w.byteStride ?? wide * size; let raw: Uint8Array;
    if (e) { raw = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(raw, e.count, e.byteStride, bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength), e.mode, e.filter ?? 'NONE'); } else raw = Uint8Array.from(bin.subarray(w.byteOffset ?? 0, (w.byteOffset ?? 0) + w.byteLength));
    const g = new DataView(raw.buffer), k = a.normalized ? (a.componentType === 5122 ? 32767 : 65535) : 1; assert.ok([5122, 5123, 5125, 5126].includes(a.componentType), `${file}: тип ${a.componentType}`);
    return { a, get: (q, c) => { const o = (a.byteOffset ?? 0) + q * step + c * wide; return a.componentType === 5126 ? g.getFloat32(o, true) : a.componentType === 5125 ? g.getUint32(o, true) : a.componentType === 5122 ? g.getInt16(o, true) / k : g.getUint16(o, true) / k; } };
  };
  const walk = (i: number, up: Matrix4): void => {
    const q = j.nodes[i]!; if (q.name && skip?.test(q.name)) return; const w = q.matrix ? new Matrix4().fromArray(q.matrix) : new Matrix4().compose(new Vector3(...(q.translation ?? [0, 0, 0])), new Quaternion(...(q.rotation ?? [0, 0, 0, 1])), new Vector3(...(q.scale ?? [1, 1, 1]))); w.premultiply(up);
    if (q.mesh !== undefined) for (const r of j.meshes[q.mesh]!.primitives) { const p = read(r.attributes.POSITION, 3), x = read(r.indices, 1); for (let k = 0; k < x.a.count; k++) { const c = x.get(k, 0); v.set(p.get(c, 0), p.get(c, 1), p.get(c, 2)).applyMatrix4(w); out.push(v.x, v.y, v.z); } }
    for (const c of q.children ?? []) walk(c, w);
  };
  for (const i of j.scenes[j.scene ?? 0]!.nodes) walk(i, new Matrix4()); return out;
}
/** Закрыт ли отрезок ab чем-нибудь из t. Конец не считаем: вещь касается сиденья. */
function shut(t: readonly number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  for (let i = 0; i < t.length; i += 9) {
    const x0 = t[i]!, y0 = t[i + 1]!, z0 = t[i + 2]!, ex = t[i + 3]! - x0, ey = t[i + 4]! - y0, ez = t[i + 5]! - z0, fx = t[i + 6]! - x0, fy = t[i + 7]! - y0, fz = t[i + 8]! - z0, px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-12) continue;
    const sx = ax - x0, sy = ay - y0, sz = az - z0, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue; const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) continue; const k = (fx * qx + fy * qy + fz * qz) / det; if (k > 0.02 && k < 0.97) return true;
  }
  return false;
}
/** Лавки из модели вагона, целиком: сиденья, спинки, боковины. */
const near = (f: number, t: readonly number[], z: number): number[] => { const l: number[] = [], b = car(f)!.fittings.filter((q) => q.id === 'bench' && Math.abs(q.at[2] - z) < 2.7); for (let i = 0; i < t.length; i += 9) if (b.some((q) => [0, 3, 6].every((k) => t[i + k]! * Math.sign(q.at[0]) > 0.27 && Math.abs(t[i + k + 2]! - q.at[2]) < 0.5 && t[i + k + 1]! < car(f)!.floor + 1.25))) for (let k = 0; k < 9; k++) l.push(t[i + k]!); return l; };
const SKIP = /^(glass|glow)\./, CAR: Record<number, number[]> = { 2: solid('wagon.glb', SKIP), 3: solid('wagon-shop.glb', SKIP) };
/** Куда можно встать, шаг 0,2 м. */
function stands(f: number): [number, number][] {
  const out: [number, number][] = [], s = SOLID[f - 1]!; for (const r of car(f)!.rooms) for (let x = r.x[0] + 0.1; x < r.x[1]; x += 0.2) for (let z = r.z[0] + 0.1; z < r.z[1]; z += 0.2) { let k = 9; for (let i = 0; i < s.length; i += 4) { const bx = s[i + 2]! - s[i]!, bz = s[i + 3]! - s[i + 1]!, t = Math.min(1, Math.max(0, ((x - s[i]!) * bx + (z - s[i + 1]!) * bz) / (bx * bx + bz * bz))); k = Math.min(k, Math.hypot(x - s[i]! - bx * t, z - s[i + 1]! - bz * t)); } if (k >= BODY) out.push([x, z]); }
  return out;
}
/** Как лежит мелочь: beings.ts, LAY. */
const LAY: Record<string, readonly [number, number, number?]> = { ticket_left: [-1, 2, 0.012], ticket_right: [-1, 2, 0.012], nails: [0, 1.4], spare_lamp: [0, 1, 0.291] }, made = new Map<string, number[]>();
function thing(f: number, item: string, x: number, y: number, z: number, yaw: number, /** видно ли, не спрашиваем */ blind = false) {
  const t = made.get(item) ?? solid(`props/${item}.glb`); made.set(item, t); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(t), 3)); const body = new Mesh(g), root = new Group(), lay = LAY[item]; root.add(body); if (lay) { body.rotation.x = lay[0]; body.scale.setScalar(lay[1]); body.position.y = lay[2] ?? 0; } root.rotation.y = yaw; root.position.set(x, y, z); root.updateMatrixWorld(true);
  const pts: Vector3[] = [], step = Math.max(9, Math.floor(t.length / 9 / 25) * 9); for (let i = 0; i < t.length; i += step) pts.push(new Vector3((t[i]! + t[i + 3]! + t[i + 6]!) / 3, (t[i + 1]! + t[i + 4]! + t[i + 7]!) / 3, (t[i + 2]! + t[i + 5]! + t[i + 8]!) / 3).applyMatrix4(body.matrixWorld));
  const v = { id: 9, kind: Kind.item, name: item, x, y, z, sx: 0, sz: 0, d2: 0, anim: 0, root, e: { frame: f, x, y, z, yaw, state: 0, hp: 1, value: 1 } } as unknown as Seen, me = { state: 0, frame: f }, mid = pts.reduce((a, p) => a.add(p), new Vector3()).divideScalar(pts.length), walls = blind ? [] : near(f, CAR[f]!, z);
  const net = { act() { /* сети нет */ }, state: { chapter: 1, quests: [], world: { phase: 0 }, me: 1, entities: new Map([[1, me]]), objects: new Map(), items: [''], recipes: [], train: { v: 0, throttle: 0, brake: 0 }, self: { held: 0, slots: [] } } } as unknown as Net, o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, poses = [o, o, o, o];
  return (sx: number, sz: number, high: number, assist: number, asked: boolean) => { // с этого места смотрят прямо на вещь
    const eye = new Vector3(sx, car(f)!.floor + high, sz), r = new Reach(net, { action() { /* экрана нет */ } } as unknown as Ui, { list: [v], map: new Map([[9, v]]), mate: null, has: () => false, body: () => mid } as unknown as Beings, { gather: false, has: () => asked } as unknown as Want); r.assist = assist; v.d2 = (x - sx) ** 2 + (z - sz) ** 2;
    let offered = 0; const aims = [mid, new Vector3(x, y + 0.12, z), pts[0]!, pts.at(-1)!]; for (const a of aims) { (r as unknown as { scan(h: unknown, e: unknown, w: unknown, p: unknown): void }).scan({ frame: f, x: sx, z: sz, at: { x: sx, z: sz }, sit: 0, canLeap: false, leap: {} }, { pos: eye, dir: a.clone().sub(eye).normalize() }, { nearestObject: () => -1 } as unknown as World, poses); if (r.deed === 'pick') offered++; }
    return { offered, all: aims.length, seen: pts.filter((p) => !shut(walls, eye.x, eye.y, eye.z, p.x, p.y, p.z)).length / pts.length, far: Math.hypot(eye.x - mid.x, eye.y - mid.y, eye.z - mid.z) };
  };
}
interface Lies { chapter: number; item: string; frame: number; at: [number, number, number] }
const LOOT = [1, 2, 3, 4, 5].flatMap((n) => ((JSON.parse(readFileSync(new URL(`chapters/ch${n}.json`, data), 'utf8')) as { loot?: Omit<Lies, 'chapter'>[] }).loot ?? []).map((l) => ({ ...l, chapter: n })));

test('спинка в модели там же, где в коде: из-за неё не видно, над ней видно', () => {
  const t = near(2, CAR[2]!, 1.7); assert.ok(shut(t, -0.7, 2.0, 0.9, -0.7, 1.7, 1.9), 'сквозь спинку'); assert.ok(!shut(t, -0.7, 2.67, 1.3, -0.7, 2.4, 1.6), 'над спинкой');
});
/** Столько мест на самом краю обзора прощаем: форму лавки код знает простыми коробками. Без спинки в коде их было 25–45 %. */
const EDGE = 0.01;
test('все вещи всех глав в вагонах: предлагают только видимое, и у каждой есть откуда взять', (d) => {
  let n = 0; for (const l of LOOT) {
    if (l.frame < 2) continue; n++; assert.ok(existsSync(new URL(`props/${l.item}.glb`, models)), `${l.item}: модели нет`); let hidden = 0, open = 0, lost = 0;
    for (const yaw of [0, 1.5, 3, 4.5]) { const look = thing(l.frame, l.item, ...l.at, yaw); for (const [x, z] of stands(l.frame)) for (const high of [1.62, 1]) { // стоя и присев, из того же салона
      if (Math.hypot(x - l.at[0], z - l.at[2]) > 2.4 || Math.abs(z) > 4.3) continue; const q = look(x, z, high, 0.04, true); if (q.offered && q.seen === 0) hidden++; if (q.offered && q.seen > 0) open++; if (q.seen > 0.7 && q.far < 2 && !q.offered) lost++; } }
    d.diagnostic(`глава ${l.chapter}: ${l.item} (${l.at}): видно и берётся с ${open} мест, не видно, а предлагают с ${hidden}, видно, а не дают с ${lost}`);
    assert.ok(hidden <= (open + hidden) * EDGE, `глава ${l.chapter}: ${l.item} вслепую с ${hidden} мест из ${open + hidden}`); assert.ok(open >= 100, `глава ${l.chapter}: ${l.item} берётся только с ${open} мест`); assert.ok(lost <= open * EDGE, `глава ${l.chapter}: ${l.item} видно, а кнопки нет, мест ${lost}`);
  }
  assert.equal(n, 8);
});
test('брошенное в любом месте вагонов достаётся хотя бы с одного места', () => {
  for (const f of [2, 3]) { const all = stands(f); for (const [x, z] of all) for (let a = 0; a < 4; a++) { // бросают под ноги, в 0,4 м перед собой: loot.go, drop
    const X = Math.max(-1.1, Math.min(1.1, x + Math.sin(a * Math.PI / 2) * 0.4)), Z = z + Math.cos(a * Math.PI / 2) * 0.4, look = thing(f, 'nails', X, car(f)!.floor, Z, a, true), far = ([p, q]: [number, number]) => Math.hypot(p - X, q - Z);
    assert.ok(all.filter((p) => far(p) < 1.6).sort((p, q) => far(p) - far(q)).some(([sx, sz]) => look(sx, sz, 1.62, 0.04, false).offered > 0), `вагон ${f}: ${X.toFixed(2)}, ${Z.toFixed(2)}`);
  } }
});
