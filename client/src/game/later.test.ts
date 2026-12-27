import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Kind, What, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Hero } from './hero.ts';
import { Later, scares } from './later.ts';

function stage(chapter: number, at = { x: 0, y: 0, z: 0 }) {
  const on: Record<string, (e: never) => void> = {}, list: Seen[] = [], heard: string[] = [], still: number[] = [], wait: { t: number; f: () => void }[] = []; let t = 0;
  const net = { on: (k: string, f: (e: never) => void) => { on[k] = f; return () => undefined; } } as unknown as Net;
  const l = new Later(net, { list } as unknown as Beings, { at, frame: 2 } as unknown as Hero, { play: (n) => heard.push(n), still: (s) => still.push(s), after: (s, f) => wait.push({ t: t + s, f }), glass: () => ({ x: 1, y: 1, z: 0 }), quiet: () => false });
  const run = (sec: number): void => { for (let k = 0; k < sec * 20; k++) { t += 0.05; for (const w of wait.splice(0)) if (w.t <= t) w.f(); else wait.push(w); l.update(0.05, chapter, null); } };
  const add = (name: string, state = 0, kind: number = Kind.monster, value = 0): NetEntity => { const e = { id: list.length + 1, typeName: name, state, value, target: 0, x: 0, z: 5 } as unknown as NetEntity; list.push({ id: e.id, name, kind, e, x: 0, y: 0, z: 5 } as unknown as Seen); return e; };
  run(0.1); return { l, on, heard, still, run, add };
}

test('пугает только безбилетник, а в главе 5 и он ждёт молча', () => {
  const v = (name: string): Seen => ({ name }) as Seen;
  assert.equal(scares(v('vira'), 1), true); assert.equal(scares(v('passenger'), 2), true); assert.equal(scares(v('controller'), 3), false); assert.equal(scares(v('passenger'), 5), false);
});
test('лампа щёлкает там, где погасла, но не вторым щелчком за своим выключателем', () => {
  const s = stage(3), e = s.add('lamp', 1, Kind.build); s.run(3); assert.deepEqual(s.heard, []);
  e.state = 0; s.run(1); assert.deepEqual(s.heard, ['click']);
  s.on.event!({ what: What.click } as Event as never); e.state = 1; s.run(1); assert.deepEqual(s.heard, ['click']);
});
test('стекло дрожит чаще, когда ближе; догнали — тишина', () => {
  const s = stage(4), e = s.add('deadtrain', 1, Kind.monster, 24); s.run(30); const far = s.heard.length; e.value = 4; s.run(30); const near = s.heard.length - far;
  assert.ok(far >= 3 && near > far * 2, `${far} и ${near}`); e.state = 0; s.run(20); assert.equal(s.heard.length, far + near); e.value = 0; s.run(0.1); assert.ok(s.still.length > 0);
});
test('глава 5: трубка, стул, чашка по одному разу; минуту слышно после двух секунд тишины', () => {
  const s = stage(5), e = s.add('vira', 1); s.run(1); for (const st of [3, 1, 0, 4, 12]) { e.state = st; s.run(1); } assert.deepEqual(s.heard, ['phone_up', 'phone_down', 'chair', 'cup']);
  assert.equal(s.l.own('minute', undefined), true); s.run(1.5); assert.equal(s.heard.length, 4); s.run(1); assert.equal(s.heard[4], 'minute'); assert.equal(s.l.own('half', undefined), false);
});
test('глава 1 ничего отсюда не слышит', () => { const s = stage(1), e = s.add('lamp', 1, Kind.build); s.run(3); e.state = 0; s.run(3); assert.deepEqual(s.heard, []); assert.equal(s.l.own('gate', undefined), false); assert.equal(s.l.ground(12, 160, 0, null), null); });
