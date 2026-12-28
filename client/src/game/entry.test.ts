/** Вход без экрана и выбор персонажа у сервера понарошку: те же правила, что в server/internal/game/choose.go. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Do, What } from '../net/proto.gen.ts';
import { early, pick } from './entry.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { createFakeNet } = await import('./fakeNet.ts');

const who = (n: ReturnType<typeof createFakeNet>) => n.state.mates.map((m) => [m.who, m.eye]);
test('проверка берёт персонажа сразу и едет', () => {
  for (const [hero, want, all] of [[0, 0, [[3, 0], [2, 0]]], [1, 0, [[2, 0], [3, 0]]], [0, 2, [[2, 0], [1, 0]]]] as const) {
    const n = createFakeNet({ hero }); let stood = false; n.on('world', () => { stood ||= n.state.world.paused; }); pick(n, want); n.connect({ name: 'Я', hero }); assert.deepEqual(who(n), all); assert.equal(stood, false, 'мир не вставал');
  }
  const alone = createFakeNet({ mate: false }); pick(alone, 5); alone.connect({ name: 'Я', hero: 0 }); assert.deepEqual(who(alone), [[5, 0]]);
  const kept = createFakeNet({ who: [6, 1] }); pick(kept); kept.connect({ name: 'Я', hero: 0 }); assert.deepEqual(who(kept), [[6, 0], [1, 0]]);
});
test('живой выбор: мир стоит, занятого не дают, передумать можно до «поехали»', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const n = createFakeNet({ hero: 0 }), fails: string[] = []; n.on('event', (e) => { if (e.what === What.fail) fails.push(e.key); }); n.connect({ name: 'Я', hero: 0 });
  const go = (item: number, k = 0) => n.act({ do: Do.choose, item, n: k });
  assert.equal(n.state.link, 'open'); go(0); assert.equal(n.state.world.paused, true); go(0, 4); go(3); assert.deepEqual(who(n), [[0, 4], [0, 0]]);
  t.mock.timers.tick(1500); assert.deepEqual(who(n), [[0, 4], [0, 2]]); go(1, 3); go(3); assert.deepEqual(who(n), [[3, 3], [0, 2]], 'второй ещё не взял');
  t.mock.timers.tick(2500); go(2); go(1, 2); assert.deepEqual(fails, ['fail.hero_taken']); assert.equal(n.state.mates[0]!.who, 0);
  n.act({ do: Do.mode, n: 2 }); assert.equal(n.state.world.mode, 2); go(1, 5); go(3); assert.deepEqual(who(n), [[5, 0], [2, 0]]); assert.equal(n.state.world.paused, false);
  go(2); n.act({ do: Do.mode, n: 1 }); assert.deepEqual([n.state.mates[0]!.who, n.state.world.mode], [5, 2], 'после отхода не меняется');
});
test('что пришло до игры, она получает, как только начала слушать, и только она', () => {
  const n = createFakeNet({ mate: false }), ui: string[] = [], heard: unknown[] = [], make = early(n); n.on('note', (t) => ui.push(t)); n.connect({ name: 'Я', hero: 0 });
  (n.fire as (k: string, ...a: unknown[]) => void)('note', 'names', [1]); n.emit(What.say, { key: 'раз' }); n.state.place = { frame: 2, x: 1, y: 2, z: 3, yaw: 4, chapter: 1 };
  const game = make(() => { n.on('place', (...a) => heard.push(a)); n.on('note', (t) => heard.push(t)); n.on('event', (e) => heard.push(e.key)); return 'игра'; });
  assert.equal(game, 'игра'); assert.deepEqual(heard, [[2, 1, 2, 3, 4], 'names', 'раз']); assert.deepEqual(ui, ['names']);
  n.emit(What.say, { key: 'два' }); assert.deepEqual(heard.at(-1), 'два'); assert.equal(heard.length, 4);
});
