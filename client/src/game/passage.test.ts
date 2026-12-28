/** Проход главы 5: игрок упирается в задвижку раньше, чем сервер начнёт возвращать его на место, а снятая шапка открывает путь. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCollide } from '../world/collide.ts';
import { nearestS, parseWorld, railAt, type RailPose, type WorldFile } from '../world/data.ts';
import { passage } from './passage.ts';

const file = (f: string): Buffer => readFileSync(new URL(`../../../${f}`, import.meta.url)), bin = file('assets/world/ch5.bin');
const d = parseWorld(JSON.parse(file('assets/world/ch5.json').toString()) as WorldFile, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const door = (JSON.parse(file('data/chapters/ch5.json').toString()) as { cast: { door: { s: [number, number]; d: number } } }).cast.door;
const a: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, b = { ...a };
/** Та же рамка, что в doorway на сервере. */
const caught = (x: number, z: number): boolean => { const s = nearestS(d.rail, x, z); railAt(d.rail, s, a); railAt(d.rail, s + 1, b); const side = (x - a.x) * (b.z - a.z) - (z - a.z) * (b.x - a.x); return s >= door.s[0] - 0.3 && s <= door.s[1] + 0.3 && Math.abs(side - door.d) <= 0.7; };
/** Идём по 5 см: сколько шагов сервер вернул бы и где встали. */
const go = (state: number, x: number, z: number, dx: number, dz: number): { back: number; x: number; z: number } => {
  const c = createCollide(d), o = { x, z }; let back = 0; passage(c, 7, state);
  for (let i = 0; i < 160; i++) { c.slide(o.x, o.z, dx, dz, 0.32, o, c.floor(o.x, o.z, 1)); if (caught(o.x, o.z)) back++; } return { back, ...o };
};
test('рамка в тесте та же, что у сервера', () => { const go = file('server/internal/rules/ch5.go').toString(); assert.ok(/s < d\.S\[0\]-0\.3 \|\| s > d\.S\[1\]\+0\.3 \|\| off > 0\.85 \{/.test(go) && /if off > 0\.7 \{/.test(go), 'числа в doorway сменились: поправь DEEP и caught'); });
test('пока шапка на голове, в проём не зайти ни изнутри, ни снаружи, ни наискось', () => {
  for (const from of [9, 4]) for (let z = 156.8; z < 159.3; z += 0.2) for (const w of [-0.6, -0.3, 0, 0.3, 0.6]) { const s = Math.sign(6.5 - from), r = go(64, from, z, 0.05 * s * Math.cos(w), 0.05 * Math.sin(w)); assert.equal(r.back, 0, `от ${from}, ${z.toFixed(1)}, угол ${w}: ${JSON.stringify(r)}`); }
});
test('шапка снята — проходят в обе стороны', () => { const r = go(128, 9, 158, -0.05, 0), q = go(128 | 256, 4, 158, 0.05, 0); assert.ok(r.back > 0 && r.x < 5.5, JSON.stringify(r)); assert.ok(q.back > 0 && q.x > 7.5, JSON.stringify(q)); });
