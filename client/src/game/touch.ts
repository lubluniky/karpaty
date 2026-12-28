/** Точка прицела на самой вещи: луч взгляда против коробки её модели. */
import { Box3, Matrix4, Ray, Vector3, type Mesh } from 'three';
import type { Seen } from './beings.ts';

const boxes = new WeakMap<object, Box3>(), inv = new Matrix4(), m = new Matrix4(), part = new Box3(), big = new Box3(), ray = new Ray(), hit = new Vector3();
/** Коробка модели в её собственных осях. Модель приезжает позже вещи, пустую не запоминаем. */
function box(root: NonNullable<Seen['root']>): Box3 | null {
  const old = boxes.get(root); if (old) return old; const b = new Box3(); root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert();
  root.traverse((o) => { const g = (o as Mesh).geometry; if (!g) return; if (!g.boundingBox) g.computeBoundingBox(); b.union(part.copy(g.boundingBox!).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld))); });
  if (b.isEmpty()) return null; boxes.set(root, b); return b;
}
/** Сколько по лучу до вещи, м, или −1. pad — запас вокруг модели, м. Сцена сдвинута относительно координат игры, поэтому место берём из v, а поворот из модели. */
export function touch(v: Seen, o: Vector3, d: Vector3, pad: number): number {
  const b = v.root && box(v.root); if (!b) return -1; const e = v.root!.matrixWorld.elements; m.copy(v.root!.matrixWorld); m.elements[12] = v.x; m.elements[13] = v.y; m.elements[14] = v.z; if (Math.abs(e[0]!) + Math.abs(e[2]!) < 1e-6) return -1;
  ray.origin.copy(o); ray.direction.copy(d); ray.applyMatrix4(inv.copy(m).invert()); big.copy(b).expandByScalar(pad); const q = ray.intersectBox(big, hit); return q ? q.applyMatrix4(m).distanceTo(o) : -1;
}
const marks = new WeakMap<object, Vector3[]>();
/** Пять точек на самой вещи, в её осях: середина и четыре у краёв. По ним решаем, видно ли её из-за лавки. */
function spread(root: NonNullable<Seen['root']>): Vector3[] | null {
  const old = marks.get(root); if (old) return old; const b = box(root); if (!b) return null; const c = b.getCenter(new Vector3()), l = [c.clone(), c.clone(), c.clone(), c.clone(), c], p = new Vector3(); inv.copy(root.matrixWorld).invert();
  root.traverse((o) => { const a = (o as Mesh).geometry?.getAttribute('position'); if (!a) return; m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(m); if (p.x < l[0]!.x) l[0]!.copy(p); if (p.x > l[1]!.x) l[1]!.copy(p); if (p.z < l[2]!.z) l[2]!.copy(p); if (p.z > l[3]!.z) l[3]!.copy(p); } });
  for (let i = 0; i < 4; i++) l[i]!.lerp(c, 0.25); marks.set(root, l); return l;
}
export const MARKS = 5;
/** Точка k на вещи в координатах игры. Модель ещё не приехала — чуть выше места. */
export function mark(v: Seen, k: number, out: Vector3): Vector3 {
  const l = v.root && spread(v.root); if (!l) return out.set(v.x, v.y + 0.12, v.z); m.copy(v.root!.matrixWorld); m.elements[12] = v.x; m.elements[13] = v.y; m.elements[14] = v.z; return out.copy(l[k]!).applyMatrix4(m);
}
