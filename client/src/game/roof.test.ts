/** Дорога на крышу: люк ловится взглядом с любого места у лестницы и важнее двери, а дверь — только сама створка, не стена рядом. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import type { Intents } from '../input/types.ts';
import type { Net } from '../net/types.ts';
import type { Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { Want } from './want.ts';

const data = new URL('../../../data/', import.meta.url).href;
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Reach } = await import('./action.ts'), { Hero } = await import('./hero.ts'), { ARM, car, ladderAt, rungs } = await import('./train.ts'), { Anim, Kind } = await import('../net/proto.gen.ts');

const poses = [0, 1, 2, 3].map((i) => ({ x: i * 3, y: 0.5, z: -i * 11, yaw: 0.6, pitch: 0.01 })), still = { moveX: 0, moveY: 0, lookX: 0, lookY: 0 } as unknown as Intents;
const world = { height: () => 0, water: () => 0, walkable: () => true, slide() { /* леса нет */ }, nearestObject: () => -1 } as unknown as World;
/** Стоим в вагоне frame в точке x, z и смотрим на точку to вагона. Что говорит кнопка? */
function at(frame: number, x: number, z: number, to: [number, number, number], open = false, roof = false) {
  const d = car(frame)!, sent: number[] = [], me = { state: 0, frame, target: 0 }, state = { me: 1, self: { stamina: 100, speed: 100, held: 0, slots: [] }, entities: new Map([[1, me]]), objects: new Map(), items: [''], recipes: [], types: [], led: false, world: { phase: 0 }, train: { throttle: 0, brake: 0 } };
  const net = { state, act: (a: { do: number }) => sent.push(a.do), sendMove() { /* сети нет */ } } as unknown as Net, h = new Hero();
  h.place(frame, x, roof ? d.roof : d.floor, z, 0, poses, world); const ex = to[0] - x, ez = to[2] - z, ey = to[1] - (h.y + 1.62); h.yaw = Math.atan2(ex, ez); h.pitch = Math.atan2(ey, Math.hypot(ex, ez));
  h.update(1 / 60, still, world, poses, 6, net);
  const p = poses[frame]!, w = (a: number, b: number, c: number) => { const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), f = c * cp - b * sp; return new Vector3(p.x + a * Math.cos(p.yaw) + f * Math.sin(p.yaw), p.y + b * cp + c * sp, p.z - a * Math.sin(p.yaw) + f * Math.cos(p.yaw)); };
  const list = d.doors!.map((q, i) => { const v = w(q.x, d.floor, q.z); return { id: 10 + i, kind: Kind.build, name: 'door', x: v.x, y: v.y, z: v.z, d2: 1, anim: 0, e: { frame, state: open ? 2 : 0, x: q.x, y: d.floor, z: q.z, hp: 100, value: 0 } } as unknown as Seen; });
  const beings = { list, map: new Map(list.map((v) => [v.id, v])), mate: null, has: () => true } as unknown as Beings, want = { gather: false, has: () => false } as unknown as Want, eye = w(h.x, h.y + 1.62, h.z);
  const r = new Reach(net, { action() { /* экрана нет */ } } as unknown as Ui, beings, want); r.update(1 / 60, still, h, { pos: eye, dir: w(...to).sub(eye).normalize() } as unknown as Eyes, world, poses); return { deed: r.deed, h, r };
}
const LADDER: [number, number, number] = [-0.72, 2.2, -4.2], LID: [number, number, number] = [-0.72, 3.3, -3.95];
const spots = [[-0.7, -3.4], [-0.3, -3.6], [0, -3.7], [0.2, -3.4], [0, -3], [-0.6, -2.9]] as const;

test('люк и лестница в салоне: «на дах» с любого места рядом, дверь открыта или закрыта', () => {
  for (const open of [false, true]) for (const [x, z] of spots) for (const to of [LADDER, LID]) assert.equal(at(2, x, z, to, open).deed, 'climb', `${x},${z} → ${to}, дверь ${open ? 'открыта' : 'закрыта'}`);
});
test('лестница за торцом: с площадки взгляд на неё важнее схода с подножки', () => {
  assert.equal(at(2, 0.6, -4.75, [0.85, 2.2, -5.25]).deed, 'climb'); assert.equal(at(3, -0.6, 4.75, [-0.85, 2.2, 5.25]).deed, 'climb'); assert.equal(at(2, 0.75, -4.75, [2, 1.6, -4.75]).deed, 'alight');
});
test('дверь: створка — да, глухая стена и пустой проём — нет', () => {
  for (const [f, z, s] of [[2, 4.3, -1], [2, -4.3, 1], [3, 4.3, -1], [3, -4.3, 1]] as const) {
    const k = Math.sign(z), from = z - k * 1.2, out = z + k * 0.5;
    for (const y of [1.6, 2.2, 2.8]) assert.equal(at(f, 0, from, [0.1, y, z]).deed, 'door', `вагон ${f}, закрытая створка ${z}`);
    for (const x of [-0.75, 0.75]) { const d = at(f, 0, from, [x, 2.2, z]).deed; assert.notEqual(d, 'door', `вагон ${f}, стена ${x}`); assert.notEqual(at(f, 0, from, [x, 2.2, z], true).deed, 'door', `вагон ${f}, стена ${x}, дверь открыта`); }
    assert.notEqual(at(f, 0, from, [0, 2, z + k * 3], true).deed, 'door', 'открытый проём'); assert.equal(at(f, -s * 0.2, out, [s * 0.36, 2.2, z + k * 0.45], true).deed, 'door', `вагон ${f}: открытую створку видно с площадки`);
  }
});
test('подъём через люк и спуск: приходим наверх и обратно на пол, кнопка «вниз» у люка есть', () => {
  const { h } = at(2, -0.3, -3.6, LID), net = { state: { me: 1, self: { stamina: 100, speed: 100 }, entities: new Map([[1, { state: 0, target: 0 }]]), types: [], led: false }, sendMove(...a: number[]) { shown.push(a[6]! & 127); } } as unknown as Net, d = car(2)!, shown: number[] = []; let worst = 0, open = false;
  const go = () => { h.jump(poses); for (let i = 0; i < 150 && (i === 0 || h.hop >= 0); i++) { h.update(1 / 60, still, world, poses, 6, net); open ||= h.hatch; if (h.y + 1.62 > d.roof - 0.3 && h.y + 0.3 < d.roof) worst = Math.max(worst, Math.hypot(h.x + 0.72, h.z + 3.93)); } h.update(1 / 60, still, world, poses, 6, net); };
  go(); assert.ok(shown.filter((k) => k === Anim.climb).length > 60 && shown.at(-1) !== Anim.climb, 'напарник видит, что лезем, и только пока лезем'); assert.ok(h.roof && Math.abs(h.y - d.roof) < 0.05); assert.ok(open && !h.hatch, 'люк открывался и закрылся'); assert.ok(h.canLeap && h.leap.kind === 'descend'); go(); assert.ok(!h.roof && Math.abs(h.y - d.floor) < 0.05); assert.ok(worst < 0.25, `в проёме отошли от люка на ${worst.toFixed(2)} м`);
  const a = h.x, b = h.z; h.update(1 / 60, still, world, poses, 6, net); assert.ok(Math.hypot(h.x - a, h.z - b) < 0.1, 'после спуска стоим на свободном месте'); assert.ok(h.canLeap && h.leap.kind === 'climb', 'и можно обратно');
});
test('посадка: предлагают тому, кто смотрит на поезд или пятится к нему; лицом к лесу молчат', () => {
  const free = { ...world, slide(x: number, z: number, dx: number, dz: number, _r: number, out: { x: number; z: number }) { out.x = x + dx; out.z = z + dz; } } as unknown as World, apart = poses.map((q, k) => ({ ...q, x: k * 60 })), p = apart[2]!, d = car(2)!, q = d.steps[0]!, side = Math.sign(q.x), net = { state: { me: 1, self: { stamina: 100, speed: 100 }, entities: new Map([[1, { state: 0, target: 0 }]]), types: [], led: false }, sendMove() { /* сети нет */ } } as unknown as Net;
  const stand = (turn: number, v = 0, it: Partial<Intents> = {}, frames = 1) => { const h = new Hero(), x = q.x + side * 0.5, c = Math.cos(p.yaw), n = Math.sin(p.yaw); h.place(0, p.x + x * c + q.z * n, 0, p.z - x * n + q.z * c, p.yaw - side * Math.PI / 2 + turn, apart, free); for (let i = 0; i < frames; i++) h.update(1 / 60, { ...still, ...it }, free, apart, v, net); return h; };
  for (const a of [0, 0.6, -0.6, 1.1, -1.1]) { const h = stand(a); assert.ok(h.canLeap && h.leap.kind === 'board', `поворот ${a}`); }
  for (const a of [Math.PI, 2.2, -2.2]) { assert.ok(!stand(a).canLeap, `лицом к лесу, ${a}`); assert.ok(stand(a, 4).canLeap, 'на ходу сесть можно всегда'); }
  const h = stand(Math.PI, 0, { moveY: -1 }, 6); assert.ok(h.hop >= 0 || h.canLeap, 'пятится к поезду: сел или может сесть');
});
/** Кабина: рычаги, топка и рация стоят на своих местах, задание просит регулятор. */
function cab(x: number, z: number, to: [number, number, number], o: { assist: number; mate?: [number, number]; asked?: string; axe?: number; by?: [number, number] }) {
  const p = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, d = car(1)!, me = { state: 0, frame: 1, target: 0 }, state = { me: 1, self: { stamina: 100, speed: 100, held: 0, slots: [] }, entities: new Map([[1, me]]), objects: new Map(), items: [''], recipes: [], types: [], led: false, world: { phase: 0 }, train: { throttle: 0, brake: 0 } };
  const net = { state, act() { /* сети нет */ }, sendMove() { /* сети нет */ } } as unknown as Net, h = new Hero(); h.place(1, x, d.floor, z, 0, [p, p], world); const eye = new Vector3(x, d.floor + 1.62, z), dir = new Vector3(...to).sub(eye).normalize(); h.yaw = Math.atan2(dir.x, dir.z); h.update(1 / 60, still, world, [p, p], 0, net);
  const list = d.fittings.filter((q) => ['firebox', 'throttle', 'brake', 'whistle', 'radio'].includes(q.id)).map((q, i) => ({ id: 10 + i, kind: Kind.build, name: q.id, x: q.at[0], y: q.at[1], z: q.at[2], d2: 1, anim: 0, e: { frame: 1, state: 0, x: q.at[0], y: q.at[1], z: q.at[2], hp: 100, value: 0 } }) as unknown as Seen);
  if (o.mate) list.push({ id: 2, kind: Kind.player, name: 'player', x: o.mate[0], y: d.floor, z: o.mate[1], d2: (o.mate[0] - x) ** 2 + (o.mate[1] - z) ** 2, anim: 0, e: { frame: 1, state: 2, x: o.mate[0], y: d.floor, z: o.mate[1], hp: 0, value: 0 } } as unknown as Seen);
  if (o.axe !== undefined) { const root = new Group(), body = new Mesh(new BoxGeometry(0.05, 0.704, 0.226)); body.position.set(0, 0.24, -0.089); root.add(body); root.position.set(500, 0, 0); root.rotation.y = o.axe; list.push({ id: 3, kind: Kind.item, name: 'axe', x: 0.72, y: 1.95, z: -2.9, d2: 1, anim: 0, root, e: { frame: 1, state: 0, x: 0.72, y: 1.95, z: -2.9, hp: 1, value: 0 } } as unknown as Seen); }
  const beings = { list, map: new Map(list.map((v) => [v.id, v])), mate: o.by ? { x: o.by[0], z: o.by[1], e: { state: 0 } } : null, has: () => true, body: (v: Seen, _: number, out: Vector3) => out.set(v.x, v.y + 0.18, v.z) } as unknown as Beings, r = new Reach(net, { action() { /* экрана нет */ } } as unknown as Ui, beings, { gather: false, has: (n: string) => n === (o.asked ?? 'throttle') } as unknown as Want); r.assist = o.assist; r.update(1 / 60, still, h, { pos: eye, dir } as unknown as Eyes, world, [p, p]); return r.deed;
}
test('кабина: лицом в проём рычаг не выигрывает ни с одной точки, а глядя на рычаг берёшь его', () => {
  let n = 0; for (const assist of [0.04, 0.12]) for (const asked of ['throttle', 'brake', 'whistle', 'radio']) for (let x = -0.7; x <= 0.71; x += 0.1) for (let z = -2.4; z <= -1.69; z += 0.1) for (const s of [-1, 1]) for (const a of [-0.2, 0, 0.2]) for (const y of [1.3, 2, 2.6]) { const deed = cab(x, z, [s * 1.15, y, -2 + a], { assist, asked }); n++; assert.ok(deed === 'none' || deed === 'alight', `${x.toFixed(1)}, ${z.toFixed(1)} в проём ${s}: ${deed}`); }
  assert.ok(n > 5000, `точек ${n}`); assert.equal(cab(0.75, -2, [1.15, 2.4, -2], { assist: 0.12 }), 'alight'); assert.equal(cab(0, -1.9, [0.27, 2.5, -1.34], { assist: 0.04 }), 'throttle'); assert.equal(cab(0.5, -1.9, [0.72, 2.15, -1.31], { assist: 0.04, asked: 'whistle' }), 'brake');
});
test('напарник лежит: поднять его важнее рычага, даже если смотришь поверх', () => {
  for (const to of [[0.27, 2.5, -1.34], [0.2, 2.6, -1.3], [0.1, 1.3, -1.5]] as [number, number, number][]) assert.equal(cab(0, -2.4, to, { assist: 0.04, mate: [0.1, -1.7] }), 'revive'); assert.notEqual(cab(0, -1.8, [0.27, 2.5, -1.34], { assist: 0.04, mate: [-0.1, -3] }), 'revive', 'лежит за спиной');
  // Сервер поднимает с 1,9 м: ближе кнопка есть, дальше её нет, даже если смотреть прямо на лежащего.
  assert.equal(cab(0, -2.8, [0, car(1)!.floor, -1], { assist: 0.04, mate: [0, -1] }), 'revive', 'лежит в 1,8 м'); assert.notEqual(cab(0, -3.1, [0, car(1)!.floor, -1], { assist: 0.04, mate: [0, -1] }), 'revive', 'лежит в 2,1 м');
});
test('топор в углу кабины: точка на любой его части — «взяти», и из-за плеча напарника; рядом с ним — нет', () => {
  for (const assist of [0.04, 0.12]) for (const axe of [0, 0.7, 2.4]) for (const [x, z] of [[-0.6, -2.3], [0, -1.8], [0, -2.7], [0.6, -2.1], [0.6, -2.4]] as const) for (let k = 0; k <= 10; k++) for (const w of [-0.19, -0.09, 0.02]) {
    const to: [number, number, number] = [0.72 + Math.sin(axe) * w, 1.95 - 0.1 + k * 0.068, -2.9 + Math.cos(axe) * w]; assert.equal(cab(x, z, to, { assist, axe, asked: 'axe' }), 'pick', `${x}, ${z}, поворот ${axe}, высота ${to[1].toFixed(2)}`); assert.equal(cab(x, z, to, { assist, axe, asked: 'axe', by: [(x + 0.72) / 2, (z - 2.9) / 2] }), 'pick', 'напарник между нами');
  }
  assert.notEqual(cab(0, -1.8, [-0.9, 2.2, -2.9], { assist: 0.12, axe: 0, asked: 'axe' }), 'pick', 'мимо топора');
});
test('на лестнице тело лицом к перекладинам и на длину рук от них', () => {
  const o = { x: 0, z: 0, yaw: 0 }, face = (f: number, x: number, y: number, z: number) => { const q = ladderAt(f, x, y, z)!; rungs(q, o); assert.ok(Math.hypot(o.x + Math.sin(o.yaw) * ARM - q.x, o.z + Math.cos(o.yaw) * ARM - q.z) < 0.03, `${f} ${q.id}: руки мимо перекладин`); return q.id; };
  assert.equal(face(2, -0.3, 1.05, -3.6), 'hatch'); assert.equal(face(2, -0.6, 1.05, -4.75), 'back', 'с площадки люка не достать'); assert.equal(face(3, 0.3, 1.05, 4.75), 'front'); assert.equal(face(2, -0.4, 3.55, -3.4), 'hatch'); assert.equal(face(2, 0.7, 3.55, -4.4), 'back'); assert.equal(ladderAt(1, 0, 1.05, 0), null);
});
test('рядом лежит напарник: на крышу не зовём, а стоит он или лежит далеко — зовём', async () => {
  const { lying } = await import('./near.ts'), at = (state: number, d: number) => lying({ e: { state }, d2: d * d }); assert.equal(at(2, 1.2), true); assert.equal(at(3, 3.5), true); assert.equal(at(2, 8), false); assert.equal(at(0, 1.2), false); assert.equal(lying(null), false);
  // Сам game.ts без сборки не поднять: смотрим, что метка крыши спрашивает об этом первым делом, а «вниз» с крыши — нет.
  assert.match(readFileSync(new URL('./game.ts', import.meta.url), 'utf8'), /private climb\(\): boolean \{\n\s+if \(!this\.hero\.roof && lying\(this\.beings\.mate\)\) return false;/);
});
