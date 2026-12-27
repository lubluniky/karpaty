import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { faceTo } from './aim.ts';

const q = new Quaternion(), face = (): Vector3 => new Vector3(0, 0, 1).applyQuaternion(q);
test('лицо встаёт ровно на цель, где бы она ни была в пределах доворота', () => {
  for (const at of [[0.7, -0.9, 0.5], [-0.7, -0.9, 0.5], [0, 0, 2], [0.1, 0.4, 0.6]] as const) { faceTo(q, new Vector3(...at), 2); assert.ok(face().angleTo(new Vector3(...at)) < 1e-6, at.join()); }
});
test('дальше предела голова не идёт, но идёт к цели', () => {
  const at = new Vector3(1, 0, -0.2); faceTo(q, at.clone(), 0.8); assert.ok(Math.abs(face().angleTo(new Vector3(0, 0, 1)) - 0.8) < 1e-6); assert.ok(Math.abs(face().angleTo(at) - (new Vector3(0, 0, 1).angleTo(at) - 0.8)) < 1e-6);
});
test('цель в самой голове или прямо за затылком не ломает поворот', () => {
  faceTo(q, new Vector3(), 1); assert.equal(q.w, 1); faceTo(q, new Vector3(0, 0, -1), 1); assert.ok(Math.abs(q.length() - 1) < 1e-6);
});
