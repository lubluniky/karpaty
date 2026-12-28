/** Кнопка не обещает того, чего не выйдет: нет нужной вещи — серая и говорит, чего не хватает, с любого расстояния, где вообще видна. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Vector3 } from 'three';
import type { Intents } from '../input/types.ts';
import type { Net } from '../net/types.ts';
import type { ActionHint, Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { FakeNet } from './fakeNet.ts';
import type { Hero } from './hero.ts';
import type { Want } from './want.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Reach } = await import('./action.ts'), { createFake } = await import('./abilityFake.ts'), { OBJECTS } = await import('./data.ts'), { Anim, Do, Kind, Phase } = await import('../net/proto.gen.ts');

type Say = { key: string; off: boolean } | null;
/** Герой в начале координат смотрит на вещь в d метрах. bag — что в сумке, step — рядом ступени вагона. */
function look(what: { object?: string; prop?: string }, d: number, bag: string[], o: { frame?: number; step?: boolean; want?: string; refused?: string; state?: number; phase?: number; fx?: number } = {}): Say {
  const frame = o.frame ?? 0, items = ['', ...bag], low = what.prop ? 0.45 : 0.9, me = { state: 0, frame };
  const net = { act() { /* сети нет */ }, state: { me: 1, world: { phase: o.phase ?? Phase.stop }, entities: new Map([[1, me]]), objects: new Map(), items, recipes: [], train: { throttle: 0, brake: 0 }, self: { held: 0, slots: bag.map((_, i) => ({ item: i + 1, n: 5 })) } } } as unknown as Net;
  const thing = what.prop ? { id: 9, kind: Kind.prop, name: what.prop, x: 0, y: 0, z: d, d2: d * d, anim: 0, e: { frame, state: o.state ?? 0, hp: 100, value: 0, fx: o.fx ?? 0 } } as unknown as Seen : null, list = thing ? [thing] : [];
  const beings = { list, map: new Map(list.map((v) => [v.id, v])), mate: null, has: (n: string) => n === 'saw' && !bag.includes('saw') } as unknown as Beings; // пилы в сумке нет — значит, лежит в вагоне
  const want = { gather: !what.prop, has: (n: string) => n === o.want } as unknown as Want;
  const world = { nearestObject: (x: number, z: number, r: number) => what.object && Math.hypot(x, z - d) < r ? 0 : -1, objectType: () => what.object, objectPos: (_: number, p: { x: number; y: number; z: number }) => { p.x = 0; p.y = 0; p.z = d; } } as unknown as World;
  const h = { frame, x: 0, z: 0, at: { x: 0, z: 0 }, hop: -1, still: false, canLeap: !!o.step, leap: { kind: frame ? 'alight' : 'board' }, play() { /* рук нет */ }, keep() { /* рук нет */ } } as unknown as Hero;
  let said: Say = null; const ui = { action: (a: ActionHint | null) => { said = a && { key: a.key, off: !!a.off }; } } as unknown as Ui, pos = new Vector3(0, 1.6, 0);
  const it = { moveX: 0, moveY: 0, use: false, attack: false } as unknown as Intents, poses = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
  const reach = new Reach(net, ui, beings, want), eyes = { pos, dir: new Vector3(0, low - 1.6, d).normalize() } as unknown as Eyes; reach.update(0.016, it, h, eyes, world, poses);
  if (o.refused) { reach.refused(o.refused); reach.update(0.016, it, h, eyes, world, poses); }
  return said;
}
const way = Array.from({ length: 60 }, (_, i) => 0.6 + i * 0.1), key = (s: Say) => s?.key ?? '';

test('без топора «підійди ближче» не появляется ни у одного дерева, которому он нужен', () => {
  const need = Object.keys(OBJECTS).filter((k) => OBJECTS[k]!.tool); assert.ok(need.includes('spruce'));
  for (const object of need) for (const bag of [[], ['ticket_left'], ['wood']]) {
    const said = way.map((d) => look({ object }, d, bag)), seen = said.filter((s) => s !== null); assert.ok(seen.length > 20, `${object}: подсказка видна`);
    assert.ok(way.some((d, i) => d > 3 && said[i]), `${object}: видна и издалека`); for (const s of seen) assert.deepEqual(s, { key: 'act.chop.axe', off: true }, object);
  }
});
test('с топором: издалека серая «ближче», вплотную золотая «рубати»', () => {
  const near = look({ object: 'spruce' }, 1.2, ['axe']), far = look({ object: 'spruce' }, 4, ['axe']);
  assert.deepEqual(near, { key: 'act.chop.hold', off: false }); assert.deepEqual(far, { key: 'act.chop.far', off: true });
});
test('сухостою топор не нужен: голыми руками ломают, с топором рубят', () => {
  assert.deepEqual(look({ object: 'deadwood' }, 1.2, []), { key: 'act.break.hold', off: false }); assert.equal(key(look({ object: 'deadwood' }, 4, [])), 'act.break.far');
  assert.deepEqual(look({ object: 'deadwood' }, 1.2, ['axe']), { key: 'act.chop.hold', off: false }); assert.equal(key(look({ object: 'deadwood' }, 4, ['axe'])), 'act.chop.far');
});
test('без пилы ствол на путях серый с любого места, с пилой золотой', () => {
  const none = way.map((d) => look({ prop: 'fallen_tree' }, d, ['axe'])).filter((s) => s !== null), has = way.map((d) => look({ prop: 'fallen_tree' }, d, ['saw'])).filter((s) => s !== null);
  assert.ok(none.length > 10 && has.length === none.length); for (const s of none) assert.equal(s!.off, true); for (const s of has) assert.equal(s!.off, false);
});
test('сервер сказал, где пила, — причина остаётся на серой кнопке, а с пилой её нет', () => {
  const refused = 'fail.saw_mate'; assert.deepEqual(look({ prop: 'fallen_tree' }, 1.4, ['axe'], { refused }), { key: refused, off: true }); assert.deepEqual(look({ prop: 'fallen_tree' }, 1.4, ['saw'], { refused }), { key: 'act.saw', off: false });
});
test('схема: обмен назван, когда луч удержан и уголь свой, иначе прежнее слово', () => {
  const at = (fx: number, bag: string[]): Say => look({ prop: 'look' }, 1.2, bag, { fx }); // имя lift_scheme знает только сервер, сюда она приходит как look
  assert.deepEqual(at(78, ['wood', 'coal']), { key: 'act.trade', off: false }); assert.deepEqual(at(78, ['wood']), { key: 'act.use', off: false }, 'угля нет'); assert.deepEqual(at(78, []), { key: 'act.use', off: false });
  for (const fx of [0, 32, 51]) assert.deepEqual(at(fx, ['coal']), { key: 'act.use', off: false }, `${fx}: обмена ещё нет`);
  for (const [lang, word] of [['uk', 'Обміняти вугілля'], ['ru', 'Обменять уголь']] as const) assert.equal((JSON.parse(readFileSync(new URL(`../../../data/i18n/${lang}/act.json`, import.meta.url), 'utf8')) as Record<string, string>)['act.trade'], word);
});
test('в песочнице 78 ложится на схему, а не на сундук', () => {
  const prop = (id: number, typeName: string) => ({ id, kind: Kind.prop, typeName, wx: id, wz: 0, fx: 0 }), chest = prop(2, 'chest'), scheme = prop(3, 'scheme'), all = new Map([[1, { id: 1, kind: Kind.player, typeName: 'hero', wx: 0, wz: 0, fx: 0 }], [2, chest], [3, scheme]].map((q) => q as [number, unknown]));
  const fake = createFake([1, 2]); fake.join({ state: { me: 1, mates: [], self: {}, entities: all }, fire() { /* сети нет */ } } as unknown as FakeNet); fake.night(78); assert.deepEqual([scheme.fx, chest.fx], [78, 0]);
});
test('топка без дров серая и просит дрова', () => { for (const d of [1, 1.8, 2.4]) assert.deepEqual(look({ prop: 'firebox' }, d, [], { frame: 1 }), { key: 'msg.need_wood', off: true }); });
test('приехали: пустая топка про дрова не говорит, а с дровами топится', () => { for (const refused of [undefined, 'fail.fuel_out']) assert.equal(look({ prop: 'firebox' }, 1, [], { frame: 1, phase: Phase.arrive, refused }), null); assert.equal(key(look({ prop: 'firebox' }, 1, ['wood'], { frame: 1, phase: Phase.arrive })), 'act.stoke'); });
test('ступени рядом важнее ели за ними', () => { assert.deepEqual(look({ object: 'spruce' }, 4, [], { step: true }), { key: 'act.board', off: false }); });
test('рация: пока просит задание — «натиснути», потом «спитати Віру»', () => { const at = { frame: 1 }; assert.equal(key(look({ prop: 'radio' }, 1, [], { ...at, want: 'radio' })), 'act.radio'); assert.equal(key(look({ prop: 'radio' }, 1, [], at)), 'act.radio.ask'); });

/** Дверь или ступени прямо по курсу и чужой рядом: что скажет кнопка и что уйдёт на сервер, если её нажать. foe — где стоит чужой относительно героя. */
function fight(foe: { x: number; y: number; z: number; name?: string; anim?: number; frame?: number; state?: number } | null, o: { door?: boolean; step?: boolean; sit?: number; frame?: number; pitch?: number; chapter?: number; held?: string; dawn?: number; table?: boolean; /** упавший напарник, м перед героем */ fallen?: number; /** он в стороне: x, z от героя и на сколько ниже ног */ low?: { x: number; z: number; drop: number }; /** рычаг в полутора метрах */ prop?: string; /** окна вагона: место и State */ windows?: { x: number; z: number; state: number }[] } = {}) {
  const acts: number[] = [], aimed: number[] = [], hops: number[] = [], aims: number[] = [], frame = o.frame ?? (o.door ? 2 : 1), me = { state: 0, frame }, says: Say[] = [];
  const mk = (id: number, kind: number, name: string, p: { x: number; y: number; z: number }, anim = 0) => ({ id, kind, name, ...p, sx: 0, sz: 0, d2: p.x * p.x + p.z * p.z, anim, e: { frame, x: 0, y: 0, z: -4.3, state: 0, hp: 100, value: 0 } }) as unknown as Seen;
  const list: Seen[] = []; if (o.door) list.push(mk(5, Kind.prop, 'door', { x: 0, y: 0, z: 1.8 })); if (o.table) list.push(mk(6, Kind.prop, 'table5', { x: 0, y: 1.2, z: 1.2 })); const him = foe && mk(7, Kind.monster, foe.name ?? 'passenger', foe, foe.anim ?? 0); if (him) { list.push(him); Object.assign(him.e, { frame: foe!.frame ?? frame, state: foe!.state ?? 0 }); }
  if (o.prop) { const m = mk(8, Kind.prop, o.prop, { x: 0, y: 0, z: 1.5 }); m.e.state = 1; list.push(m); }
  if (o.low) { const m = mk(8, Kind.player, 'hero', { x: o.low.x, y: -o.low.drop, z: o.low.z }); m.e.state = 2; list.push(m); }
  if (o.fallen) { const m = mk(8, Kind.player, 'hero', { x: 0, y: 0, z: o.fallen }); m.e.state = 2; list.push(m); }
  for (const w of o.windows ?? []) { const q = mk(20 + list.length, Kind.build, 'window', { x: 9, y: 0, z: 9 }); Object.assign(q.e, { frame, ...w }); list.push(q); } if (him && o.windows) Object.assign(him.e, { x: 1.55, z: 0.7 });
  const quests = [{ id: 'x', done: false }];
  const net = { act: (a: { do: number; id?: number }) => { acts.push(a.do); if (a.do === Do.attack && a.id) aimed.push(a.id); }, state: { chapter: o.chapter ?? 1, quests, world: { phase: Phase.stop }, me: 1, entities: new Map([[1, me]]), objects: new Map(), items: [o.held ?? ''], recipes: [], train: { throttle: 0, brake: 0 }, self: { held: 0, slots: [] } } } as unknown as Net;
  const beings = { list, map: new Map(list.map((v) => [v.id, v])), mate: null, has: () => false, body: (v: Seen, _: number, out: Vector3) => out.set(v.x, v.y + 0.18, v.z), dawn: o.dawn ?? -1, paper: (o.dawn ?? -1) > 0 && !(o.held ?? '').startsWith('ticket') } as unknown as Beings, want = { gather: false, has: () => false } as unknown as Want;
  const h = { frame, x: 0, y: 0, z: o.door ? -6.1 : 0, at: { x: 0, y: 0, z: 0 }, hop: -1, still: false, canLeap: !!o.step, leap: { kind: 'alight' }, play() { /* рук нет */ }, keep() { /* рук нет */ }, jump: () => { hops.push(1); }, yaw: 0, wyaw: 0, sit: o.sit ?? 0, aim: (y: number) => { aims.push(y); } } as unknown as Hero;
  const ui = { action: (a: ActionHint | null) => { says.push(a && { key: a.key, off: !!a.off }); } } as unknown as Ui, reach = new Reach(net, ui, beings, want), it = { moveX: 0, moveY: 0, use: false, attack: false } as unknown as Intents, /* торцевая дверь вагона в 1,8 м */ poses = Array.from({ length: 4 }, () => ({ x: 0, y: o.frame ? -1.05 : 0, z: 6.1, yaw: 0, pitch: 0 }));
  const eyes = { pos: new Vector3(0, 1.6, 0), dir: new Vector3(0, o.pitch ?? -0.3, 1).normalize() } as unknown as Eyes, world = { nearestObject: () => -1 } as unknown as World;
  const run = (sec: number, use = false): Say => { (it as { use: boolean }).use = use; for (let i = 0; i < sec * 60; i++) reach.update(1 / 60, it, h, eyes, world, poses); return says.at(-1)!; };
  /** Нажали «Відбитись». */ const hit = (sec: number): void => { (it as { attack: boolean }).attack = true; run(sec); (it as { attack: boolean }).attack = false; };
  const beat = () => { reach.touchy = true; (it as { attack: boolean }).attack = true; run(0.2); return aims.length > 0; };
  /** Палец на кнопке: сколько держит и на сколько за кадр уводит взгляд. */
  const thumb = (sec: number, turn: number, v: number, touchy = true): number => { reach.touchy = touchy; Object.assign(net.state.train, { v, throttle: v ? 100 : 0 }); const n = hops.length; Object.assign(it, { lookX: turn, lookY: 0 }); run(sec, true); Object.assign(it, { lookX: 0 }); run(0.2); return hops.length - n; };
  const ride = (v: number) => { Object.assign(net.state.train, { v }); };
  return { run, hit, ride, acts, aimed, hops, him, list, beat, thumb, quests, eyes, reach, net, beings, h: h as unknown as { z: number } };
}
test('держат «підняти», а сервер отказал: через три секунды просим снова, а не держим впустую', () => {
  const f = fight(null, { frame: 2, fallen: 1.4 }), asked = () => f.acts.filter((d) => d === Do.revive).length; assert.equal(key(f.run(0.1)), 'act.revive'); f.run(2.5, true); assert.equal(asked(), 1); f.run(1.5, true); assert.equal(asked(), 2); f.run(4); assert.equal(asked(), 2);
});
/** Все склоны, повороты и наклоны взгляда, что бывают на насыпи: 0,46 м — высота из записи слепой пары. */
const SLOPES = [-0.5, 0, 0.46, 0.8, 1.6], FOES = [null, { x: 0, y: 0, z: 1.2 }, { x: 0.3, y: -0.4, z: 1.9 }], around = (d: number, a: number, drop: number) => ({ x: Math.sin(a) * d, z: Math.cos(a) * d, drop });
test('друг лежит рядом и не за спиной: главная кнопка поднимает на любом склоне, и чужой её не отбирает', () => {
  const bad: string[] = []; for (const foe of FOES) for (const drop of SLOPES) for (const pitch of [-0.9, -0.3, 0, 0.3]) for (const d of [0.3, 0.78, 1, 1.45, 1.8]) for (const deg of [0, 45, 85, 120, 180]) {
    if (deg > 90 && d > 1.5) continue; const f = fight(foe, { frame: 0, pitch, low: around(d, deg * Math.PI / 180, drop) }), said = f.run(0.1); if (said?.key !== 'act.revive' || said.off) { bad.push(`${d} м, ниже на ${drop}, поворот ${deg}°, взгляд ${pitch}, ${foe ? 'чужой' : 'никого'}: ${said?.key ?? 'пусто'}`); continue; }
    f.run(0.1, true); assert.deepEqual(f.acts, [Do.revive]);
  }
  assert.equal(bad.length, 0, `${bad.length} мест без кнопки, например ${bad.slice(0, 3).join('; ')}`);
});
test('дальше, чем поднимет сервер, и под крышей, на которой стоишь, кнопки нет', () => {
  const reviveReach = (JSON.parse(readFileSync(new URL('balance.json', data), 'utf8')) as { down: { reviveReach: number } }).down.reviveReach;
  for (let d = 0.3; d < 4; d += 0.05) for (const drop of SLOPES) for (const pitch of [-0.9, -0.3, 0]) if (key(fight(null, { frame: 0, pitch, low: around(d, 0, drop) }).run(0.05)) === 'act.revive') assert.ok(d < reviveReach - 0.3, `${d.toFixed(2)} м`);
  assert.equal(fight(null, { frame: 0, pitch: 0, low: around(1, 0, 2.7) }).run(0.1), null);
});
test('друг у ног и чужой перед лицом: «Відбитись» бьёт чужого, большая кнопка поднимает', () => {
  for (const pitch of [-0.9, -0.3, 0]) { const f = fight({ x: 0, y: 0, z: 1.3 }, { frame: 0, pitch, low: around(0.78, 1, 0.46) }); assert.equal(key(f.run(0.1)), 'act.revive'); f.hit(0.1); assert.deepEqual([f.acts.at(-1), f.aimed], [Do.attack, [7]], `взгляд ${pitch}`); f.run(1); f.run(0.1, true); assert.equal(f.acts.at(-1), Do.revive); }
});
test('подъём идёт: куда ни поверни голову, кнопка та же, просьба одна и рука не бьёт', () => {
  for (const foe of FOES) { const f = fight(foe, { frame: 0, low: around(1.7, 0, 0.46) }); f.run(0.2, true); for (let k = 0; k < 20; k++) { f.eyes.dir.set(Math.sin(k * 0.8), -0.2, Math.cos(k * 0.8)).normalize(); assert.deepEqual(f.run(0.1, true), { key: 'act.revive', off: false }, `кадр ${k}`); } assert.deepEqual(f.acts, [Do.revive]); }
});
test('чужой перед глазами: кнопка одна, «Удар», и бьёт, а не открывает дверь и не сводит со ступеней', () => {
  for (const o of [{ door: true }, { step: true }]) for (const at of [{ x: 0, y: 0, z: 1.2 }, { x: 0.3, y: 0, z: 2.3 }, { x: 0, y: -1.05, z: 1.5 }]) {
    if ('door' in o && at.z > 1.8) { assert.equal(key(fight(at, o).run(0.1)), 'act.door.open', 'он за закрытой дверью: сначала дверь'); continue; }
    const f = fight(at, o); assert.deepEqual(f.run(0.1), { key: 'act.attack', off: false }, JSON.stringify([o, at])); f.run(0.1, true); assert.ok(f.acts.includes(Do.attack) && !f.acts.includes(Do.door)); assert.equal(f.hops.length, 0);
  }
});
test('чужой сбоку, за спиной или далеко: дверь и ступени на месте, бежать можно', () => {
  for (const at of [{ x: 1.4, y: 0, z: 0.6 }, { x: 0, y: 0, z: -0.8 }, { x: 0, y: 0, z: 3 }]) { assert.equal(key(fight(at, { door: true }).run(0.1)), 'act.door.open', JSON.stringify(at)); assert.equal(key(fight(at, { step: true }).run(0.1)), 'act.alight', JSON.stringify(at)); }
});
test('упал: полсекунды тихо, чтобы нажатие вдогонку не вывело наружу, потом снова дверь', () => {
  const f = fight({ x: 0, y: 0, z: 1.2 }, { step: true }); f.run(0.1); (f.him as { anim: number }).anim = Anim.die; f.run(0.1, true); assert.equal(f.hops.length, 0); f.run(0.1); assert.equal(key(f.run(0.6)), 'act.alight'); f.run(0.1, true); assert.equal(f.hops.length, 1);
});
test('с идущего поезда палец сводит касанием, а взмах, начатый на кнопке, только поворачивает', () => {
  const f = fight(null, { step: true }); f.run(0.1);
  assert.equal(f.thumb(0.02, 0, 3), 1, 'короткое касание'); f.run(0.5); assert.equal(f.thumb(0.15, 0.003, 3), 1, 'палец дрогнул'); f.run(0.5); assert.equal(f.thumb(1, 0, 3), 1, 'подержал и отпустил'); f.run(0.5);
  assert.equal(f.thumb(0.15, 0.14, 3), 0, 'взмах'); f.run(0.5); assert.equal(f.thumb(0.7, 0.02, 0.1), 0, 'медленный взмах, поезд только тронулся'); f.run(0.5);
  assert.equal(f.thumb(0.15, 0.14, 0), 1, 'на стоянке как раньше'); f.run(0.5); assert.equal(f.thumb(0.15, 0.14, 3, false), 1, 'клавиша взгляда не ждёт');
});
test('кого не убить, того бить не зовём', () => { assert.equal(key(fight({ x: 0, y: 0, z: 1.5, name: 'controller' }, { door: true }).run(0.1)), 'act.door.open'); });
test('в проёме рубки сход важнее плаката на дальней стене, а вплотную плакат читают', () => { const at = { frame: 1, step: true }; assert.equal(key(look({ prop: 'note' }, 2, [], at)), 'act.alight'); assert.equal(key(look({ prop: 'note' }, 1, [], at)), 'act.use'); });
test('палец: взгляд тянется к безбилетнику, но не к Контролеру, а у сидящего не доворачивается вообще', () => {
  const at = { x: 0.4, y: 0, z: 2 }; assert.equal(fight(at).beat(), true); assert.equal(fight({ ...at, name: 'controller' }).beat(), false); assert.equal(fight(at, { sit: 1 }).beat(), false);
});
test('последняя глава мирная: рядом с очередью удара нет ни на кнопке, ни в руке', () => {
  const f = fight({ x: 0, y: 0, z: 1.2 }, { door: true, chapter: 5 }); assert.notEqual(key(f.run(0.1)), 'act.attack'); assert.equal(f.beat(), false); assert.ok(!f.acts.includes(Do.attack));
});
test('оборот билета: зовём на рассвете, пока не прочли; потом только тому, кто опустил глаза', () => {
  const at = { chapter: 5, held: 'ticket_left' }; assert.equal(f0(10), ''); assert.equal(f0(60), 'act.turn'); function f0(dawn: number) { return key(fight(null, { ...at, dawn }).run(0.1)); }
  const f = fight(null, { ...at, dawn: 60 }); f.run(0.1); f.run(0.1, true); assert.ok(f.acts.includes(Do.use)); f.run(0.1); assert.equal(key(f.run(1)), ''); f.eyes.dir.set(0, -0.6, 1).normalize(); assert.equal(key(f.run(0.1)), 'act.turn');
  const last = fight(null, { ...at, dawn: 100 }); last.quests[0]!.done = true; assert.equal(key(last.run(0.1)), '');
});
test('из тамбура сундук за стеной вагона дверь не перебивает, а в самом вагоне открывается', () => {
  const at = (z: number, thing: number, door = 0) => { const f = fight(null, { frame: 3, pitch: -0.6 }); f.list.push({ id: 5, kind: Kind.prop, name: 'door', x: 0, y: 0, z: -9, sx: 0, sz: 0, d2: 81, anim: 0, e: { frame: 3, x: 0, y: 0, z: -4.3, state: door, hp: 100, value: 0 } } as unknown as Seen); f.list.push({ id: 6, kind: Kind.prop, name: 'chest', x: 0, y: 0.3, z: 1.4, sx: 0, sz: 0, d2: 2, anim: 0, e: { frame: 3, x: 0, y: 0, z: thing, state: 0, hp: 100, value: 0 } } as unknown as Seen); f.h.z = z; return key(f.run(0.1)); };
  assert.equal(at(-2.5, -3.8), 'act.open'); assert.equal(at(-4.9, -3.8), ''); assert.equal(at(-4.9, -3.8, 2), 'act.open', 'дверь открыта');
});
test('столик: билет в руке — на столике пусто, убрали — лежит там и переворачивается', () => {
  const at = { chapter: 5, dawn: 60, table: true, frame: 2 }, out = fight(null, { ...at, held: 'flashlight' }); assert.equal(key(out.run(0.1)), 'act.turn'); out.run(0.1, true); assert.ok(out.acts.includes(Do.use));
  assert.equal(key(fight(null, { ...at, dawn: 0, held: 'flashlight' }).run(0.1)), ''); const own = fight(null, { ...at, held: 'ticket_left' }); own.run(0.1); assert.equal(own.reach.seen, null);
});
test('удар только по тому, до кого достать: не сквозь потолок, не с крыши, не сквозь стену вагона', () => {
  // С o.frame вагон опущен так, что пол под ногами: глаза в 1,6 м над ним, крыша в 2,5.
  const hit = (at: Parameters<typeof fight>[0], o: Parameters<typeof fight>[1]): boolean => key(fight(at, o).run(0.1)) === 'act.attack', hang = { x: 0, z: 2, state: 8 };
  assert.equal(hit({ ...hang, y: 1.6 }, { frame: 2, pitch: 0.7 }), false, 'лезет на крышу за потолком'); assert.equal(hit({ ...hang, y: 0.2 }, { frame: 2, pitch: 0 }), true, 'висит за окном');
  assert.equal(hit({ x: 0, y: 2.5, z: 2, state: 16 }, { frame: 2, pitch: 0.7 }), false, 'на крыше'); assert.equal(hit({ x: 0, y: 0, z: 2, state: 32 }, { frame: 2 }), true, 'в вагоне');
  assert.equal(hit({ x: 0, y: 1, z: 2, frame: 2, state: 32 }, { frame: 0, pitch: 0.2 }), false, 'он в вагоне, мы на земле'); assert.equal(hit({ x: 0, y: 1, z: 2, frame: 2, state: 8 }, { frame: 0, pitch: 0.2 }), true, 'висит, мы на земле');
  assert.equal(hit({ x: 0, y: -1, z: 2, frame: 0 }, { frame: 2 }), false, 'он на земле за стеной'); assert.equal(hit({ x: 0, y: 0, z: 2, frame: 0 }, { frame: 0 }), true, 'оба на земле');
});
/** Вагоны как в игре: вещи и двери из train.json и первой главы на своих местах. Глаза в 1,6 м над полом, смотрят прямо в точку. */
interface Fit { id: string; at: [number, number, number]; yaw?: number }
const cars = (JSON.parse(readFileSync(new URL('train.json', data), 'utf8')) as { frames: { floor: number; fittings: Fit[]; doors?: { id: string; x: number; z: number }[] }[] }).frames, props1 = (JSON.parse(readFileSync(new URL('chapters/ch1.json', data), 'utf8')) as { props: (Fit & { type: string; frame?: number })[] }).props;
function cabin(frame: number, open = 0) {
  const c = cars[frame - 1]!, f = fight(null, { frame }); let id = 20; f.list.length = 0;
  const put = (name: string, x: number, y: number, z: number, yaw = 0, state = 0): Seen => { const v = { id: ++id, kind: Kind.prop, name, x, y, z, sx: 0, sz: 0, d2: 0, anim: 0, e: { frame, x, y, z, yaw, state, hp: 100, value: 0 } } as unknown as Seen; f.list.push(v); return v; };
  for (const q of c.fittings) put(q.id, ...q.at, q.yaw); for (const q of props1) if (q.frame === frame) put(q.type, ...q.at, q.yaw); const doors = (c.doors ?? []).filter((q) => Math.abs(q.z) > 4).map((q) => put('door', q.x, c.floor, q.z, 0, open));
  const poses = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 })), eye = c.floor + 1.6, world = { nearestObject: () => -1 } as unknown as World, scan = f.reach as unknown as { scan(h: unknown, e: unknown, w: World, p: unknown): void };
  const see = (x: number, z: number, X: number, Y: number, Z: number): Seen | null => { for (const v of f.list) v.d2 = (v.x - x) ** 2 + (v.z - z) ** 2; scan.scan({ frame, x, z, at: { x, y: c.floor, z }, canLeap: false, leap: {} }, { pos: new Vector3(x, eye, z), dir: new Vector3(X - x, Y - eye, Z - z).normalize() }, world, poses); return f.reach.seen; };
  const apart = (x: number, z: number, v: Seen): boolean => { const r = f.reach as unknown as { poses: typeof poses; apart(h: unknown, v: Seen): boolean }; r.poses = poses; return r.apart({ frame, x, z }, v); };
  return { list: f.list, doors, see, apart };
}
/** Смотрят в середину вещи или на ладонь в сторону: рядом со стоп-краном висит схема, и в середине побеждает она. */
const AIMS = [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]] as const;
test('оба вагона: всё, что лежит внутри, достаётся изнутри, а из тамбура — ничего', (t) => {
  for (const frame of [2, 3]) {
    const c = cabin(frame), inner = c.list.filter((v) => Math.abs(v.z) < 4.32 && /^(chest|scheme|note|look|bench)$/.test(v.name)); assert.ok(inner.length >= 1);
    for (const v of inner) {
      let spots = 0, stolen = 0; const h = v.name === 'chest' ? 0.1 : 0; for (const x of [-0.3, 0, 0.3]) for (let z = -4; z <= 4; z += 0.25) if (AIMS.some(([dx, dy]) => c.see(x, z, v.x + dx, v.y + h + dy, v.z) === v)) spots++;
      for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) for (const z of [-5, -4.8, -4.6, 4.6, 4.8, 5]) if (AIMS.some(([dx, dy]) => c.see(x, z, v.x + dx, v.y + h + dy, v.z) === v)) stolen++;
      t.diagnostic(`вагон ${frame}: ${v.name} ${v.x}/${v.z}: изнутри с ${spots} мест`); assert.ok(spots >= 3, `вагон ${frame}: ${v.name} у z ${v.z} изнутри берётся только с ${spots} мест`); assert.equal(stolen, 0, `вагон ${frame}: ${v.name} берётся сквозь стену`);
    }
  }
});
test('оба вагона: торцевая дверь берётся с обеих сторон, закрытая и открытая', () => {
  for (const frame of [2, 3]) for (const open of [0, 2]) {
    const c = cabin(frame, open); assert.equal(c.doors.length, 2); for (const d of c.doors) for (const side of [-1, 1]) for (const far of [0.4, 0.6]) {
      const s = Math.sign(d.z), z = d.z + s * side * far, leaf = open ? [-s * 0.31, d.z + s * 0.35] as const : [0, d.z] as const; // открытая створка стоит на площадке, вдоль вагона
      for (const y of [1.0, 1.4]) assert.equal(c.see(0, z, leaf[0], 1.05 + y, leaf[1]), d, `вагон ${frame}, дверь z ${d.z}, ${side > 0 ? 'из тамбура' : 'изнутри'} с ${far} м, высота ${y}, открыта ${open}`);
    }
  }
});
test('рычаг и колонка: золотая кнопка только там, где сервер возьмёт, дальше серая «підійди ближче»', () => {
  for (const [prop, state] of [['lever', 1], ['watertower', 0]] as const) for (const d of [1.2, 1.8, 2.4]) assert.deepEqual(look({ prop }, d, [], { state }), { key: `act.use.${prop}`, off: false }, `${prop} ${d}`);
  for (const [prop, state] of [['lever', 1], ['watertower', 0]] as const) for (const d of [2.6, 3, 3.8]) assert.deepEqual(look({ prop }, d, [], { state }), { key: `act.use.${prop}.far`, off: true }, `${prop} ${d}`);
  assert.equal(look({ prop: 'lever' }, 3, [], { state: 2 }), null, 'защёлка упала');
});
test('рычаг не дался: руки свободны, второе нажатие просит снова', () => {
  const f = fight(null, { frame: 0, prop: 'lever' }), asked = () => f.acts.filter((d) => d === Do.use).length; f.run(0.1); f.run(0.1, true); assert.equal(asked(), 1); f.run(0.2); f.reach.refused('fail.far'); f.run(0.2); f.run(0.1, true); assert.equal(asked(), 2);
});
test('разбитое окно без досок: серая кнопка говорит, где их взять, целое молчит', () => {
  assert.deepEqual(look({ prop: 'window' }, 1.2, [], { frame: 2, state: 4 }), { key: 'fail.needs_plank', off: true }); assert.deepEqual(look({ prop: 'window' }, 1.2, ['plank'], { frame: 2, state: 4 }), { key: 'fail.needs_nails', off: true });
  assert.deepEqual(look({ prop: 'window' }, 1.2, ['plank', 'nails'], { frame: 2, state: 4 }), { key: 'act.build', off: false }); assert.equal(look({ prop: 'window' }, 1.2, [], { frame: 2 }), null);
});
test('бьют со спины: палец жмёт «Удар» — удар уходит в того, кто сзади, и взгляд к нему разворачивается; Контролера это не касается', () => {
  for (const at of [{ x: 0, y: 0, z: -1.2 }, { x: 1.2, y: 0, z: 0.2 }]) { const f = fight(at); assert.equal(f.beat(), true, JSON.stringify(at)); assert.ok(f.aimed.includes(7)); }
  assert.equal(fight({ x: 0, y: 0, z: -1.2, name: 'controller' }).beat(), false); assert.equal(fight({ x: 0, y: 0, z: -3.5 }).beat(), false, 'далеко'); assert.equal(fight({ x: 0, y: -1, z: -1.2, frame: 0 }, { frame: 2 }).beat(), false, 'за стеной вагона');
});

test('«Зійти» в бою на ходу не встаёт на место «Удару», а на полном ходу не зовёт вовсе; на стоянке бежать можно', () => {
  const back = { x: 0, y: 0, z: -1.5 }, says = (at: typeof back | null, v: number) => { const f = fight(at, { step: true }); f.ride(v); return key(f.run(0.1)); };
  assert.equal(says(back, 1), ''); assert.equal(says(back, 0), 'act.alight'); assert.equal(says(null, 1), 'act.alight'); assert.equal(says(null, 14), '');
});
test('пустые руки у топки: спрашиваем сервер один раз за подход, ответ остаётся на кнопке', () => {
  const f = fight(null, { frame: 1, prop: 'firebox', pitch: -0.77 }), asked = () => f.acts.filter((d) => d === Do.stoke).length; assert.equal(key(f.run(0.3)), 'msg.need_wood'); f.run(3); assert.equal(asked(), 1); f.reach.refused('fail.fuel_mate'); assert.equal(key(f.run(0.2)), 'fail.fuel_mate'); f.run(9); assert.equal(asked(), 1);
});
test('за забитым окном «Удар» не горит, за соседним и за разбитым горит', () => {
  const hit = (windows: { x: number; z: number; state: number }[], at: { frame?: number } = {}, frame = 2): boolean => key(fight({ x: 0, y: 0.2, z: 2, state: 8, frame: 2, ...at }, { frame, pitch: 0, windows }).run(0.1)) === 'act.attack';
  assert.equal(hit([{ x: 1.2, z: 0.7, state: 8 }]), false, 'щит'); assert.equal(hit([{ x: 1.2, z: 0.7, state: 4 | 8 }]), false, 'щит на разбитом'); assert.equal(hit([{ x: 1.2, z: 0.7, state: 4 }]), true, 'разбито, щита нет');
  assert.equal(hit([{ x: 1.2, z: 2.1, state: 8 }, { x: -1.2, z: 0.7, state: 8 }]), true, 'забиты соседнее и напротив'); assert.equal(hit([{ x: 1.2, z: 0.7, state: 8 }], {}, 0), true, 'снаружи щит не мешает');
});
test('«Удар» не горит сквозь стену вагона и закрытую дверь: те же случаи, что у сервера (walls_test.go)', () => {
  const train = JSON.parse(readFileSync(new URL('train.json', data), 'utf8')) as { frames: { offset: number; doors?: { x: number; z: number }[] }[] };
  const sees = (open: boolean, pf: number, px: number, pz: number, ef: number, ex: number, ez: number, state = 32, roof = false): boolean => {
    const f = fight(null, { frame: pf }), poses = [{ offset: 0 }, ...train.frames].map((q) => ({ x: 0, y: 0, z: q.offset, yaw: 0, pitch: 0 })), r = f.reach as unknown as { poses: typeof poses; open(h: unknown, v: unknown): boolean }; r.poses = poses; f.list.length = 0;
    train.frames.forEach((c, k) => { for (const q of c.doors ?? []) f.list.push({ kind: Kind.prop, name: 'door', e: { frame: k + 1, x: q.x, z: q.z, state: open ? 2 : 0 } } as unknown as Seen); });
    return r.open({ frame: pf, x: px, y: 1.05, z: pz, roof }, { kind: Kind.monster, name: 'passenger', x: ex, y: ef ? 1.05 : 0, z: ez + poses[ef]!.z, e: { frame: ef, x: ex, z: ez, state } });
  };
  const all: [string, boolean, ...Parameters<typeof sees>][] = [
    ['торцевая стена, мы на площадке', false, true, 2, 0.8, 4.7, 2, 0.8, 3.7], ['торцевая стена, мы внутри', false, true, 2, 0.8, 3.7, 2, 0.8, 4.7], ['торцевая стена последнего вагона', false, true, 3, -0.8, -4.7, 3, -0.8, -3.7],
    ['закрытая дверь', false, false, 2, 0, 4.8, 2, 0, 3.8], ['закрытая дверь, мы внутри', false, false, 2, 0, 3.8, 2, 0, 4.8], ['открытая дверь', true, true, 2, 0, 4.8, 2, 0, 3.8], ['открытая дверь, мы внутри', true, true, 2, 0, 3.8, 2, 0, 4.8],
    ['стена соседнего вагона', false, true, 2, 0.8, -4.9, 3, 0.8, 4.05], ['через перила к соседнему', true, false, 2, 0.8, -4.8, 3, 0.8, 4.8], ['в одной комнате', true, false, 2, 0.5, 1, 2, 0.5, 2], ['через ящик в кабине', true, false, 1, 0.8, -2.2, 1, 0.2, -2.9],
    ['висит за окном', true, false, 2, 0.6, 0.7, 2, 1.55, 0.7, 8], ['висит у ступеней, мы за стеной', false, true, 2, 0.9, 3.9, 2, 1.5, 4.75, 8], ['висит у ступеней, мы на площадке', true, true, 2, 0.7, 4.75, 2, 1.5, 4.75, 8],
    ['на крыше оба', true, false, 2, 0.8, 4.7, 2, 0.8, 3.7, 16, true], ['закрытая боковая дверь', false, false, 3, 0.6, -2.2, 3, 1.5, -2.2, 8], ['открытая боковая дверь', true, true, 3, 0.6, -2.2, 3, 1.5, -2.2, 8],
  ];
  for (const [name, want, ...a] of all) assert.equal(sees(...a), want, name);
  const ground = (px: number, pz: number, ex: number, z: number): boolean => sees(true, 2, px, pz, 0, ex, z + train.frames[1]!.offset); assert.equal(ground(0.7, 4.75, 1.9, 4.75), true, 'с площадки на землю'); assert.equal(ground(0.8, 4.1, 1.9, 4.75), false, 'из вагона сквозь угол');
});
/** Что говорит кнопка у разбитого окна в d метрах, когда взгляд отведён вбок на turn радиан. Взгляд в пол-окна, как у look(). */
function pane(d: number, turn: number, bag: string[]): Say {
  const said = fight(null, { frame: 2 }); said.list.length = 0; const x = Math.sin(turn) * d, z = Math.cos(turn) * d, reach = said.reach as unknown as { boards(): boolean; scan(h: unknown, e: unknown, w: World, p: unknown): void }; reach.boards = () => bag.length > 0;
  said.list.push({ id: 9, kind: Kind.prop, name: 'window', x, y: 1.6, z, sx: 0, sz: 0, d2: d * d, anim: 0, e: { frame: 2, x, y: 1.6, z, yaw: 0, state: 4, hp: 100, value: 0 } } as unknown as Seen);
  reach.scan({ frame: 2, x: 0, z: 0, at: { x: 0, z: 0 }, canLeap: false, leap: {} }, { pos: new Vector3(0, 1.6, 0), dir: new Vector3(0, 0, 1) }, { nearestObject: () => -1 } as unknown as World, Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }))); return said.reach.deed === 'build' ? { key: 'build', off: false } : null;
}
test('«Забити вікно» горит только там, где сервер поставит щит', () => {
  const useReach = (JSON.parse(readFileSync(new URL('balance.json', data), 'utf8')) as { hero: { useReach: number } }).hero.useReach, takes = (d: number, turn: number) => d + turn * 0.5 < useReach; let lit = 0, wide = 0; // так считает nearWindow
  for (let d = 0.6; d <= 3.2; d += 0.05) for (let turn = 0; turn <= 0.6; turn += 0.05) { const on = pane(d, turn, ['plank']) !== null; if (on) { lit++; assert.ok(takes(d, turn), `горит, а сервер откажет: ${d.toFixed(2)} м, ${turn.toFixed(2)} рад`); } if (pane(d, turn, []) && !takes(d, turn)) wide++; }
  assert.ok(lit > 100, `вблизи кнопка на месте: ${lit}`); assert.ok(wide > 0, 'без досок серая кнопка видна и дальше: она говорит, где их взять'); assert.notEqual(pane(2.3, 0, ['plank']), null); assert.equal(pane(2.55, 0, ['plank']), null);
});
test('схема и стоп-кран в ладони друг от друга: берётся то, на что смотрят', (t) => {
  const c = cabin(2), scheme = c.list.find((v) => v.name === 'scheme')!, cock = c.list.find((v) => v.name === 'look' && Math.hypot(v.x - scheme.x, v.y - scheme.y, v.z - scheme.z) < 0.4)!; assert.ok(cock); let a = 0, b = 0;
  for (const x of [-0.3, 0, 0.3]) for (let z = -4; z <= 4; z += 0.25) { if (c.see(x, z, cock.x, cock.y, cock.z) === cock) a++; if (c.see(x, z, scheme.x, scheme.y, scheme.z) === scheme) b++; }
  t.diagnostic(`прямо в вещь: стоп-кран с ${a} мест, схема с ${b}`); assert.ok(a >= 12, `стоп-кран только с ${a} мест`); assert.ok(b >= 12, `схема только с ${b} мест`);
});
test('вещи сквозь стену вагона не берутся: те же места, что у сервера (walls_test.go)', () => {
  for (const [what, open, x, z, tx, tz, far] of [['handbrake', false, 0.7, -4.6, 0, 0, false], ['handbrake', true, 0.8, -3.9, 0, 0, true], ['handbrake', false, 0, -3.8, 0, 0, true], ['handbrake', true, 0.1, -4.1, 0, 0, false], ['chest', true, -0.75, -4.7, -0.75, -3.8, true], ['chest', true, -0.4, -3.2, -0.75, -3.8, false]] as const) {
    const c = cabin(3, open ? 2 : 0), v = what === 'chest' ? { kind: Kind.prop, e: { frame: 3, x: tx, z: tz, state: 0 } } : c.list.find((q) => q.name === what)!; assert.ok(v, what);
    assert.equal(c.apart(x, z, v as Seen), far, `${what} ${x}/${z}, дверь ${open ? 'открыта' : 'закрыта'}`);
  }
});
/** Чужой в вагоне перед глазами, рядом лавка. yaw 0 — спиной к нам, π — лицом. */
type Alien = { anim: number; target?: number; yaw?: number; state?: number; name?: string };
function bench(o: Alien & { chapter?: number; mode?: number; quest?: string; mate?: { x: number; z: number }; low?: { x: number; z: number; drop: number } }) {
  const f = fight({ x: 0, y: 0, z: 2, anim: o.anim, state: (o.state ?? 0) | 32, name: o.name ?? 'passenger' }, { frame: 2, chapter: o.chapter ?? 3, low: o.low }), s = f.net.state as unknown as { world: object; quests: object[] };
  s.world = { phase: Phase.stop, mode: o.mode ?? 0 }; s.quests.splice(0, 9, { id: o.quest ?? 'ch3.sit', step: 0, done: false }); Object.assign(f.him!.e, { target: o.target ?? 0, yaw: o.yaw ?? 0 });
  if (o.mate) Object.assign(f.beings, { mate: { ...o.mate, y: 0, e: { state: 0, frame: 2 } } });
  f.list.push({ id: 30, kind: Kind.prop, name: 'bench', x: 0, y: 0.9, z: 2.1, sx: 0, sz: 0, d2: 4.41, anim: 0, e: { frame: 2, x: 0, y: 0, z: 0, yaw: 0, state: 0, hp: 100, value: 0, fx: 0, r: 0 } } as unknown as Seen); return f;
}
const says = (o: Parameters<typeof bench>[0]): string => key(bench(o).run(0.1));
test('уходящего бить не зовём: на лавке «Спокойно» и спиной к обоим на бегу', () => {
  for (const anim of [Anim.walk, Anim.idle, Anim.climb, Anim.flee]) for (const yaw of [0, 1.6, Math.PI]) assert.equal(says({ anim, yaw }), 'act.sit', `сцена на лавке: ${anim}, ${yaw}`);
  for (const chapter of [1, 2, 3, 4]) { const run = { chapter, quest: 'x', anim: Anim.flee, target: 1 }; assert.equal(says(run), 'act.sit', `глава ${chapter}: бежит прочь`); assert.equal(says({ ...run, mate: { x: 0.4, z: -1 } }), 'act.sit', 'и от друга тоже'); }
});
test('кто опасен, того бить зовём: замах, удар, отскок лицом к жертве, цель, «Страшно»', () => {
  for (const chapter of [1, 3]) for (const quest of ['ch3.sit', 'x']) for (const target of [0, 1]) for (const yaw of [0, Math.PI]) for (const mode of [0, 2]) {
    const at = { chapter, quest, target, yaw, mode }, why = JSON.stringify(at); for (const anim of [Anim.walk, Anim.idle, Anim.stare, Anim.flee, Anim.attack]) assert.equal(says({ ...at, anim, state: 4 }), 'act.attack', `замах ${anim} ${why}`);
    assert.equal(says({ ...at, anim: Anim.attack }), 'act.attack', `удар ${why}`); assert.equal(says({ ...at, target: 1, anim: Anim.walk }), 'act.attack', `идёт за нами ${why}`);
  }
  const back = { chapter: 1, quest: 'x', anim: Anim.flee, target: 1 }; assert.equal(says({ ...back, yaw: Math.PI }), 'act.attack', 'отскочил и смотрит на меня'); assert.equal(says({ ...back, mate: { x: 0.6, z: 3 } }), 'act.attack', 'ко мне спиной, но смотрит на друга');
  assert.equal(says({ anim: Anim.walk, mode: 2 }), 'act.attack', '«Страшно»: лампа никого не уводит'); assert.equal(says({ anim: Anim.walk, quest: 'ch3.lamp' }), 'act.attack', 'лампа ещё не горит'); assert.equal(says({ anim: Anim.walk, name: 'mavka' }), key(fight({ x: 0, y: 0, z: 2, name: 'mavka', state: 32 }, { frame: 2 }).run(0.1)));
  const f = bench({ anim: Anim.walk }); assert.equal(key(f.run(0.1)), 'act.sit'); f.him!.e.state |= 4; assert.equal(key(f.run(1 / 60)), 'act.attack', 'поднял руку: кнопка в тот же кадр');
});
test('уходящий не отбирает подъём: друг лежит с любой стороны, что при нём, что при опасном', () => {
  let up = 0; for (const drop of SLOPES) for (const d of [0.3, 0.78, 1, 1.45, 1.8]) for (const deg of [0, 45, 85, 120, 180]) { const low = around(d, deg * Math.PI / 180, drop), foe = says({ anim: Anim.walk, target: 1, low }), gone = says({ anim: Anim.walk, low }); if (foe === 'act.revive') { up++; assert.equal(gone, 'act.revive', `${d} м, ${deg}°, ниже на ${drop}`); } }
  assert.ok(up > 90, String(up));
});
test('встреча 7: смотришь на дверь, из которой дует, — лавка молчит; на лавку или на обычную дверь — как прежде', () => {
  const at = (fx: number, back: number, state = 0, pitch = -0.2, side = 0): string => { const f = fight(null, { door: true, pitch }); f.eyes.pos.set(0, 1.6, -back); f.eyes.dir.set(side, pitch, 1).normalize(); Object.assign((f.h as unknown as { at: object }), { at: { x: 0, y: 0, z: -back } }); Object.assign(f.list[0]!.e, { fx, state });
    f.list[0]!.d2 = (1.8 + back) ** 2; f.list.push({ id: 30, kind: Kind.prop, name: 'bench', x: -0.2, y: 1.2, z: 1.4 - back, sx: 0, sz: 0, d2: 2, anim: 0, e: { frame: 2, x: 0, y: 0, z: -6, yaw: 0, state: 0, hp: 100, value: 0, fx: 0, r: 0 } } as unknown as Seen); return key(f.run(0.1)); };
  for (const back of [1.5, 2.5, 3.5]) for (const state of [0, 2]) { assert.equal(at(0, back, state), 'act.sit', `обычная дверь, ${back}`); assert.equal(at(34, back, state), '', `дует, ${1.8 + back} м, ${state ? 'открыта' : 'закрыта'}`); }
  assert.equal(at(34, 0), 'act.door.open'); assert.equal(at(34, 0, 2), 'act.door.close'); assert.equal(at(34, 2.5, 0, -0.55, -0.25), 'act.sit', 'смотрит на саму лавку');
});
test('что не поддаётся с одного нажатия, то и подписано «тримай»: все вещи леса и двора, обе речи', () => {
  const words = (l: string) => JSON.parse(readFileSync(new URL(`i18n/${l}/act.json`, data), 'utf8')) as Record<string, string>, uk = words('uk'), ru = words('ru'), slow: string[] = [];
  for (const [object, q] of Object.entries(OBJECTS)) for (const bag of [[], ['axe'], ['crowbar']]) { if (!q.act) continue; const said = look({ object }, 1.2, bag); if (!said || said.off) continue; // серая сама говорит, чего нет
    const tool = q.act === 'pry' && bag[0] === 'crowbar' ? 3 : q.act === 'chop' && bag[0] === 'axe' ? 2 : 1, hits = Math.ceil((q.hp ?? 1) / tool), why = `${object}, ${bag[0] ?? 'руками'}: ${hits} уд., «${uk[said.key]}»`;
    assert.ok(uk[said.key] && ru[said.key], said.key); if (hits > 1) slow.push(object); assert.equal(/тримай/i.test(uk[said.key]!), hits > 1, why); assert.equal(/держи/i.test(ru[said.key]!), hits > 1, why); }
  for (const object of ['logpile', 'coalheap', 'crate', 'locker']) assert.ok(slow.includes(object), object); assert.match(uk['act.revive']!, /^Тримай/); assert.match(ru['act.revive']!, /^Держи/);
});
test('стрелка и пила: нажал один раз — работа идёт сама, «тримай» им не нужно', () => {
  for (const prop of ['lever', 'fallen_tree']) { const f = fight(null, { frame: 0, prop, pitch: prop === 'lever' ? -0.5 : -0.75 }); Object.assign(f.net.state.self, { slots: [{ item: 0, n: 1 }] }); f.net.state.items[0] = 'saw'; const said = key(f.run(0.1)); assert.ok(said === 'act.use.lever' || said === 'act.saw', `${prop}: ${said}`); f.run(0.1, true); f.run(0.8); assert.ok((f.reach as unknown as { hold: number }).hold > 0, `${prop}: отпустил, а работа идёт`); }
});
