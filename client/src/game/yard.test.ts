/** Двор главы 2: метка ведёт к самой куче железа, а пустой гвоздомёт в драке не оружие. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { Net } from '../net/types.ts';
import type { World } from '../world/types.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { nearScrap } = await import('./near.ts'), { Reach } = await import('./action.ts');

const file = JSON.parse(readFileSync(new URL('../../../assets/world/ch2.json', import.meta.url), 'utf8')), shed = file.points.iron as { x: number; z: number };
test('в сарае метка на ближайшей целой куче, снаружи на сарае, пусто — снова на сарае', () => {
  const heaps = [[-2.5, -2.2], [-2.6, 2.2], [0, -2.3], [2.6, -2.2], [2.5, 2.2]].map(([a, b]) => ({ x: shed.x + a!, z: shed.z + b!, left: true }));
  const w = { objectType: () => 'scrap', objectPos: (i: number, o: { x: number; y: number; z: number }) => { o.x = heaps[i]!.x; o.y = 0; o.z = heaps[i]!.z; }, nearestObject: (x: number, z: number, r: number) => heaps.findIndex((h) => h.left && Math.hypot(h.x - x, h.z - z) < r + 0.45) } as unknown as World;
  const out = { x: 0, y: 0, z: 0, word: '' }; let now = 1000; const at = (x: number, z: number) => nearScrap(w, shed.x, shed.z, x, z, now += 1000, out);
  assert.equal(at(shed.x - 11, shed.z), false);
  for (const h of heaps) { assert.equal(at(h.x * 0.9 + shed.x * 0.1, h.z * 0.9 + shed.z * 0.1), true); assert.deepEqual([out.x, out.z, out.word], [h.x, h.z, 'object.scrap']); }
  heaps[0]!.left = false; assert.ok(at(heaps[0]!.x, heaps[0]!.z)); assert.notDeepEqual([out.x, out.z], [heaps[0]!.x, heaps[0]!.z]);
  for (const h of heaps) h.left = false; assert.equal(at(shed.x, shed.z), false);
});
/** Что рука возьмёт сама перед ударом; '' — ничего не меняет. */
const arms = (held: string, bag: Record<string, number>): string => {
  const items = ['', ...Object.keys(bag)]; let took = '';
  const net = { act(a: { n?: number }) { took = items[a.n! + 1]!; }, state: { items, self: { held: items.indexOf(held), slots: Object.values(bag).map((n, i) => ({ item: i + 1, n })) } } } as unknown as Net;
  const r = new Reach(net, {} as never, {} as never, {} as never) as unknown as { arm(by: string): void }, real = performance.now; performance.now = () => 1e6; try { r.arm('damage'); } finally { performance.now = real; } return took;
};
test('без гвоздей гвоздомёт сам в руку не идёт и уступает топору', () => {
  assert.equal(arms('flashlight', { flashlight: 1, nailgun: 1 }), '');
  assert.equal(arms('flashlight', { flashlight: 1, nailgun: 1, nails: 5 }), 'nailgun');
  assert.equal(arms('nailgun', { nailgun: 1, axe: 1 }), 'axe');
});
