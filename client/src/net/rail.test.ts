import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carPose, newPose, toLocal, toWorld } from './rail.ts';
import type { Car } from './rail.ts';

const f = JSON.parse(readFileSync(new URL('../../../proto/rail.json', import.meta.url), 'utf8')) as {
  Rail: number[]; Cars: Car[]; Poses: { S: number; X: number; Y: number; Z: number; Yaw: number; Pitch: number }[][];
};
test('вагоны там же, где у сервера', () => {
  const p = newPose();
  let far = 0, turn = 0;
  f.Cars.forEach((c, i) => {
    for (const w of f.Poses[i]!) {
      carPose(f.Rail, c, w.S, p);
      far = Math.max(far, Math.abs(p.x - w.X), Math.abs(p.y - w.Y), Math.abs(p.z - w.Z));
      turn = Math.max(turn, Math.abs(p.yaw - w.Yaw), Math.abs(p.pitch - w.Pitch));
    }
  });
  assert.ok(far < 0.002, `${far} м`);
  assert.ok(turn < 0.0005, `${turn} рад`);
});
test('в вагон и обратно', () => {
  const p = carPose(f.Rail, f.Cars[1]!, 700, newPose()), o = { x: 0, y: 0, z: 0 };
  toWorld(p, 0.5, 1.2, -4, o);
  toLocal(p, o.x, o.y, o.z, o);
  assert.ok(Math.abs(o.x - 0.5) + Math.abs(o.y - 1.2) + Math.abs(o.z + 4) < 1e-9);
});
