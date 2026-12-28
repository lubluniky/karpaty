import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Vector3 } from 'three';
import { elbow, Shield } from './shield.ts';

const body = (): { root: Object3D; bones: Map<string, Object3D> } => {
  const root = new Object3D(), bones = new Map<string, Object3D>(), add = (n: string, to: Object3D, x: number, y: number, z: number): Object3D => { const o = new Object3D(); o.name = n; o.position.set(x, y, z); to.add(o); bones.set(n, o); return o; };
  const chest = add('chest', root, 0, 1.3, 0); add('head', chest, 0, 0.28, 0.02); const u = add('upperarm_l', chest, 0.18, 0.12, 0), f = add('forearm_l', u, 0.02, -0.28, 0); add('hand_l', f, 0, -0.25, 0.01); return { root, bones };
};
const gap = (b: Map<string, Object3D>): number => { const h = b.get('hand_l')!.getWorldPosition(new Vector3()), e = b.get('head')!.localToWorld(new Vector3(0, 0.09, 0.12)); return h.distanceTo(e); };
test('локоть: прямая рука и согнутая', () => { assert.ok(Math.abs(elbow(0.3, 0.3, 0.6) - Math.PI) < 0.05); assert.ok(Math.abs(elbow(0.3, 0.4, 0.5) - Math.PI / 2) < 1e-6); });
test('ладонь доходит до глаз, как бы чужой ни повернулся, и локоть смотрит вперёд', () => {
  for (const yaw of [0, 1, 2.5, -2]) { const { root, bones } = body(); root.rotation.y = yaw; root.position.set(120, 3, -40); const s = Shield.of(bones, root)!; const was = [...bones.values()].map((o) => o.quaternion.clone()); s.goal = 1;
    const back = (): void => { [...bones.values()].forEach((o, i) => o.quaternion.copy(was[i]!)); root.updateMatrixWorld(true); }; for (let i = 0; i < 60; i++) { back(); s.update(1 / 60); } root.updateMatrixWorld(true); assert.ok(gap(bones) < 0.13, `до глаз ${gap(bones).toFixed(2)} м`);
    const e = root.worldToLocal(bones.get('forearm_l')!.getWorldPosition(new Vector3())); assert.ok(e.z > 0.02, `локоть ${e.z.toFixed(2)}`); s.goal = 0; for (let i = 0; i < 90; i++) { back(); s.update(1 / 60); } root.updateMatrixWorld(true); assert.ok(gap(bones) > 0.5, 'рука не опустилась'); }
});
test('нет руки в модели — нет и жеста', () => { const { root, bones } = body(); bones.delete('forearm_l'); assert.equal(Shield.of(bones, root), null); });
