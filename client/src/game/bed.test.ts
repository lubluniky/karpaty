import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D, Vector3 } from 'three';
import type { NetEntity } from '../net/types.ts';
import { Bed, HALF } from './bed.ts';

const DT = 1 / 60, man = (o: Partial<NetEntity>): NetEntity => ({ frame: 0, x: 0, y: 0, z: 0, yaw: 0, ...o }) as NetEntity;
function run(b: Bed, e: NetEntity, down: boolean, sec: number, h: ((x: number, z: number) => number) | null, first = false): Object3D {
  const r = new Object3D(); r.rotation.order = 'YXZ'; r.rotation.y = e.yaw;
  for (let t = 0; t < sec; t += DT) { r.position.set(e.x, e.frame ? e.y : h!(e.x, e.z), e.z); b.place(r, e, down, h, DT, first && t === 0); } return r;
}
const ends = (r: Object3D): Vector3[] => [HALF, 0, -HALF].map((k) => { r.updateMatrix(); return new Vector3(0, 0, k).applyMatrix4(r.matrix); });

test('в кабине, проходе и на площадках тело не уходит в стену, откуда бы ни упал', () => {
  for (const [f, z0, z1] of [[1, -3.2, -1.5], [2, -5.1, 5.1], [3, -4.9, 5.1]] as const) for (let z = z0; z <= z1; z += 0.3) for (let x = -1; x <= 1; x += 0.5) for (let yaw = -3; yaw < 3; yaw += 0.7) {
    const r = run(new Bed(), man({ frame: f, x, y: 1.05, z, yaw }), true, 0.02, null, true), why = `вагон ${f} ${x} ${z} ${yaw}`;
    for (const p of ends(r)) { assert.ok(Math.abs(p.x) < (f === 1 ? 1.05 : 1.1), why); if (f === 1) assert.ok(p.z > -2.4 && p.z < -1.6, why); else assert.ok(Math.abs(p.z) < 5, why); }
    assert.ok(Math.hypot(r.position.x - x, r.position.z - z) < 1.6, why); assert.equal(r.position.y, 1.05);
  }
});
test('на откосе голова и ступни на земле', () => {
  for (const k of [0, 0.3, 0.6]) for (let yaw = 0; yaw < 6; yaw += 0.5) { const h = (x: number, z: number): number => 2 + x * k - z * k * 0.3, r = run(new Bed(), man({ x: 1, z: 2, yaw }), true, 2, h); for (const p of ends(r)) assert.ok(Math.abs(p.y - h(p.x, p.z)) < 0.05, `уклон ${k} ${yaw}: ${p.y - h(p.x, p.z)}`); }
});
test('встал — стоит ровно и смотрит, куда сказал сервер', () => {
  const b = new Bed(), e = man({ frame: 1, x: 0.7, y: 1.05, z: -3, yaw: 1 }); run(b, e, true, 2, null); const r = run(b, e, false, 3, null); assert.deepEqual([r.position.x, r.position.z, r.rotation.x, r.rotation.y, r.rotation.z], [0.7, -3, 0, 1, 0]);
});
test('тащат — ложится головой по ходу', () => { const b = new Bed(), e = man({}), r = new Object3D(); r.rotation.order = 'YXZ'; for (let i = 0; i < 180; i++) { e.x += 0.7 * DT; r.position.set(e.x, 0, e.z); b.place(r, e, true, () => 0, DT, false); } assert.ok(Math.abs(r.rotation.y - Math.PI / 2) < 0.05); });
