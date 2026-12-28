/** Кого грузим и кого показываем: никого лишнего, ни до выбора, ни после. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import type { Engine } from '../engine/types.ts';
import type { Mate } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Art, PartnerView } from './art.ts';
import { People } from './people.ts';

const row = (id: number, who = 0, eye = 0, online = true): Mate => ({ id, name: '', hero: id - 1, fig: id - 1, online, who, eye });
function table(...mates: Mate[]) {
  const on: (() => void)[] = [], log: string[] = [], alive = new Set<string>(), s = { me: 1, mates, link: 'open', world: { paused: true } }; let seen = 0, wait: Promise<void> = Promise.resolve();
  const net = { state: s, on: (_: string, f: () => void) => { on.push(f); return () => { on.splice(on.indexOf(f), 1); }; } } as unknown as Net;
  const view = (n: string): PartnerView => { alive.add(n); return { root: new Group(), dispose: () => { alive.delete(n); } } as unknown as PartnerView; };
  const art = { loadPeople: (l: { look: unknown }[], double: boolean) => { log.push(`грузим ${l.map((p) => p.look).join('+')}${double ? ' и двойников' : ''}`); return wait; }, createPartner: (_: string, k: unknown) => view(`${k}`), createMavka: (_: string, k: unknown) => view(`двойник ${k}`), rest: () => { log.push('лишних вон'); } } as unknown as Art;
  const engine = { warm: (g: Group) => { log.push(`греем ${g.children.length}`); return Promise.resolve(); }, renderer: { initTexture() {} } } as unknown as Engine;
  const p = new People(engine, net, art, () => { seen++; });
  return { p, s, log, alive, slow: (w: Promise<void>) => { wait = w; }, say: async (...m: Mate[]) => { s.mates = m; for (const f of on) f(); await tick(); }, seen: () => seen };
}
/** Четыре оборота подряд, а не 20 мс разом: замри машина между нашим таймером и таймером людей, один общий сработал бы раньше них. */
const tick = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 5)); };

test('пока выбирают, не грузим никого; оба взяли — качаем одного второго; поехали — показываем', async () => {
  const t = table(row(1), row(2)); await t.p.go(); assert.equal(t.p.busy, true);
  await t.say(row(1, 0, 3), row(2, 0, 4)); await t.say(row(1, 3, 3), row(2, 0, 4)); assert.deepEqual(t.log, []);
  await t.say(row(1, 3, 3), row(2, 4, 4)); assert.deepEqual(t.log, ['грузим 4']); assert.equal(t.p.worn(1), null);
  await t.say(row(1, 3, 3), row(2, 0, 4)); await t.say(row(1, 3, 3), row(2, 5, 5)); assert.equal(t.p.busy, true);
  await t.say(row(1, 3), row(2, 5)); assert.equal(t.p.busy, false); assert.deepEqual([...t.alive], ['5']); assert.equal(t.p.worn(1)?.key, 'navy-5'); assert.equal(t.p.worn(0), null, 'себя не видно');
});
test('до репетиции видеокарту не трогаем, вход её дожидается', async () => {
  const t = table(row(1, 1), row(2, 2)); await tick(); assert.deepEqual([...t.alive], []); assert.equal(t.p.busy, true);
  await t.p.go(); assert.equal(t.p.busy, false); assert.deepEqual([...t.alive], ['2']);
});
test('глава с двойником: в ней оба облика, после неё снова один', async () => {
  const t = table(row(1, 1), row(2, 2)); t.p.scene(true); await t.p.go(); assert.deepEqual([...t.alive].sort(), ['2', 'двойник 1', 'двойник 2']);
  assert.equal(t.p.worn(0, true)?.key, 'mavka-mustard-1'); t.p.scene(false); await t.p.go(); assert.deepEqual([...t.alive], ['2']);
});
test('второй вошёл позже: игра идёт, прежний стоит, пока новый не готов', async () => {
  const t = table(row(1, 1)); await t.p.go(); assert.equal(t.p.busy, false); assert.deepEqual([...t.alive], []);
  await t.say(row(1, 1), row(2, 2)); assert.equal(t.p.worn(1)?.key, 'navy-2');
  let let_ = (): void => undefined; t.slow(new Promise<void>((r) => { let_ = r; }));
  await t.say(row(1, 1), row(2, 0)); assert.deepEqual([...t.alive], ['2']); await t.say(row(1, 1), row(2, 6)); assert.deepEqual([...t.alive], ['2'], 'новый ещё едет'); assert.equal(t.p.busy, false);
  const n = t.seen(); let_(); await tick(); assert.deepEqual([...t.alive], ['6']); assert.ok(t.seen() > n, 'сцене сказали');
});
test('ушёл посреди выбора — не ждём и не грузим', async () => {
  const t = table(row(1, 1), row(2, 5, 5, false)); await t.p.go(); assert.equal(t.p.busy, false); assert.deepEqual([...t.alive], []);
});
test('персонажей нет вовсе: через три секунды игры прежние фигуры', async () => {
  const t = table(row(1), row(2)); await t.p.go(); t.p.update(10); await tick(); assert.equal(t.p.busy, true, 'мир стоит: ещё выбирают');
  t.s.world.paused = false; for (let i = 0; i < 4; i++) t.p.update(1); await tick(); t.p.update(0.1); assert.deepEqual([...t.alive], ['f']); assert.equal(t.p.busy, false);
});
test('вышел из запаса и вернулся; чужой больше не нужен — выбрасываем', async () => {
  const t = table(row(1, 1), row(2, 2)); await t.p.go(); const w = t.p.worn(1)!, v = w.view(); await t.say(row(1, 1), row(2, 3)); assert.deepEqual([...t.alive].sort(), ['2', '3']); t.p.back(w.key, v); assert.deepEqual([...t.alive], ['3']);
});
