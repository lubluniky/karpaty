import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOARD, SITS, TICKET, whose } from './turn.ts';

const dir = new URL('../../../data/chapters/', import.meta.url);
const steps = readdirSync(dir).filter((f) => /^ch\d+\.json$/.test(f)).flatMap((f) => (JSON.parse(readFileSync(new URL(f, dir), 'utf8')).quests ?? []).flatMap((q: { id: string; steps: { do: string }[] }) => q.steps.map((s, i) => [`${f.slice(0, -5)}.${q.id}.${i}`, s.do] as const)));
const q = (k: string, done = false) => { const i = k.lastIndexOf('.'); return { id: k.slice(0, i), step: Number(k.slice(i + 1)), done }; };

test('BOARD — это все шаги «садитесь оба» и только они', () => assert.deepEqual([...BOARD].sort(), steps.filter(([, d]) => d === 'aboard').map(([k]) => k).sort()));
test('глава 1 прежняя: сверяем со старым правилом каждый шаг и каждое положение двоих', () => {
  const was = (k: string, me: { state: number; frame: number }, o: { state: number; frame: number }): number => {
    if (k === 'ch1.wake.1') { const a = me.state & 32, b = o.state & 32; return a && !b ? 2 : b && !a ? 1 : 0; }
    if (k === 'ch1.depart.1' || k === 'ch1.go_on.0') { const a = me.frame > 0 || me.state & 16, b = o.frame > 0 || o.state & 16; return a && !b ? 2 : b && !a ? 1 : 0; } return 0;
  };
  const who = [0, 1, 3].flatMap((frame) => [0, 1, SITS, TICKET, SITS | TICKET].map((state) => ({ frame, state }))); let n = 0;
  for (const [k] of steps) if (k.startsWith('ch1.')) for (const me of who) for (const o of who) { assert.equal(whose([q('ch1.none.0', true), q(k)], me, o), was(k, me, o), k); n++; }
  assert.ok(n > 1000, `сверено ${n}`);
});
test('посадка в любой главе: кто сел, тот ждёт второго; сели оба — ждать некого', () => {
  for (const k of BOARD) { const on = { frame: 2, state: 0 }, off = { frame: 0, state: 0 }; assert.equal(whose([q(k)], on, off), 2, k); assert.equal(whose([q(k)], off, on), 1, k); assert.equal(whose([q(k)], on, on), 0, k); assert.equal(whose([q(k, true)], on, off), 0, k); }
});
