/** Засовы на окнах и торцевых дверях вагона: латунная штанга за шторой, запертая лежит поперёк стекла. Одна сетка на вагон. Ключ проводницы двигает их на глазах, искры летят от них же. */
import { BoxGeometry, type BufferAttribute, type BufferGeometry, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FrameDef } from './train.ts';
import { slide, TRAVEL } from './gleam.ts';

/** Где засов в осях вагона, куда смотрит в салон (nx, nz), вдоль чего ходит: 0 — по x, 2 — по z. */
export interface Latch { x: number; y: number; z: number; nx: number; nz: number; axis: 0 | 2; way: number }
interface One extends Latch { shut: boolean; /** секунд с начала хода */ t: number; k: number; from: number }
/** Скоба, в которую входит конец штанги, м от середины. */ export const REACH = 0.36;
/** Вершин в скобе и в ходовой части: коробка — 24. */ const PLATE = 24, MOVING = 48, EACH = PLATE + MOVING, ROW = 0.24;
const box = (l: Latch, long: number, high: number, deep: number, along: number, up: number, out: number): BufferGeometry => {
  const g = l.axis === 2 ? new BoxGeometry(deep, high, long) : new BoxGeometry(long, high, deep); return g.translate(l.x + l.nx * out + (l.axis === 0 ? along : 0), l.y + up, l.z + l.nz * out + (l.axis === 2 ? along : 0));
};
export class Latches {
  readonly list: readonly One[]; private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>; private readonly base: Float32Array;
  constructor(group: Object3D, d: FrameDef) {
    const l: One[] = [], add = (q: Latch): void => { l.push({ ...q, shut: false, t: 9, k: 0, from: 0 }); };
    for (const w of [...(d.windows ?? [])].sort((a, b) => b.z - a.z)) add({ x: w.x - Math.sign(w.x) * 0.06, y: w.y - w.h * 0.18, z: w.z, nx: -Math.sign(w.x), nz: 0, axis: 2, way: 1 });
    for (const w of d.doors ?? []) if (Math.abs(w.z) > 4) add({ x: w.x, y: d.floor + 1.12, z: w.z - Math.sign(w.z) * 0.07, nx: 0, nz: -Math.sign(w.z), axis: 0, way: -1 });
    this.list = l; const g = mergeGeometries(l.flatMap((q) => [box(q, 0.05, 0.1, 0.05, REACH * q.way, 0, 0.01), box(q, 0.7, 0.036, 0.022, 0, 0, 0.012), box(q, 0.05, 0.075, 0.05, -0.2 * q.way, 0, 0.034)]))!;
    this.mesh = new Mesh(g, new MeshStandardMaterial({ name: 'latches', color: 0xd8a85c, roughness: 0.38, metalness: 0.4 })); this.mesh.name = 'latches'; this.mesh.castShadow = false; this.base = (g.attributes.position!.array as Float32Array).slice(); group.add(this.mesh); l.forEach((_, i) => this.lay(i));
  }
  /** quiet — уже заперто до нас: хода не показываем. */
  set(i: number, shut: boolean, quiet = false): void { const q = this.list[i]; if (!q || q.shut === shut) return; q.shut = shut; q.from = q.k; q.t = quiet ? 9 : 0; if (quiet) { q.k = shut ? 1 : 0; this.lay(i); } }
  /** Когда засов i встаёт на место после поворота ключа, с: окна парами от головы к хвосту, двери вместе с крайними. */
  when(i: number): number { const q = this.list[i]!, n = this.list.length, side = q.axis === 2 ? i >> 1 : q.z > 0 ? 0 : Math.max(0, ((n - 3) >> 1)); return 0.25 + side * ROW; }
  update(dt: number): void { const l = this.list; for (let i = 0; i < l.length; i++) { const q = l[i]!; if (q.t > 1) continue; q.t += dt; q.k = slide(q.t, q.from, q.shut); this.lay(i); } }
  private lay(i: number): void {
    const q = this.list[i]!, a = this.mesh.geometry.attributes.position as BufferAttribute, to = a.array as Float32Array, d = (q.k - 1) * TRAVEL * q.way; for (let v = i * EACH + PLATE; v < (i + 1) * EACH; v++) to[v * 3 + q.axis] = this.base[v * 3 + q.axis]! + d; a.needsUpdate = true;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
