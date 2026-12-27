/** Калитка на задней площадке последнего вагона. Без неё с площадки назад видны одни рельсы, и кажется, что герой вылетел из поезда. */
import { BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FrameDef } from './train.ts';

const UP = new Vector3(0, 1, 0);
/** Прут от a до b. */
function rod(a: Vector3, b: Vector3, r: number): BufferGeometry {
  const d = b.clone().sub(a), g = new CylinderGeometry(r, r, d.length(), 8, 1), m = new Mesh(g);
  m.quaternion.setFromUnitVectors(UP, d.normalize()); m.position.copy(a).add(b).multiplyScalar(0.5); m.updateMatrix(); return g.applyMatrix4(m.matrix);
}
/** Перила модели стоят по бокам, с просветом ±0,4 м посередине, верх на 0,98 м. Закрываем просвет решёткой, ставим две стойки до крыши и поручень на уровне груди во всю ширину. */
export function tailgate(d: FrameDef): Mesh {
  const z = -d.len / 2 + 0.06, y = d.floor, v = (x: number, h: number) => new Vector3(x, y + h, z), l: BufferGeometry[] = [];
  for (const x of [-0.3, 0.3]) l.push(rod(v(x, 0), v(x, d.roof - y - 0.12), 0.02));
  l.push(rod(v(-0.4, 0.98), v(0.4, 0.98), 0.018), rod(v(-0.4, 0.14), v(0.4, 0.14), 0.014), rod(v(-1.16, 1.32), v(1.16, 1.32), 0.021));
  for (const x of [-0.18, -0.06, 0.06, 0.18]) l.push(rod(v(x, 0.14), v(x, 0.98), 0.009));
  const m = new Mesh(mergeGeometries(l), new MeshStandardMaterial({ name: 'tailgate', color: 0x2b2723, roughness: 0.5, metalness: 0.4 }));
  for (const g of l) g.dispose(); m.name = 'tailgate'; return m;
}
