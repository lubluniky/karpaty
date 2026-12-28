/** Край руки: кнопка горит только там, где сервер возьмёт, и с запасом на шаг. Правила сервера повторены здесь: act.go (reach, work, nearWindow, help), loot.go (take), ch3.go (fix). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { BoxGeometry, Mesh, Vector3 } from 'three';
import type { Net } from '../net/types.ts';
import type { Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Want } from './want.ts';

const data = new URL('../../../data/', import.meta.url).href;
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Reach, DEED } = await import('./action.ts'), { SCONCE } = await import('./train.ts'), { OBJECTS } = await import('./data.ts'), { Kind, Phase } = await import('../net/proto.gen.ts');
const { hero, down } = JSON.parse(readFileSync(new URL('balance.json', data), 'utf8')) as { hero: { useReach: number; workReach: number }; down: { reviveReach: number } };
const train = JSON.parse(readFileSync(new URL('train.json', data), 'utf8')) as { frames: { fittings: { id: string; at: [number, number, number] }[]; doors?: { x: number; z: number; w: number }[] }[] };

/** Меньше этого между нашим краем и серверным — уже обещание впустую: за один такт сети шагом проходят 16 см. */
const STEP = 0.16, EYES = 1.6, TURNS = [-0.25, 0, 0.25], poses = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
interface At { x: number; z: number }
interface Case { list?: Seen[]; frame?: number; has?: string[]; asked?: boolean; objects?: { type: string; x: number; z: number; r: number }[]; mate?: Seen; /** где паровоз, по z */ loco?: number }
/** Что горит у того, кто стоит в at и смотрит в точку to. Серая кнопка не обещание: её не считаем. */
function lit(c: Case, at: At, to: Vector3, assist = 0.05): string {
  const list = c.list ?? [], bag = ['wood', 'plank', 'nails', 'crank', 'spare_lamp', 'axe', 'saw'], frame = c.frame ?? 0, wood = list.some((v) => v.name === 'workbench') ? bag.filter((n) => n !== 'plank') : bag;
  const net = { act() { /* сети нет */ }, state: { me: 1, chapter: 1, quests: [], world: { phase: Phase.stop }, entities: new Map([[1, { state: 0, frame }]]), objects: new Map(), items: ['', ...wood], recipes: [], train: { v: 0, fire: 50, pressure: 80, throttle: 0, brake: 0 }, self: { held: 0, slots: wood.map((_, i) => ({ item: i + 1, n: 9 })) } } } as unknown as Net;
  const beings = { list, map: new Map(list.map((v) => [v.id, v])), mate: c.mate ?? null, has: (n: string) => list.some((v) => v.name === n) || !!c.has?.includes(n), paper: true, dawn: -1, body: (v: Seen, _: number, out: Vector3) => out.set(v.x, v.y + 0.18, v.z) } as unknown as Beings;
  const objects = c.objects ?? [], world = { nearestObject: (x: number, z: number, r: number) => { let best = -1, bd = r; objects.forEach((o, i) => { const l = Math.hypot(o.x - x, o.z - z) - o.r; if (l <= bd) { bd = l; best = i; } }); return best; }, objectType: (i: number) => objects[i]!.type, objectPos: (i: number, p: Vector3) => { p.x = objects[i]!.x; p.y = 0; p.z = objects[i]!.z; } } as unknown as World;
  const reach = new Reach(net, {} as Ui, beings, { gather: false, has: () => !!c.asked } as unknown as Want); reach.assist = assist;
  const pos = new Vector3(at.x, EYES, at.z), dir = to.clone().sub(pos).normalize(), h = { frame, x: at.x, y: 0, z: at.z, at: { x: at.x, y: 0, z: at.z }, hop: -1, sit: 0, canLeap: false, leap: {} };
  (reach as unknown as { scan(h: unknown, e: unknown, w: World, p: unknown): void }).scan(h, { pos, dir }, world, c.loco === undefined ? poses : poses.map((q, i) => (i === 1 ? { ...q, z: c.loco! } : q))); return reach.low || reach.far || reach.blunt ? 'none' : reach.deed;
}
const box = new BoxGeometry(0.6, 0.12, 0.12);
function thing(kind: number, name: string, p: { x: number; y: number; z: number }, me: At, r: number, frame = 0, state = 0): Seen {
  const root = new Mesh(box); root.updateMatrixWorld(); return { id: 9, kind, name, ...p, sx: 0, sz: 0, d2: (p.x - me.x) ** 2 + (p.z - me.z) ** 2, anim: 0, root, e: { frame, ...p, yaw: 0, state, hp: 100, value: 0, fx: 0, r } } as unknown as Seen;
}
/** Подходим к вещи шагами по 5 см со всех её высот и чуть мимо середины. takes — расстояние по меркам сервера и его предел. */
function walk(name: string, limit: number, see: (d: number, side: number, low: number, assist: number, asked: boolean) => string, gap = (d: number, _side: number): number => d): void {
  let near = 0, edge = 0; for (const asked of [false, true]) for (const assist of [0.04, 0.12]) for (const low of [0.15, 0.5, 0.9, 1.3]) for (const side of TURNS) for (let d = 0.5; d < 4.2; d += 0.05) {
    if (see(d, side, low, assist, asked) === 'none') continue; const g = gap(d, side); edge = Math.max(edge, g); if (d < 1.6) near++;
    assert.ok(g <= limit - STEP, `${name}: горит в ${d.toFixed(2)} м (по серверу ${g.toFixed(2)}), а он берёт с ${limit}`);
  }
  assert.ok(near > 0, `${name}: вблизи кнопка на месте`); assert.ok(edge > limit - 0.5 + gap(0, 0), `${name}: и не прячется раньше времени, край ${edge.toFixed(2)}`); // крупную вещь раньше сервера отпускает сам взгляд: он меряет до середины
}
/** Чем вещь должна быть, чтобы с ней было дело. */
const STATE: Record<string, number> = { lever: 1, winch: 1, window: 4 }, me = { x: 0, z: 0 };

for (const name of Object.keys(DEED)) if (name !== 'door' && name !== 'lamp') test(`${name}: край руки не дальше серверного`, () => {
  const frame = ['firebox', 'throttle', 'brake', 'whistle', 'radio', 'woodbox', 'coalbox'].includes(name) ? 1 : 0;
  for (const r of [0, 0.35, 0.9]) walk(`${name} r=${r}`, hero.useReach, (d, side, low, assist, asked) => { const list = [thing(Kind.prop, name, { x: 0, y: 0, z: d }, me, r, frame, STATE[name])]; return lit({ list, frame, asked }, me, new Vector3(side, low, d), assist); }, (d) => d - r);
});
test('мелочь на земле: сервер её размера не считает', () => {
  for (const name of ['axe', 'nails', 'ticket_left']) for (const r of [0, 0.35]) { let on = 0; for (const asked of [false, true]) for (const x of [-0.25, 0, 0.25]) for (let d = 0.5; d < 4.2; d += 0.05) { const deed = lit({ list: [thing(Kind.item, name, { x: 0, y: 0, z: d }, me, r)], asked }, me, new Vector3(x, 0.05, d)); if (deed === 'none') continue; assert.equal(deed, 'pick'); on++; assert.ok(d <= hero.useReach - STEP, `${name}: горит в ${d.toFixed(2)} м`); } assert.ok(on > 30, `${name}: ${on}`); }
});
test('лампу меряют и от её места, и от бра', () => {
  let on = 0; for (let x = -1; x <= 1; x += 0.1) for (let z = -4; z <= 4; z += 0.1) { const v = thing(Kind.build, 'lamp', { x: 0, y: 2.4, z: 0 }, { x, z }, 0, 2); if (lit({ list: [v], frame: 2 }, { x, z }, new Vector3(...SCONCE)) === 'none') continue; on++; assert.ok(Math.min(Math.hypot(x, z), Math.hypot(x - SCONCE[0], z - SCONCE[2])) <= hero.useReach - STEP, `${x.toFixed(1)} ${z.toFixed(1)}`); }
  assert.ok(on > 100, `горит с ${on} мест`);
});
test('двери: торцевые и грузовые, закрытые и открытые', () => {
  for (const frame of [2, 3]) for (const q of train.frames[frame - 1]!.doors!) for (const state of [0, 2]) for (const r of [0, 0.35]) { let on = 0;
    for (let x = -3.6; x <= 3.6; x += 0.15) for (let z = q.z - 3.6; z <= q.z + 3.6; z += 0.15) for (const low of [0.6, 1.2]) for (const off of [-0.6, 0, 0.6]) {
      const v = thing(Kind.build, 'door', { x: q.x, y: 0, z: q.z }, { x, z }, r, frame, state); if (lit({ list: [v], frame }, { x, z }, new Vector3(q.x + (q.x ? 0 : off), low, q.z + (q.x ? off : 0))) !== 'door') continue; on++;
      const d = Math.hypot(x - q.x, z - q.z) - r; assert.ok(d <= hero.useReach - STEP, `вагон ${frame}, дверь ${q.x}/${q.z}, state ${state}: горит с ${x.toFixed(2)} ${z.toFixed(2)}, по серверу ${d.toFixed(2)}`); }
    assert.ok(on > 50, `дверь ${q.x}/${q.z}: ${on}`); }
});
test('рычаги кабины, которых сервер ещё не завёл существами', () => {
  const LEVERS = ['firebox', 'throttle', 'brake', 'whistle']; for (const id of LEVERS) { const q = train.frames[0]!.fittings.find((f) => f.id === id)!, [fx, fy, fz] = q.at; let on = 0;
    for (let x = fx - 3.6; x <= fx + 3.6; x += 0.1) for (let z = fz - 3.6; z <= fz + 3.6; z += 0.1) { if (lit({ frame: 1, has: LEVERS.filter((n) => n !== id) }, { x, z }, new Vector3(fx, fy, fz)) === 'none') continue; const d = Math.hypot(x - fx, z - fz); on++; assert.ok(d <= hero.useReach - STEP, `${id}: горит в ${d.toFixed(2)} м`); }
    assert.ok(on > 100, `${id}: ${on}`); }
});
test('лес и двор: каждый предмет, который рубят, вскрывают и подбирают', () => {
  const kinds = Object.keys(OBJECTS).filter((k) => OBJECTS[k]!.act); assert.ok(kinds.length > 8);
  for (const type of kinds) for (const r of [0, 0.16, 0.45, 0.9]) walk(`${type} r=${r}`, hero.workReach, (d, side, low, assist) => lit({ objects: [{ type, x: 0, z: d, r }] }, me, new Vector3(side, low, d), assist), (d) => d - r);
});
test('упавший напарник', () => {
  walk('напарник', down.reviveReach, (d, side, low, assist, asked) => { const v = thing(Kind.player, 'hero', { x: 0, y: 0, z: d }, me, 0.35, 0, 2); return lit({ list: [v], mate: v, asked }, me, new Vector3(side, low, d), assist); });
});
test('свободное место рядом с севшим напарником', () => {
  let on = 0; for (let d = 0.6; d < 4.2; d += 0.05) for (const x of [-0.4, 0, 0.4]) { const v = thing(Kind.prop, 'bench', { x: 0, y: 0, z: d }, me, 0, 0), mate = thing(Kind.player, 'hero', { x: 0.4, y: 0, z: d }, me, 0.35); Object.assign(mate.e, { state: 16, target: 9, frame: 0 }); if (lit({ list: [v], mate }, me, new Vector3(x, 0.5, d)) !== 'sit') continue; on++; assert.ok(d <= hero.useReach - STEP, `горит в ${d.toFixed(2)} м`); }
  assert.ok(on > 20, `${on}`);
});
test('слепой зритель главы 3: дзеркало с 2,63 м и чемодан с 2,7 молчат, с шага ближе горят', () => {
  const see = (name: string, frame: number, p: { x: number; y: number; z: number }, at: At): string => { const v = thing(frame ? Kind.build : Kind.prop, name, p, at, 0, frame); return lit({ list: [v], frame, asked: name === 'mirror' }, at, new Vector3(p.x, p.y, p.z), 0.12); };
  assert.equal(see('mirror', 0, { x: -93.29, y: 1.5, z: 958.49 }, { x: -91.83, z: 960.69 }), 'none', 'ход 30, большой экран'); assert.equal(see('mirror', 0, { x: -93.29, y: 1.5, z: 958.49 }, { x: -92.68, z: 960.54 }), 'use', 'ход 30, малый: у него и открылось');
  assert.equal(see('chest', 2, { x: 0.7, y: 1.35, z: -3.8 }, { x: 0.2, z: -1.15 }), 'none', 'ход 21'); assert.equal(see('chest', 2, { x: 0.7, y: 1.35, z: -3.8 }, { x: 0.2, z: -1.75 }), 'open');
});
test('колонка: без паровоза рядом не зовёт', () => {
  const see = (loco: number): string => lit({ list: [thing(Kind.prop, 'watertower', { x: 0, y: 0, z: 1.6 }, me, 0.35)], loco }, me, new Vector3(0, 1.2, 1.6)); assert.equal(see(1.6 + 14 - STEP), 'none'); assert.equal(see(1.6 - 20), 'none'); assert.equal(see(1.6 + 13), 'use'); assert.equal(see(-6), 'use');
});
/** Стена или закрытая дверь между двумя в одном вагоне: act.go, parts. */
const turnOf = (px: number, pz: number, qx: number, qz: number, x: number, z: number): boolean => (qx - px) * (z - pz) > (qz - pz) * (x - px);
const cross = (a: At, b: At, c: At, d: At): boolean => turnOf(a.x, a.z, b.x, b.z, c.x, c.z) !== turnOf(a.x, a.z, b.x, b.z, d.x, d.z) && turnOf(c.x, c.z, d.x, d.z, a.x, a.z) !== turnOf(c.x, c.z, d.x, d.z, b.x, b.z);
test('настоящие вагоны: ни одна вещь не зовёт сквозь стену и закрытую дверь, и дальше руки тоже', () => {
  const cars = (JSON.parse(readFileSync(new URL('train.json', data), 'utf8')) as { frames: { walls: [number, number, number, number][] }[] }).frames, seen = new Set<string>(); let walled = 0;
  for (const frame of [1, 2, 3]) { const f = train.frames[frame - 1]!, doors = f.doors ?? [], shut = Math.max(0, ...doors.filter((q) => !q.x).map((q) => Math.abs(q.z)));
    for (const closed of [true, false]) for (const q of f.fittings) { if (!DEED[q.id] || q.id === 'door' || q.id === 'lamp') continue; const [x, y, z] = q.at;
      for (let ax = -1.8; ax <= 1.8; ax += 0.3) for (let az = Math.max(-5.1, z - 3); az <= Math.min(5.1, z + 3); az += 0.15) { const at = { x: ax, z: az }, v = thing(Kind.build, q.id, { x, y, z }, at, 0, frame, STATE[q.id]);
        const list = [v, ...doors.map((d, i) => { const e = thing(Kind.build, 'door', { x: d.x, y: 0, z: d.z }, at, 0, frame, closed ? 0 : 2); e.id = 20 + i; return e; })], deed = lit({ list, frame, has: f.fittings.map((o) => o.id) }, at, new Vector3(x, y, z)); if (deed === 'none' || deed === 'door' && q.id !== 'door') continue;
        seen.add(`${frame} ${q.id}`); assert.ok(Math.hypot(ax - x, az - z) <= hero.useReach - STEP, `${frame} ${q.id}: с ${ax.toFixed(1)} ${az.toFixed(2)} далеко`);
        const wall = shut > 0 && cars[frame - 1]!.walls.some((w) => Math.max(Math.abs(w[1]), Math.abs(w[3])) <= shut && cross(at, { x, z }, { x: w[0], z: w[1] }, { x: w[2], z: w[3] })), leaf = closed && doors.some((d) => { const w = d.x ? 0 : d.w / 2, l = d.x ? d.w / 2 : 0; return cross(at, { x, z }, { x: d.x - w, z: d.z - l }, { x: d.x + w, z: d.z + l }); });
        if (wall || leaf) walled++; assert.ok(!wall && !leaf, `${frame} ${q.id}: ${deed} с ${ax.toFixed(1)} ${az.toFixed(2)} сквозь ${wall ? 'стену' : 'дверь'}`); } } }
  assert.equal(walled, 0); assert.ok(seen.size >= 12, [...seen].join());
});
