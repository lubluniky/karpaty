/** Лавка: сел — глаза на 1,15 м, смотреть можно, идти нельзя, пока не толкнёшь стик; толкнул — встал и ушёл в проход. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { PerspectiveCamera } from 'three';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import type { Pose } from './train.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Anim } = await import('../net/proto.gen.ts'), { Hero } = await import('./hero.ts'), { Eyes } = await import('./camera.ts'), { CARS, aisle, car, slideInside } = await import('./train.ts');
const EYE = (JSON.parse(readFileSync(new URL('chapters/ch3.json', data), 'utf8')) as { inspector: { eye: number } }).inspector.eye, FAR = 0.35; // FAR — дальше сервер ссаживает: rules/seat.go, sitting

function sat(x: number) {
  const sent: number[] = [];
  const q = car(2)!.fittings.find((k) => k.id === 'bench' && Math.sign(k.at[0]) === Math.sign(x))!, me = { state: 16, target: 9, frame: 2, x, y: car(2)!.floor, z: q.at[2], anim: 0 }, bench = { type: 0, frame: 2, x: q.at[0], z: q.at[2], yaw: q.yaw };
  const net = { state: { self: { stamina: 100, speed: 100 }, me: 1, entities: new Map<number, unknown>([[1, me], [9, bench]]), types: ['bench'], led: false }, sendMove(...a: number[]) { sent.push(a[6]! & 127); } } as unknown as Net;
  const world = { height: () => 0, water: () => 0, walkable: () => true } as unknown as World, poses: Pose[] = Array.from({ length: CARS + 1 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
  const h = new Hero(), eyes = new Eyes(new PerspectiveCamera()); h.place(2, x, car(2)!.floor, q.at[2], q.yaw, poses, world); h.yaw = q.yaw;
  const it = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, crouch: false } as unknown as Intents & { moveX: number; moveY: number; lookX: number };
  const run = (sec: number) => { for (let i = 0; i < sec * 60; i++) { h.update(1 / 60, it, world, poses, 0, net); if (Math.hypot(h.x - x, h.z - q.at[2]) > FAR) me.target = 0; eyes.update(1 / 60, h, null); } };
  return { h, it, run, me, sent, z: q.at[2], up: () => eyes.pos.y - car(2)!.floor };
}
test('глаза сидящего там же, где их считает сервер', () => { for (const x of [-0.93, -0.51, 0.51, 0.93]) { const s = sat(x); s.run(2); assert.ok(Math.abs(s.up() - EYE) < 0.02, `${x}: ${s.up().toFixed(3)} м вместо ${EYE}`); } });
test('сидя крутит головой и не съезжает с места', () => { const s = sat(0.51); s.run(1); const { x, z } = s.h, yaw = s.h.yaw; s.it.lookX = 0.01; s.run(1); assert.ok(Math.abs(s.h.yaw - yaw) > 0.5); assert.ok(Math.hypot(s.h.x - x, s.h.z - z) < 0.01 && s.me.target === 9); });
test('стик поднимает с любого места, а случайное касание нет', () => {
  for (const x of [-0.93, -0.51, 0.51, 0.93]) {
    const s = sat(x); s.run(1); s.h.yaw = -Math.sign(x) * Math.PI / 2; s.it.moveY = 1; s.run(0.05); s.it.moveY = 0; s.run(0.5); assert.equal(s.me.target, 9, `${x}: касание ссадило`);
    s.it.moveY = 1; s.run(1.5); assert.equal(s.me.target, 0, `${x}: не встал`); s.it.moveY = 0; s.run(1); assert.ok(s.up() > 1.5, `${x}: глаза остались внизу`);
  }
});

test('напарник в проходе: рукав не в торце лавки, рисунок не прыгает, сидящего и стоящего у окна не трогаем', () => {
  const EDGE = 0.3, ARM = 0.25, to = { x: 0, z: 0 }, benches = car(2)!.fittings.filter((q) => q.id === 'bench'); assert.ok(benches.length > 8);
  for (const q of benches) { const i = Math.sign(q.at[0]); assert.ok(aisle(2, i * 0.28, q.at[2]) * i + ARM <= EDGE + 0.001, `лавка ${q.at}`); for (const x of [0.51, 0.93]) assert.equal(aisle(2, i * x, q.at[2]), i * x); }
  // Идёт вдоль всего вагона, прижавшись к лавкам, шагами по сантиметру: рисунок за шаг уходит не дальше полутора.
  for (const side of [-1, 1]) { let x = side * 0.28, z = -4, was = aisle(2, x, z), far = 0; for (let n = 0; n < 900 && z < 4; n++) { slideInside(2, x, z, side * 0.002, 0.01, false, to); const go = Math.abs(to.x - x); x = to.x; z = to.z; const now = aisle(2, x, z); far = Math.max(far, Math.abs(now - was) - go); assert.ok(Math.abs(now) <= Math.abs(x) + 1e-9 && now * x >= 0); was = now; } assert.ok(z > 3.9, `дошёл до ${z.toFixed(2)}`); assert.ok(far < 0.015, `рывок ${far.toFixed(3)}`); }
});

test('напарник видит, что сидишь: на лавке уходит sit, встал — больше нет', () => {
  const s = sat(0.51); s.run(1); assert.equal(s.sent.at(-1), Anim.sit); assert.notEqual(s.h.anim & 127, Anim.sit, 'свои руки о сидении не знают'); s.it.moveY = 1; s.run(1.5); assert.notEqual(s.sent.at(-1), Anim.sit);
});
