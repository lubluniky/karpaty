import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Kind } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Spot } from './goal.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.endsWith('/ui/goal.ts') ? (({ source, ...r }) => ({ ...r, source: String(source).replace('import.meta.glob(', '(() => ({}))(') }))(next(u, c)) : u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { around5, createGoal, hut3, inHut, hides, lasts } = await import('./goal.ts');

/** Поезд стоит вдоль оси z, головой к плюсу: кабина впереди, вагоны за ней. */
function aim(quest: string, step: number, me: { frame: number; x: number; z: number; yaw?: number }, thing?: { kind: number; typeName: string; frame: number; x: number; z: number }) {
  const at = [0, 20, 9, -2], floor = 1.05, pose = (z: number) => ({ x: 0, y: 0, z, yaw: 0, pitch: 0 }), wide = (e: { frame: number; x: number; z: number }) => ({ ...e, wx: e.x, wy: floor, wz: e.z + (e.frame ? at[e.frame]! : 0), state: 0 });
  const entities = new Map<number, object>([[1, { id: 1, kind: Kind.player, typeName: 'hero', yaw: Math.PI / 2, ...wide(me) }]]); if (thing) entities.set(2, { id: 2, ...thing, ...wide(thing) });
  const net = { state: { me: 1, mates: [], quests: [{ id: quest, step, n: 0, done: false }], entities, frames: at.map(pose) } } as unknown as Net, g = createGoal(net), out: Spot = { x: 0, y: 0, z: 0 };
  return g.find(out, { entry5: { x: 9, z: 143.5 } }) ? { x: +out.x.toFixed(1), z: +out.z.toFixed(1), word: g.word } : null;
}
test('приехали: из салона стрелка к двери, от двери к ступеням, снаружи её нет', () => {
  assert.deepEqual(aim('ch5.light', 1, { frame: 2, x: -0.3, z: 1 }), { x: 0, z: 13.3, word: 'ui.goal.out' }); assert.equal(aim('ch5.light', 1, { frame: 2, x: 0.3, z: -1 })!.z, 4.7);
  const ahead = (z: number, yaw: number) => aim('ch5.light', 1, { frame: 2, x: 0, z, yaw })!.z; assert.equal(ahead(1, Math.PI), 4.7, 'смотрит назад: та дверь, что перед ним'); assert.equal(ahead(-1, 0), 13.3); assert.equal(ahead(3, Math.PI), 13.3, 'своя дверь рядом');
  assert.deepEqual(aim('ch5.light', 1, { frame: 2, x: -0.3, z: 4.6, yaw: Math.PI }), { x: -0.8, z: 13.8, word: 'ui.goal.out' }, 'в тамбуре ступени'); assert.equal(aim('ch5.light', 1, { frame: 1, x: 0.3, z: -2 })!.x, 0.8, 'из кабины в проём');
  assert.equal(aim('ch5.light', 1, { frame: 0, x: 4, z: 0 }), null); assert.equal(aim('ch5.light', 0, { frame: 2, x: 0, z: 0 }), null, 'в пути выхода не показываем');
});
test('выход подписан и вблизи; зовём сесть, пока не сели', () => { assert.equal(hides('ui.goal.out'), 0); assert.equal(hides('ui.goal.window'), 1.5); assert.equal(hides('build.throttle'), 4); assert.ok(lasts('ch5.light.0', 0)); assert.ok(lasts('ch5.light.0')); assert.ok(!lasts('ch5.light.0', 16)); assert.ok(!lasts('ch5.light.0', 16 | 1)); assert.ok(!lasts('ch5.light.1', 0)); assert.ok(!lasts('ch1.ride.0')); });
test('вещь в другом вагоне: сперва дверь в ту сторону, из тамбура сама вещь', () => {
  const lever = { kind: Kind.build, typeName: 'throttle', frame: 1, x: 0.4, z: -1 };
  assert.deepEqual(aim('ch5.home', 1, { frame: 3, x: 0, z: -2 }, lever), { x: 0, z: 2.3, word: 'build.throttle' }); assert.equal(aim('ch5.home', 1, { frame: 2, x: 0, z: 0 }, lever)!.z, 13.3);
  assert.equal(aim('ch5.home', 1, { frame: 2, x: 0, z: 4.8 }, lever)!.z, 19); assert.equal(aim('ch1.depart', 0, { frame: 1, x: 0, z: -2 }, { kind: Kind.build, typeName: 'handbrake', frame: 3, x: 0, z: -5 })!.z, -7);
});
test('вход с дальнего торца: стрелка ведёт вокруг дома, а внутри к лампе', () => {
  const inside = (p: { x: number; z: number }) => p.x > 7 && p.x < 15 && p.z > 144 && p.z < 162; let x = 12, z = 164, n = 0;
  while (!inside({ x, z }) && ++n < 400) { const q = around5(x, z) ?? { x: 9, z: 144.6 }, d = Math.hypot(q.x - x, q.z - z); x += (q.x - x) / d * Math.min(d, 0.2); z += (q.z - z) / d * Math.min(d, 0.2); assert.ok(!inside({ x, z }) || z < 145.5, `сквозь стену у ${x.toFixed(1)}, ${z.toFixed(1)}`); }
  assert.ok(n < 400, 'не дошли'); assert.equal(around5(10, 150)!.word, 'ui.goal.room5'); assert.equal(aim('ch5.come', 1, { frame: 0, x: 9, z: 141 })!.word, 'ui.goal.entry5');
});
test('проверка: стрелка на том, кто у двери', () => { assert.deepEqual(aim('ch5.check', 0, { frame: 0, x: 10, z: 155 }, { kind: Kind.monster, typeName: 'controller', frame: 0, x: 7, z: 158 }), { x: 7, z: 158, word: 'ui.goal.check5' }); });

test('караулка: ведём входом и ходом, а не сквозь стену; обратно — к станции', () => {
  assert.ok(inHut(-115.26, 973.73)); assert.equal(hut3(-115.26, 973.73), null); assert.equal(hut3(-114, 973, true)!.x, -109.3);
  assert.deepEqual(hut3(-91, 958), { x: -94.4, z: 948.6, word: 'ui.goal.enter' }); assert.equal(hut3(-88, 990)!.z, 997.4);
  assert.equal(hut3(-94.4, 948.6)!.x, -105.6); assert.equal(hut3(-108, 955)!.x, -110.2); assert.equal(hut3(-110, 966)!.x, -109.3); assert.equal(hut3(-109.4, 972.8), null);
  assert.equal(hut3(-108, 981)!.x, -109.3); assert.equal(hut3(-108, 955, true)!.x, -105.6); assert.equal(hut3(-94.6, 948.6, true), null); assert.equal(hut3(-88, 958, true), null);
});
