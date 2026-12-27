/** За окном настоящая глава 1: земля и путь forge-2-land, лес forge-2-flora. Вагон ставим на рельсы в точке s. */
import type { Object3D } from 'three';
import type { Engine } from '../../src/engine/index.ts';
import { railAt, type RailPose } from '../../src/world/data.ts';
import { createFlora } from '../../src/world/flora/index.ts';
import { readWorld } from '../../src/world/index.ts';
import { createTerrain } from '../../src/world/terrain.ts';
import { createTrack } from '../../src/world/track/index.ts';
/** Возвращает то, что прячем на время съёмки салона. */
export async function outside(e: Engine, s: number, car: Object3D): Promise<Object3D[]> {
  const d = await readWorld(1), p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, was = new Set([...e.world.children, ...e.scene.children]); railAt(d.rail, s, p);
  car.position.set(p.x, p.y, p.z); car.rotation.set(-Math.atan(p.grade), p.yaw, 0, 'YXZ'); e.camera.updateWorldMatrix(true, false); e.focus.setFromMatrixPosition(e.camera.matrixWorld);
  for (const x of [createTerrain(d), createTrack(d), createFlora(d)]) e.add(x);
  return new Proxy([], { get: (_, k) => Reflect.get([...e.world.children, ...e.scene.children].filter((o) => !was.has(o) && o !== e.world), k) });
}
