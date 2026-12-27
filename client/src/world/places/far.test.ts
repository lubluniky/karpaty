import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, BufferAttribute, Mesh, PlaneGeometry } from 'three';
import { boxes, coarse, panes, reach, sharing, stage } from './far.ts';

const one = { x: 1, y: 1, z: 1 };
test('крупное остаётся, мелочь уходит', () => {
  assert.equal(coarse(new BoxGeometry(2, 2, 2), 0.12, one).length, 36);
  assert.equal(coarse(new BoxGeometry(0.02, 0.02, 0.02), 0.12, one).length, 0);
  const fine = new PlaneGeometry(1, 1, 50, 50), q = coarse(fine, 0.12, one); assert.ok(q.length > 0 && q.length < fine.index!.count / 10, `${q.length / 3} из ${fine.index!.count / 3}`);
});
test('сжатая сетка: клетка считается в метрах', () => {
  const g = new BoxGeometry(2, 2, 2), a = g.attributes.position!; const v = new Int16Array(a.count * 3); for (let i = 0; i < a.count; i++) { v[i * 3] = a.getX(i) * 1000; v[i * 3 + 1] = a.getY(i) * 1000; v[i * 3 + 2] = a.getZ(i) * 1000; }
  g.setAttribute('position', new BufferAttribute(v, 3)); const k = { x: 0.001, y: 0.001, z: 0.001 }; assert.equal(coarse(g, 0.12, k).length, 36); assert.equal(coarse(g, 5, k).length, 0);
});
test('у стекла переплёт цел, в стороне мелочь уходит', () => {
  const glass = new Mesh(new PlaneGeometry(1, 1)), bar = new Mesh(new BoxGeometry(0.02, 1, 0.02)); bar.scale.setScalar(0.5); bar.position.set(0.1, 0, 0.05); glass.updateMatrixWorld(); bar.updateMatrixWorld();
  const k = { x: 0.5, y: 0.5, z: 0.5 }, keep = panes([glass], bar, () => 0.25); assert.equal(keep.length, 6); assert.equal(coarse(bar.geometry, 0.12, k, keep).length, 36);
  bar.position.x = 3; bar.updateMatrixWorld(); assert.ok(coarse(bar.geometry, 0.12, k, panes([glass], bar, () => 0.25)).length < 36);
});
test('вершины общие, свой только список', () => { const g = new BoxGeometry(1, 1, 1), s = sharing(g, coarse(g, 0.1, one)); assert.equal(s.attributes.position, g.attributes.position); assert.notEqual(s.index, g.index); });
test('тень стен и расстояние до них', () => {
  const w = [{ x: 3, z: 0, hx: 1, hz: 0.1, yaw: 0, y0: 0, y1: 2 }, { x: 0, z: 5, hx: 1, hz: 0.1, yaw: Math.PI / 2, y0: 0, y1: 2 }], g = boxes(w); assert.equal(g.index!.count, 72);
  g.computeBoundingBox(); assert.ok(Math.abs(g.boundingBox!.max.x - 4) < 1e-6 && Math.abs(g.boundingBox!.max.z - 6) < 1e-6);
  assert.equal(reach(w, 3, 0), 0); assert.ok(Math.abs(reach(w, 6, 0) - 2) < 1e-9); assert.ok(Math.abs(reach(w, 0, 8) - 2) < 1e-6);
});
test('ступень не дрожит на границе', () => { assert.equal(stage(0, 21, [22, 40]), 0); assert.equal(stage(0, 23, [22, 40]), 0); assert.equal(stage(0, 24, [22, 40]), 1); assert.equal(stage(1, 21, [22, 40]), 1); assert.equal(stage(1, 20, [22, 40]), 0); assert.equal(stage(0, 90, [22, 40]), 2); });
