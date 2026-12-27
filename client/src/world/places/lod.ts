/** Готовые ступени постройки: <место>-lod.bin считает tools/places/lods.mjs. Вершины у всех общие с моделью, свои только списки треугольников. */
import { Box3, BufferAttribute, BufferGeometry, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Box } from './far.ts';

/** Сколько чисел в списке, где он лежит, сколько байт занимает. */
type Run = [number, number, number];
export interface Head { meshes: { of: [number, number]; parts: { box: number[]; full: Run | null; steps: Run[]; shade: Run[] }[] }[] }
export interface Piece { box: Box; /** как есть, потом всё проще */ steps: BufferGeometry[]; /** вблизи и дальше */ shade: BufferGeometry[] }
export interface Lods { head: Head; list(r: Run, wide: boolean): Uint16Array | Uint32Array }

export async function read(b: ArrayBuffer): Promise<Lods> {
  await MeshoptDecoder.ready; const n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as Head;
  return { head, list([count, at, size], wide) { const step = wide ? 4 : 2, out = new Uint8Array(count * step); if (count) MeshoptDecoder.decodeIndexBuffer(out, count, step, new Uint8Array(b, 4 + n + at, size)); return wide ? new Uint32Array(out.buffer) : new Uint16Array(out.buffer); } };
}

/** Куски сетки m, у каждого свои ступени. back — из мира в оси места. null — файл посчитан по другой модели. */
export function split(l: Lods, m: Mesh, back: Matrix4): Piece[] | null {
  const g = m.geometry, n = g.attributes.position!.count, q = l.head.meshes.find((a) => a.of[0] === n && a.of[1] === g.index!.count); if (!q) return null;
  const inside = new Matrix4().multiplyMatrices(back, m.matrixWorld).invert(), wide = n > 65535;
  return q.parts.map((p) => {
    const b = new Box3(new Vector3(p.box[0], p.box[1], p.box[2]), new Vector3(p.box[3], p.box[4], p.box[5])), c = b.getCenter(new Vector3()), h = b.getSize(new Vector3()).multiplyScalar(0.5), box = b.clone().applyMatrix4(inside), ball = b.getBoundingSphere(new Sphere()).applyMatrix4(inside);
    const make = (index: BufferAttribute): BufferGeometry => { const r = new BufferGeometry(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]!); r.setIndex(index); r.boundingBox = box; r.boundingSphere = ball; return r; }, of = (r: Run) => make(new BufferAttribute(l.list(r, wide), 1));
    return { box: { x: c.x, z: c.z, hx: h.x, hz: h.z, y0: b.min.y, y1: b.max.y }, steps: [p.full ? of(p.full) : make(g.index!), ...p.steps.map(of)], shade: p.shade.map(of) };
  });
}
