/** Проёмы и концы лавок: под углом до 45° и мимо середины на 25 см героя проводит внутрь, а не держит у косяка. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import type { Pose } from './train.ts';

const data = new URL('../../../data/', import.meta.url).href;
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Hero } = await import('./hero.ts'), { CARS, car } = await import('./train.ts');

const flat = { height: () => 0, water: () => 0, walkable: () => true, slide: (x: number, z: number, dx: number, dz: number, _r: number, o: { x: number; z: number }) => { o.x = x + dx; o.z = z + dz; } } as unknown as World;
const net = { state: { self: { stamina: 100, speed: 100 }, me: 1, entities: new Map(), types: [], led: false }, sendMove() { /* сети нет */ } } as unknown as Net;
const poses: Pose[] = [{ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, ...Array.from({ length: CARS }, (_, i) => ({ x: 40, y: 0, z: -14 * i, yaw: 0.6, pitch: 0.01 }))];
const it = { moveX: 0, moveY: 1, lookX: 0, lookY: 0, sprint: false, crouch: false } as unknown as Intents;

/** Проход: где стоим, куда идём (yaw прямо), и как понять, что прошли. */
interface Way { name: string; f: number; x: number; z: number; yaw: number; ok: (h: InstanceType<typeof Hero>) => boolean; mate?: [number, number] }
const ways: Way[] = [
  { name: 'кабина → вагон', f: 1, x: 0, z: -2.1, yaw: Math.PI, ok: (h) => h.frame === 2 },
  { name: 'кабина → вагон, второй у рации', f: 1, x: 0, z: -2.1, yaw: Math.PI, ok: (h) => h.frame === 2, mate: [-0.6, -1.7] },
  { name: 'вагон → кабина', f: 2, x: 0, z: 4.75, yaw: 0, ok: (h) => h.frame === 1 && h.hop < 0 && h.z > -2.3 },
  { name: 'вагон → кабина, второй у рации', f: 2, x: 0, z: 4.75, yaw: 0, ok: (h) => h.frame === 1 && h.hop < 0 && h.z > -2.3, mate: [-0.6, -1.7] },
];
for (const s of [-1, 1]) for (const mate of [undefined, [-0.6, -1.65] as [number, number]]) ways.push({ name: `боковая дверь кабины ${s < 0 ? 'справа' : 'слева'}${mate ? ', второй у рации' : ''}`, f: 1, x: s * 0.55, z: -2, yaw: s * Math.PI / 2, ok: (h) => h.canLeap && h.leap.kind === 'alight', mate });
for (let f = 2; f <= CARS; f++) {
  ways.push({ name: `${car(f)!.id}: салон → передняя площадка`, f, x: 0, z: 3.6, yaw: 0, ok: (h) => h.frame !== f || h.z > 4.6 }, { name: `${car(f)!.id}: передняя площадка → салон`, f, x: 0, z: 4.9, yaw: Math.PI, ok: (h) => h.z < 3.9 });
  ways.push({ name: `${car(f)!.id}: салон → задняя площадка`, f, x: 0, z: -3.6, yaw: Math.PI, ok: (h) => h.frame !== f || h.z < -4.6 }, { name: `${car(f)!.id}: задняя площадка → салон`, f, x: 0, z: -4.9, yaw: 0, ok: (h) => h.z > -3.9 });
  if (f < CARS) ways.push({ name: `${car(f)!.id} → следующий`, f, x: 0, z: -4.6, yaw: Math.PI, ok: (h) => h.frame === f + 1 }, { name: `следующий → ${car(f)!.id}`, f: f + 1, x: 0, z: 4.6, yaw: 0, ok: (h) => h.frame === f });
  for (const q of car(f)!.fittings) if (q.id === 'bench' || q.id === 'chest' || q.id === 'workbench') for (const d of [1, -1]) if (Math.abs(q.at[2] - d * 0.75) < 4) ways.push({ name: `${car(f)!.id}: мимо ${q.id} ${q.at[0]}, ${q.at[2]}`, f, x: 0, z: q.at[2] - d * 0.75, yaw: d > 0 ? 0 : Math.PI, ok: (h) => h.frame !== f || d * (h.z - q.at[2]) > 0.3 });
}
/** Сколько секунд даём: идти тут от 0,5 до 1 м, шагом это 0,2–0,35 с. */
const TIME = 1.5;

for (const [name, dt] of [['60 кадров', 1 / 60], ['30 кадров', 1 / 30], ['15 кадров', 1 / 15]] as const) test(`в проём проводит: ${name}`, () => {
  const bad: string[] = []; let n = 0, slow = 0;
  for (const w of ways) for (const off of [-0.25, -0.12, 0, 0.12, 0.25]) for (const deg of [-45, -30, -15, 0, 15, 30, 45]) for (const sprint of [false, true]) {
    if (w.name.startsWith('боковая') && Math.abs(off) + Math.abs(deg) / 180 >= 0.41 && Math.sign(off) === Math.sign(deg)) continue; // сразу и мимо, и прочь от середины: смотрит уже не в дверь, а в угол
    const h = new Hero(), yaw = w.yaw + deg * Math.PI / 180, c = Math.cos(w.yaw), s = Math.sin(w.yaw);
    h.place(w.f, w.x + off * c, car(w.f)!.floor, w.z - off * s, yaw, poses, flat); h.yaw = yaw; it.sprint = sprint; if (w.mate) h.other = { frame: 1, x: w.mate[0], z: w.mate[1] };
    let t = 0; for (; t < TIME && !w.ok(h); t += dt) { const f = h.frame; h.update(dt, it, flat, poses, 0, net); if (h.frame !== f && h.hop >= 0 && w.ok(h)) break; }
    n++; if (!w.ok(h)) bad.push(`${w.name}, мимо на ${off}, угол ${deg}${sprint ? ', бегом' : ''}: застрял ${h.frame}: ${h.x.toFixed(2)}, ${h.z.toFixed(2)}`); else slow = Math.max(slow, t);
  }
  const by = new Map<string, number>(); for (const q of bad) { const k = q.split(', мимо')[0]!; by.set(k, (by.get(k) ?? 0) + 1); }
  console.log(`${name}: проходов ${n}, застрял ${bad.length}, самый долгий ${slow.toFixed(2)} с`);
  assert.equal(bad.length, 0, `${bad.length} из ${n}:\n${[...by].map(([k, v]) => `${v} × ${k}`).join('\n')}\n${bad.slice(0, 12).join('\n')}`);
});

test('к рации, рычагам и ящикам подпускает на 0,75 м по полу, рукой достать можно: проводка в дверь от них не уводит', () => {
  const bad: string[] = []; let n = 0; it.sprint = false;
  for (let f = 1; f <= CARS; f++) for (const q of car(f)!.fittings) if (/^(throttle|brake|radio|firebox|woodbox|coalbox|chest|workbench|handbrake)$/.test(q.id)) for (const dx of [-0.3, 0, 0.3]) for (const dz of f === 1 ? [-2, -1.7] : [-0.7, 0, 0.7]) {
    const z = f === 1 ? dz : Math.max(-4.7, Math.min(3.9, q.at[2] + dz)); if (q.id === 'handbrake' && dz) continue;
    const h = new Hero(), yaw = Math.atan2(q.at[0] - dx, q.at[2] - z); h.place(f, dx, car(f)!.floor, z, yaw, poses, flat); h.yaw = yaw; let best = 9;
    for (let t = 0; t < 1.5 && h.frame === f; t += 1 / 60) { h.update(1 / 60, it, flat, poses, 0, net); best = Math.min(best, Math.hypot(h.x - q.at[0], h.z - q.at[2])); }
    n++; if (best > 0.75) bad.push(`${car(f)!.id}, ${q.id} из ${dx}, ${z}: ${best.toFixed(2)} м`);
  }
  assert.ok(n > 40); assert.equal(bad.length, 0, bad.join('\n'));
});

/** Из кабины ногами: из любого места, откуда проём видно, повернулся к нему и пошёл. ms — сколько до земли. */
function leave(x: number, z: number, side: number, o: { v?: number; run?: boolean; dt?: number; off?: number; mate?: boolean; back?: boolean }): { out: boolean; t: number; at: string } {
  const h = new Hero(), dt = o.dt ?? 1 / 60, yaw = Math.atan2(side * 1.15 - x, -2 + (o.off ?? 0) - z); h.place(1, x, car(1)!.floor, z, yaw, poses, flat); h.yaw = o.back ? yaw + Math.PI : yaw; it.sprint = !!o.run; it.moveY = o.back ? -1 : 1; if (o.mate) h.other = { frame: 1, x: -0.6, z: -1.65 };
  let t = 0; for (; t < 3 && (h.frame || h.hop >= 0); t += dt) h.update(dt, it, flat, poses, o.v ?? 0, net); it.moveY = 1; return { out: !h.frame, t, at: `${h.x.toFixed(2)}, ${h.z.toFixed(2)}` };
}
const CAB: [number, number][] = []; for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) for (const z of [-1.65, -1.85, -2, -2.2, -2.3]) CAB.push([x, z]);
test('на стоянке из кабины выходят ногами в открытый проём, на ходу и спиной — нет', () => {
  const bad: string[] = []; let n = 0, slow = 0;
  for (const [x, z] of [...CAB, [0, -2.9], [0.27, -1.62]] as [number, number][]) for (const side of [-1, 1]) for (const run of [false, true]) for (const dt of [1 / 60, 1 / 15]) for (const off of [-0.25, 0, 0.25]) for (const mate of [false, true]) {
    if (z < -2.5 && Math.abs(off) > 0 || mate && Math.hypot(x + 0.6, z + 1.65) < 0.45) continue; // из коридора дверь видно только краем; внутри напарника не стоят
    const q = leave(x, z, side, { run, dt, off, mate }); n++; slow = Math.max(slow, q.t); if (!q.out) bad.push(`из ${x}, ${z} в дверь ${side}, мимо на ${off}${run ? ', бегом' : ''}${mate ? ', второй у рации' : ''}: ${q.at}`);
  }
  console.log(`из кабины ногами: ${n}, не вышел ${bad.length}, самый долгий ${slow.toFixed(2)} с`);
  assert.equal(bad.length, 0, `${bad.length} из ${n}:\n${bad.slice(0, 20).join('\n')}`);
  for (const [x, z] of CAB) for (const side of [-1, 1]) for (const run of [false, true]) { assert.ok(!leave(x, z, side, { v: 1, run }).out, `выпал на ходу из ${x}, ${z}`); assert.ok(!leave(x, z, side, { back: true }).out, `вывалился спиной из ${x}, ${z}`); }
});
test('в кабину с земли заходят шагом, и от рации, рычагов и ящиков на насыпь не роняет', () => {
  const p = poses[1]!;
  for (const side of [-1, 1]) for (const off of [-0.5, 0, 0.5]) for (const deg of [-30, 0, 30]) {
    const h = new Hero(), c = Math.cos(p.yaw), n = Math.sin(p.yaw), lx = side * 2.6, lz = -2 + off, yaw = p.yaw - side * Math.PI / 2 + deg * Math.PI / 180; h.place(0, p.x + lx * c + lz * n, 0, p.z - lx * n + lz * c, yaw, poses, flat); h.yaw = yaw; it.sprint = false;
    let t = 0; for (; t < 3 && (h.frame !== 1 || h.hop >= 0); t += 1 / 60) h.update(1 / 60, it, flat, poses, 0, net); assert.equal(h.frame, 1, `не зашёл: сторона ${side}, мимо на ${off}, угол ${deg}`);
  }
  // Машинист у котла, лицом к нему, шагает вбок вдоль передней стенки.
  for (const side of [-1, 1]) for (const deg of [50, 60, 70, 80, 90]) for (const run of [false, true]) { const h = new Hero(), yaw = side * deg * Math.PI / 180; h.place(1, 0, car(1)!.floor, -1.63, yaw, poses, flat); h.yaw = yaw; it.sprint = run; for (let t = 0; t < 1.5; t += 1 / 60) h.update(1 / 60, it, flat, poses, 0, net); assert.ok(h.frame, `от котла вбок под ${deg}° вышел на насыпь`); }
  for (const q of car(1)!.fittings) if (/^(throttle|brake|radio|firebox|woodbox|coalbox)$/.test(q.id)) for (const x of [-0.3, 0, 0.3]) for (const z of [-2, -1.7]) for (const run of [false, true]) {
    const h = new Hero(), yaw = Math.atan2(q.at[0] - x, q.at[2] - z); h.place(1, x, car(1)!.floor, z, yaw, poses, flat); h.yaw = yaw; it.sprint = run; for (let t = 0; t < 1.5; t += 1 / 60) h.update(1 / 60, it, flat, poses, 0, net); assert.ok(h.frame, `шёл к ${q.id} из ${x}, ${z}, а вышел на насыпь`);
  }
});
