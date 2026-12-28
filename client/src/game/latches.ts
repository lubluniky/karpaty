/** Засовы на окнах и торцевых дверях вагона: тёмный стальной пруток лежит под верхней рамой, от ключа падает в скобы поперёк стекла. Одна сетка на вагон, искры летят от скоб. */
import { type BufferAttribute, type BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FrameDef } from './train.ts';
import { slide } from './gleam.ts';

/** Место запертого прутка в осях вагона, куда смотрит в салон (nx, nz), вдоль чего лежит: 0 — по x, 2 — по z; reach — от середины до скобы, lift — на сколько поднят открытый. */
export interface Latch { x: number; y: number; z: number; nx: number; nz: number; axis: 0 | 2; reach: number; lift: number }
interface One extends Latch { shut: boolean; /** секунд с начала хода */ t: number; k: number; from: number }
/** Граней у прутка; вершин у цилиндра: бок 2(n+1) и два торца по 2n+1. Скоб две, ходит один пруток. */
const SIDES = 8, ROD = 6 * SIDES + 4, FIXED = 2 * ROD, EACH = FIXED + ROD, ROW = 0.24;
/** Гранёный пруток вдоль засова или поперёк, к стеклу: r — радиус, long — длина. */
const rod = (l: Latch, r: number, long: number, along: number, out: number, across = false): BufferGeometry => {
  const g = new CylinderGeometry(r, r, long, SIDES, 1); if (across === (l.axis === 2)) g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2); return g.translate(l.x + l.nx * out + (l.axis === 0 ? along : 0), l.y, l.z + l.nz * out + (l.axis === 2 ? along : 0));
};
export class Latches {
  readonly list: readonly One[]; private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>; private readonly base: Float32Array;
  constructor(group: Object3D, d: FrameDef) {
    const l: One[] = [], add = (q: Latch): void => { l.push({ ...q, shut: false, t: 9, k: 0, from: 0 }); };
    for (const w of [...(d.windows ?? [])].sort((a, b) => b.z - a.z)) add({ x: w.x - Math.sign(w.x) * 0.05, y: w.y - w.h * 0.18, z: w.z, nx: -Math.sign(w.x), nz: 0, axis: 2, reach: w.w / 2 - 0.05, lift: w.h * 0.68 });
    for (const w of d.doors ?? []) if (Math.abs(w.z) > 4) add({ x: w.x, y: d.floor + 1.12, z: w.z - Math.sign(w.z) * 0.07, nx: 0, nz: -Math.sign(w.z), axis: 0, reach: w.w / 2 + 0.03, lift: 0.82 });
    this.list = l; const g = mergeGeometries(l.flatMap((q) => [rod(q, 0.008, 0.045, q.reach, 0.004, true), rod(q, 0.008, 0.045, -q.reach, 0.004, true), rod(q, 0.0095, q.reach * 2 + 0.05, 0, 0.016)]))!;
    this.mesh = new Mesh(g, new MeshStandardMaterial({ name: 'latches', color: 0x2f2a26, roughness: 0.32, metalness: 0.75 })); this.mesh.name = 'latches'; this.mesh.castShadow = false; this.base = (g.attributes.position!.array as Float32Array).slice(); group.add(this.mesh); l.forEach((_, i) => this.lay(i));
  }
  /** quiet — уже заперто до нас: хода не показываем. */
  set(i: number, shut: boolean, quiet = false): void { const q = this.list[i]; if (!q || q.shut === shut) return; q.shut = shut; q.from = q.k; q.t = quiet ? 9 : 0; if (quiet) { q.k = shut ? 1 : 0; this.lay(i); } }
  /** Когда засов i встаёт на место после поворота ключа, с: окна парами от головы к хвосту, двери вместе с крайними. */
  when(i: number): number { const q = this.list[i]!, n = this.list.length, side = q.axis === 2 ? i >> 1 : q.z > 0 ? 0 : Math.max(0, ((n - 3) >> 1)); return 0.25 + side * ROW; }
  update(dt: number): void { const l = this.list; for (let i = 0; i < l.length; i++) { const q = l[i]!; if (q.t > 1) continue; q.t += dt; q.k = slide(q.t, q.from, q.shut); this.lay(i); } }
  private lay(i: number): void {
    const q = this.list[i]!, a = this.mesh.geometry.attributes.position as BufferAttribute, to = a.array as Float32Array, up = (1 - q.k) * q.lift; for (let v = i * EACH + FIXED; v < (i + 1) * EACH; v++) to[v * 3 + 1] = this.base[v * 3 + 1]! + up; a.needsUpdate = true;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
