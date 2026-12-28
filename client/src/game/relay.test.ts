/** Встреча 13 и связка 13 на одной лампе: настоящие Night и Duets. Сила плафона — произведение обеих, как в beings.ts, fixture. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { Object3D, Vector3 } from 'three';
import { What, newEvent } from '../net/proto.gen.ts';
import type { Seen } from './beings.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, поля в конструкторе — только transform, см. aloft.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : u.endsWith('/duets.ts') ? { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(u), 'utf8'), { mode: 'transform' }), shortCircuit: true } : next(u, c),
});
const { Night } = await import('./night.ts'), { Duets } = await import('./duets.ts');

/** Лампа 82 под встречей и связкой 13 разом, как в игре: сила плафона — произведение обеих. at — когда связка, счёт от снятого признака; end — чем кончилась встреча, fx следом. */
function both(at: number, end: 'неудача' | 'успех', cars: [number, number] = [2, 2]): { t: number; k: number; other: number }[] {
  const list: Seen[] = [], groups = [0, 1, 2, 3].map(() => new Object3D()), lampKs: ((v: Seen) => number)[] = [], nil = (): boolean => false, eyes = { pos: new Vector3(), dir: new Vector3(0, 0, -1), shake: nil }, fx = { burst: nil };
  const put = (id: number, z: number, n: number): Seen => { const v = { id, name: 'lamp', lampNo: n, x: 0, y: 3.2, z, d2: z * z, age: 9, e: { id, frame: 2, x: 0, y: 3.2, z, fx: n ? 0 : 26, state: 0, yaw: 0 } } as unknown as Seen; list.push(v); return v; }, v = put(82, 2, 0), w = put(83, -2, 1);
  const beings = { list, lampKs, mate: { e: { frame: cars[1], x: 0, z: 0, yaw: 0, state: 0 } } }, roll = { groups, saloons: new Map(), sills: () => [], shiver: nil, fog: nil, knock: nil };
  const night = new Night({ marks: [] } as never, { createProp: () => ({ root: new Object3D() }), fx } as never, {} as never, beings as never, roll as never, eyes as never, { state: { me: 1, entities: new Map([[1, { id: 1, frame: cars[0], x: 0, y: 1, z: 0, yaw: 0, state: 0, fx: 0 }]]) } } as never, {} as never);
  const duets = new Duets({ fx } as never, beings as never, roll as never, { frame: cars[0], z: 0, at: new Vector3() } as never, eyes as never, { mouth: nil, palm: nil, call: nil, bolts: nil } as never), hear = (what: number, key: string, n = 0): void => { const e = newEvent(); e.what = what; e.key = key; e.n = n; night.event(e); };
  const out: { t: number; k: number; other: number }[] = [], step = 1 / 30; let ended = false, fired = false, calm = false;
  for (let i = -120; i < 420; i++) { const t = i * step;
    if (!ended && t >= 0) { ended = true; if (end === 'успех') v.e.fx = 27; else { v.e.fx = 0; hear(What.toast, 'hint.night_relay_miss'); } } if (!calm && t >= 1 && end === 'успех') { calm = true; v.e.fx = 0; }
    if (!fired && t >= at) { fired = true; duets.start(13, 0, 1); hear(What.combo, '', 13); }
    duets.update(step); night.update(step, true, (p) => ({ x: p.x, y: p.y, edge: false })); const f = (q: Seen): number => lampKs[0]!(q) * duets.lamp(q); out.push({ t, k: f(v), other: f(w) }); }
  return out;
}
test('связка 13 в любой миг встречи 13: лампа не застревает тёмной и, взявшись, больше не гаснет', () => {
  for (const end of ['неудача', 'успех'] as const) for (let at = -3.8; at < 7; at += 0.1) { const line = both(at, end), name = `${end}, связка на ${at.toFixed(1)} с`; let dark = 0, longest = 0, lit = false;
    for (const q of line) { if (q.t < Math.max(0, at + 0.12)) { lit = false; continue; } if (q.k < 0.02) dark += 1 / 30; else dark = 0; longest = Math.max(longest, dark); if (q.k > 0.9) lit = true; if (lit) assert.ok(q.k > 0.85, `${name}: взялась и снова ${q.k.toFixed(2)} на ${q.t.toFixed(1)}`); }
    assert.ok(longest < 5.5, `${name}: темно ${longest.toFixed(1)} с`); assert.equal(line.at(-1)!.k, 1, `${name}: в конце горит как прежде`); assert.equal(line.at(-1)!.other, 1, `${name}: соседняя тоже`); }
});
test('связка 13 в темноте после неудачи зажигает и погасшую лампу, в свою очередь и без вспышки', () => {
  const line = both(1, 'неудача'), at = (t: number) => line.find((q) => q.t >= t)!; assert.equal(at(0.8).k, 0, 'до связки темно'); for (const q of line) if (q.t > 1 && q.t < 1.38) assert.ok(q.k < 0.15, `вспыхнула раньше очереди: ${q.k} на ${q.t}`); assert.ok(at(1.6).k > 1.5 && at(2.4).other > 1.5, 'обе светят ярче обычного');
  const far = both(1, 'неудача', [3, 3]); for (const q of far) if (q.t > 0.1 && q.t < 4.9) assert.equal(q.k, 0, 'пара в другом вагоне: связка эту лампу не трогает'); assert.equal(far.at(-1)!.k, 1);
});
test('связка 13 во время встречи: соседние плафоны горят, а нужная всё ещё тлеет', () => { const line = both(-3, 'неудача').filter((q) => q.t > -1.2 && q.t < -0.1), mid = line.map((q) => q.k).sort((a, b) => a - b)[line.length >> 1]!; assert.ok(mid < 0.2, `${mid}`); for (const q of line) assert.ok(q.other > 1.4); });
