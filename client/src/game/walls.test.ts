/** Стены поезда: герой толкается во всё, что есть в вагонах, и ни разу не проходит насквозь и не оказывается снаружи без кнопки. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import type { Pose } from './train.ts';

// @data знает только сборщик: в node показываем, где лежит json, и отдаём его модулем.
const data = new URL('../../../data/', import.meta.url).href;
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Hero } = await import('./hero.ts'), { BODY, CARS, SOLID, TRAIN, car, toWorld } = await import('./train.ts');

const flat = { height: () => 0, water: () => 0, walkable: () => true, slide: (x: number, z: number, dx: number, dz: number, _r: number, o: { x: number; z: number }) => { o.x = x + dx; o.z = z + dz; } } as unknown as World;
const net = { state: { self: { stamina: 100, speed: 100 }, me: 1, entities: new Map(), types: [], led: false }, sendMove() { /* сети нет */ } } as unknown as Net;
const poses: Pose[] = [{ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, ...Array.from({ length: CARS }, (_, i) => ({ x: 40, y: 0, z: -14 * i, yaw: 0.6, pitch: 0.01 }))];
const it = { moveX: 0, moveY: 1, lookX: 0, lookY: 0, sprint: false, crouch: false } as unknown as Intents;
const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);

/** Какой отрезок пересёк шаг, или −1. */
function crossed(f: number, x: number, z: number, X: number, Z: number): number {
  const s = SOLID[f - 1]!;
  for (let i = 0; i < s.length; i += 4) {
    const a = s[i]!, b = s[i + 1]!, c = s[i + 2]!, d = s[i + 3]!;
    if (side(a, b, c, d, x, z) * side(a, b, c, d, X, Z) < 0 && side(x, z, X, Z, a, b) * side(x, z, X, Z, c, d) < 0) return i / 4;
  }
  return -1;
}
/** Куда можно встать: пол комнаты, до стен не ближе тела. */
function stands(f: number): [number, number][] {
  const out: [number, number][] = [], s = SOLID[f - 1]!;
  for (const r of car(f)!.rooms) for (let x = r.x[0] + 0.13; x < r.x[1] - 0.12; x += 0.22) for (let z = r.z[0] + 0.13; z < r.z[1] - 0.12; z += 0.22) {
    let near = 9; for (let i = 0; i < s.length; i += 4) { const bx = s[i + 2]! - s[i]!, bz = s[i + 3]! - s[i + 1]!, t = Math.min(1, Math.max(0, ((x - s[i]!) * bx + (z - s[i + 1]!) * bz) / (bx * bx + bz * bz))); near = Math.min(near, Math.hypot(x - s[i]! - bx * t, z - s[i + 1]! - bz * t)); }
    if (near >= BODY) out.push([x, z]);
  }
  return out;
}
/** Открытый боковой проём кабины: на стоянке в него выходят ногами. Место до шага, поэтому запас — один шаг бегом. */
const doorway = (x: number, z: number, dt: number) => Math.hypot(Math.abs(x) - 0.9, z + 2) < 0.2 + 5.4 * dt;
const GAIT = [['шаг', false, false], ['бег', true, false], ['присев', false, true]] as const;

for (const [name, dt] of [['60 кадров', 1 / 60], ['15 кадров', 1 / 15], ['рывки по 0,1 с', 0.1]] as const) test(`стены поезда держат: ${name}`, () => {
  const holes = new Map<string, number>(); let steps = 0;
  for (let f = 1; f <= CARS; f++) for (const [x, z] of stands(f)) for (let a = 0; a < 16; a++) for (const v of [0, 8]) for (const [gait, sprint, crouch] of GAIT) {
    if ((v || dt < 0.05) && a % 2) continue; // на ходу и мелким шагом хватит восьми сторон
    const h = new Hero(), yaw = a * Math.PI / 8; h.place(f, x, car(f)!.floor, z, yaw, poses, flat); h.yaw = yaw; it.sprint = sprint; it.crouch = crouch;
    for (let t = 0; t < 1.6; t += dt) {
      const x0 = h.x, z0 = h.z, f0 = h.frame, hop = h.hop >= 0; h.update(dt, it, flat, poses, v, net); steps++;
      const say = (w: string) => { const k = `${car(f0)!.id}, ${gait}, ${v} м/с: ${w}`; holes.set(k, (holes.get(k) ?? 0) + 1); };
      if (!h.frame && f0 === 1 && !v && doorway(x0, z0, dt)) break; // стоянка, открытый проём кабины: выходить ногами можно
      if (!h.frame) { say(`вышел наружу сам из ${x0.toFixed(2)}, ${z0.toFixed(2)}`); break; }
      if (hop || h.hop >= 0 || h.frame !== f0) continue; // переход через сцепку
      const w = crossed(f0, x0, z0, h.x, h.z); if (w >= 0) { say(`сквозь ${w} [${[...SOLID[f0 - 1]!.slice(w * 4, w * 4 + 4)].map((q) => q.toFixed(2))}]`); break; }
    }
  }
  assert.ok(steps > 5e4, `шагов ${steps}`);
  assert.equal(holes.size, 0, `дыр ${holes.size}:\n${[...holes].sort((p, q) => q[1] - p[1]).slice(0, 40).map(([k, n]) => `${n} × ${k}`).join('\n')}`);
});

test('с лавки встают в проход, а не в стену, и напарник за стену не выталкивает', () => {
  it.crouch = false; const bad: string[] = [];
  // В проход, вперёд к коленям и назад: в каждую из трёх сторон из лавки можно выйти, вбок к окну нельзя.
  for (let f = 1; f <= CARS; f++) for (const q of car(f)!.fittings) if (q.id === 'bench') for (const dt of [1 / 60, 1 / 15, 0.1]) for (const sprint of [false, true]) for (const at of [0.51, 0.93]) for (const to of ['проход', 'вперёд', 'окно']) {
    const h = new Hero(), s = Math.sign(q.at[0]), way = to === 'вперёд' ? q.yaw : to === 'проход' ? -s * Math.PI / 2 : s * Math.PI / 2; h.place(f, s * at, car(f)!.floor, q.at[2], way, poses, flat); h.yaw = way; it.sprint = sprint; let out = false;
    for (let t = 0; t < 2.5; t += dt) { h.update(dt, it, flat, poses, 0, net); if (!h.frame || h.frame === f && h.hop < 0 && Math.abs(h.x) > 1.04) { out = true; break; } if (to === 'вперёд' && Math.abs(h.z - q.at[2]) > 0.45) break; }
    const stuck = to === 'проход' ? h.x * s > 0.36 : to === 'вперёд' && Math.abs(h.z - q.at[2]) < 0.4;
    if (out || stuck) bad.push(`лавка ${q.at[0]}, ${q.at[2]}, место ${at}, ${to}: ${out ? 'снаружи' : 'застрял'} ${h.frame}: ${h.x.toFixed(2)}, ${h.z.toFixed(2)}`);
  }
  for (let f = 1; f <= CARS; f++) for (const [x, z] of stands(f)) for (let a = 0; a < 8; a++) for (const dt of [1 / 60, 0.1]) {
    const h = new Hero(), yaw = a * Math.PI / 4; h.place(f, x, car(f)!.floor, z, yaw, poses, flat); h.yaw = yaw; it.sprint = true;
    for (let t = 0; t < 1; t += dt) {
      const x0 = h.x, z0 = h.z; h.other = { frame: f, x: h.x - Math.sin(yaw) * 0.05, z: h.z - Math.cos(yaw) * 0.05 }; h.update(dt, it, flat, poses, 0, net); if (!h.frame && f === 1 && doorway(x0, z0, dt * 1.4)) break; /* напарник ещё и подтолкнул */ if (!h.frame) { bad.push(`напарник вытолкнул наружу из ${f}: ${x0.toFixed(2)}, ${z0.toFixed(2)}`); break; }
      if (h.hop >= 0 || h.frame !== f) break; const w = crossed(f, x0, z0, h.x, h.z); if (w >= 0) { bad.push(`напарник протолкнул сквозь ${w} в ${f}`); break; }
    }
  }
  assert.equal(bad.length, 0, `${bad.length}:\n${bad.slice(0, 20).join('\n')}`);
});
test('сход: ставит у подножки, и одна плохая цифра скорости дальше хода поезда не бросит', () => {
  const bad: string[] = [], max = TRAIN.maxSpeed * 0.35;
  for (let f = 1; f <= CARS; f++) for (const q of car(f)!.steps) for (const v of [0, 3, 8, 14, 134, -236, 1e6]) {
    const h = new Hero(), p = poses[f]!, foot = { x: 0, y: 0, z: 0 }; h.place(f, q.to[0], car(f)!.floor, q.to[1], Math.sign(q.x) * Math.PI / 2, poses, flat); it.moveY = 0; h.update(1 / 60, it, flat, poses, v, net); it.moveY = 1;
    if (!h.canLeap || h.leap.kind !== 'alight') { bad.push(`${q.id}: сойти не предлагает`); continue; }
    toWorld(p, q.x + Math.sign(q.x) * 0.35, 0, q.z, foot); const d = Math.hypot(h.leap.x - foot.x, h.leap.z - foot.z), want = Math.min(Math.abs(v) * 0.35, max); if (Math.abs(d - want) > 0.05) bad.push(`${car(f)!.id} ${q.id}, ${v} м/с: в ${d.toFixed(1)} м от подножки вместо ${want.toFixed(1)}`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});
