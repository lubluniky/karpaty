import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createCollide } from './collide.ts';
import { cellAt, EDGE, fakeWorld, heightAt, nearestS, parseWorld, railAt, railLength, TILE, tileAt, type RailPose, type WorldData, type WorldFile } from './data.ts';

/** Ровная плитка 64×64 с заданными стволами и закрытыми клетками. */
function flat(trunks: [number, number, number][], closed: [number, number][] = []): WorldData {
  const d = fakeWorld(), n = trunks.length;
  d.types = trunks.map((_, i) => `t${i}`); d.radius = trunks.map((t) => t[2]); d.count = n;
  d.type = Uint8Array.from(trunks, (_, i) => i); d.x = Float32Array.from(trunks, (t) => t[0]); d.z = Float32Array.from(trunks, (t) => t[1]); d.y = new Float32Array(n); d.scale = new Float32Array(n).fill(1);
  d.nav.fill(1); for (const [x, z] of closed) { const t = tileAt(d, x, z); d.nav[(t * TILE + z - d.tileZ[t]!) * TILE + x - d.tileX[t]!] = 0; }
  return d;
}
const out = { x: 0, z: 0 };
const walk = (d: WorldData, x: number, z: number, dx: number, dz: number, steps: number, r = 0.3) => { const c = createCollide(d); out.x = x; out.z = z; for (let i = 0; i < steps; i++) c.slide(out.x, out.z, dx, dz, r, out); return { x: out.x, z: out.z }; };

test('slide обходит ствол, не входит в него и не застревает', () => {
  const d = flat([[20.5, 30, 0.4]]), c = createCollide(d); let x = 20.42, z = 27;
  for (let i = 0; i < 120; i++) { c.slide(x, z, 0, 0.053, 0.3, out); x = out.x; z = out.z; assert.ok(Math.hypot(x - 20.5, z - 30) >= 0.7 - 1e-3, `внутри ствола на шаге ${i}`); }
  assert.ok(z > 31, `застрял на z=${z}`);
});
test('slide скользит вдоль закрытых клеток и не цепляется за их углы', () => {
  const wall = Array.from({ length: 30 }, (_, i) => [15 + i, 40] as [number, number]), p = walk(flat([], wall), 18, 38, 0.04, 0.04, 200);
  assert.ok(p.x > 25.9, `зацепился на x=${p.x}`); assert.ok(p.z < 40 - 0.29, `прошёл сквозь стену: z=${p.z}`);
});
test('slide не пролетает сквозь ствол большим шагом и не проталкивает в щель уже героя', () => {
  assert.ok(walk(flat([[20, 30, 0.4]]), 20, 28, 0, 5, 1).z < 30);
  const p = walk(flat([[19.6, 30, 0.35], [20.4, 30, 0.35]]), 20, 28, 0, 0.06, 80); assert.ok(p.z < 30, `пролез в щель 0.1 м: ${p.z}`);
});
test('за край мира не выйти, срубленное не мешает и не предлагается', () => {
  const far = walk(flat([]), 0, 100, 1, 0, 400); assert.ok(far.x < 128 && far.x > 126, `край: ${far.x}`);
  const d = flat([[20, 30, 0.4]]), c = createCollide(d); assert.equal(c.nearest(20, 31, 1), 0); c.state[0] = 1; assert.equal(c.nearest(20, 31, 1), -1);
  c.slide(20, 29, 0, 1, 0.3, out); assert.ok(Math.abs(out.z - 30) < 1e-6);
});
test('случайные прогулки по заглушке: ни шагу внутрь ствола', () => {
  const d = fakeWorld(), c = createCollide(d); let a = 1, x = 4, z = 100, moved = 0;
  for (let i = 0; i < 20000; i++) {
    if (i % 90 === 0) a = (a * 16807) % 2147483647; const w = a / 2147483647 * 6.283; c.slide(x, z, Math.sin(w) * 0.07, Math.cos(w) * 0.07, 0.3, out); moved += Math.hypot(out.x - x, out.z - z); x = out.x; z = out.z;
    assert.ok(c.walkable(x, z)); const n = c.nearest(x, z, 0.29); if (n >= 0 && d.radius[d.type[n]!]! > 0) assert.ok(Math.hypot(x - d.x[n]!, z - d.z[n]!) > d.radius[d.type[n]!]! * d.scale[n]! + 0.27, `шаг ${i}: внутри ${n}`);
  }
  assert.ok(moved > 700, `почти стоял: ${moved}`);
});
test('постройки: стена держит, под потолком проходим, на помост заходим по ступеням и сходим с края', () => {
  const d = flat([]); d.heights.fill(0); d.walls = [{ x: 30, z: 40, hx: 3, hz: 0.1, yaw: 0.6, y0: 0, y1: 2.4 }, { x: 10, z: 40, hx: 3, hz: 0.1, yaw: 0, y0: 2.1, y1: 2.4 }, { x: 45, z: 40, hx: 0.16, hz: 0.15, yaw: 0, y0: 0, y1: 0.45 }]; d.floors = [{ x: -20, z: 40, hx: 2, hz: 2, yaw: 0, y: 1.4 }, { x: -20, z: 37, hx: 1, hz: 1, yaw: 0, y: 0, y1: 1.4, axis: 'z' }];
  const c = createCollide(d), go = (x: number, z: number, dx: number, dz: number, n: number) => { let y = 0; out.x = x; out.z = z; for (let i = 0; i < n; i++) { c.slide(out.x, out.z, dx, dz, 0.3, out, y); y = c.floor(out.x, out.z, y); } return { x: out.x, z: out.z, y }; };
  const w = go(30, 38, 0, 0.05, 300), n = (w.x - 30) * Math.sin(0.6) + (w.z - 40) * Math.cos(0.6), t = (w.x - 30) * Math.cos(0.6) - (w.z - 40) * Math.sin(0.6); assert.ok(n < -0.39 || Math.abs(t) > 3.25, `сквозь стену: ${n} ${t}`);
  assert.ok(go(10, 38, 0, 0.05, 80).z > 41, 'балка над головой не должна держать');
  assert.ok(go(45, 38, 0, 0.05, 80).z < 39.6, 'сквозь табурет высотой в шаг не проходят');
  assert.ok(go(-20, 45, 0, -0.05, 100).z > 42.29, 'на помост сбоку не залезть'); const up = go(-20, 35, 0, 0.05, 100); assert.ok(up.z > 39 && Math.abs(up.y - 1.4) < 1e-6, `не поднялся: ${JSON.stringify(up)}`);
  const down = go(-20, 35, 0, 0.05, 180); assert.ok(down.z > 43 && down.y === 0, `не сошёл: ${JSON.stringify(down)}`);
});
test('railAt идёт через точки, nearestS его обращает', () => {
  const rail = Float32Array.from({ length: 200 * 3 }, (_, k) => { const s = Math.floor(k / 3) * 4; return [260 * (1 - Math.cos(s / 260)), s * 0.01, 260 * Math.sin(s / 260)][k % 3]!; }).slice(0, 90 * 3), p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
  railAt(rail, 40, p); assert.ok(Math.abs(p.x - rail[30]!) < 1e-4 && Math.abs(p.yaw - 40 / 260) < 1e-3 && Math.abs(p.grade - 0.01) < 1e-4);
  for (let s = 0; s < railLength(rail); s += 7.3) { railAt(rail, s, p); const o = 9 * Math.sin(s), x = p.x + Math.cos(p.yaw) * o, z = p.z - Math.sin(p.yaw) * o; assert.ok(Math.abs(nearestS(rail, x, z) - s) < 0.05 || s < 9, `s=${s}: ${nearestS(rail, x, z)}`); }
});
for (const ch of [1, 2, 3, 4, 5]) {
  const f = new URL(`../../../assets/world/ch${ch}`, import.meta.url).pathname; if (!existsSync(f + '.json')) continue;
  test(`глава ${ch}: файл читается, края плиток сходятся, рельсы над землёй`, () => {
    const b = readFileSync(f + '.bin'), d = parseWorld(JSON.parse(readFileSync(f + '.json', 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
    for (let t = 0; t < d.tiles; t++) { const n = tileAt(d, d.tileX[t]! + 64, d.tileZ[t]!); if (n >= 0) for (let j = 0; j < EDGE; j++) assert.equal(d.heights[(t * EDGE + j) * EDGE + 64], d.heights[(n * EDGE + j) * EDGE]); }
    for (let s = 0; s <= railLength(d.rail); s += 2) { railAt(d.rail, s, p); assert.ok(tileAt(d, p.x, p.z) >= 0, `путь вне плиток у s=${s}`); assert.ok(heightAt(d, p.x, p.z) < p.y - 0.2, `рельс в земле у s=${s}`); }
    for (const [k, q] of Object.entries(d.points)) if (q.s === undefined) assert.ok(cellAt(d, d.nav, q.x, q.z) & 1, `точка ${k} недоступна`);
  });
}
test('ель на путях твёрдая по всей длине, распиленная пропускает по рельсам, а половины лежат', () => {
  const d = flat([[20, 30, 0.45]]); d.types = ['fallen']; d.yaw = Float32Array.of(Math.PI / 2); const c = createCollide(d);
  const go = (x: number, from: number, dz: number) => { out.x = x; out.z = from; for (let i = 0; i < 120; i++) c.slide(out.x, out.z, 0, dz, 0.3, out); return out.z; };
  for (const x of [13, 17, 19.9, 23, 27]) { assert.ok(go(x, 27, 0.05) < 29.5, `прошёл сквозь ствол у x=${x}`); assert.ok(go(x, 33, -0.05) > 30.5, `прошёл сквозь ствол обратно у x=${x}`); }
  assert.ok(go(29, 27, 0.05) > 32, 'не обошёл конец ствола');
  c.state[0] = 1; for (const x of [18.6, 20, 20.8]) assert.ok(go(x, 27, 0.05) > 32, `распиленный ствол держит у x=${x}`); for (const x of [14, 25]) assert.ok(go(x, 27, 0.05) < 29.5, `прошёл сквозь половину у x=${x}`);
});
test('ель на путях: модель лежит там же, где твёрдый ствол мира, и рядом нет похожих брёвен', () => {
  const b = readFileSync('assets/models/props/fallen_tree.glb'), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const whole = g.nodes.find((n: { name?: string }) => n.name === 'whole').children.map((i: number) => g.nodes[i]).find((n: { mesh?: number }) => n.mesh !== undefined);
  const box = g.accessors[g.meshes[whole.mesh].primitives[0].attributes.POSITION], mid = (k: number) => (box.min[k] + box.max[k]) / 2 * whole.scale[k] + whole.translation[k];
  assert.ok(Math.abs(mid(2)) < 0.3, `середина ствола в ${mid(2).toFixed(2)} м от нуля вдоль пути`);
  const bin = readFileSync('assets/world/ch1.bin'), d = parseWorld(JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), at = d.points['tree']!, near: string[] = []; let trunk = -1;
  for (let i = 0; i < d.count; i++) { const t = d.types[d.type[i]!]!, l = Math.hypot(d.x[i]! - at.x, d.z[i]! - at.z); if (t === 'fallen') { trunk = i; assert.ok(l < 1, `ствол мира в ${l.toFixed(2)} м от точки tree`); } else if (t === 'log' && l < 40) near.push(`${t} в ${l.toFixed(0)} м`); }
  assert.ok(trunk >= 0); assert.ok(Math.abs(mid(0) - 0.6) < 0.3, `середина поперёк: ${mid(0)}`); assert.deepEqual(near, []);
});
test('ворота главы 2 держат, пока сервер их не поднял, и щели у столбов нет', () => {
  const b = readFileSync('assets/world/ch2.bin'), d = parseWorld(JSON.parse(readFileSync('assets/world/ch2.json', 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), c = createCollide(d), z = 200.5;
  const go = (x: number, from: number, dz: number) => { out.x = x; out.z = from; for (let i = 0; i < 160; i++) c.slide(out.x, out.z, 0, dz, 0.3, out); return out.z; }, set = (shut: boolean) => c.bar(1, 0, z, 0, 2.8, 0.2, shut);
  assert.ok(go(0, 197, 0.05) > 203, 'без ворот путь открыт'); set(true); set(true);
  for (let x = -4; x <= 4; x += 0.25) { assert.ok(go(x, 197, 0.05) < z, `прошёл сквозь ворота у x=${x}`); assert.ok(go(x, 204, -0.05) > z, `прошёл обратно у x=${x}`); }
  set(false); set(false); assert.ok(go(0, 197, 0.05) > 203, 'поднятые ворота держат');
});
