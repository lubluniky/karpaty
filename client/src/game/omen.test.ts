import test from 'node:test';
import assert from 'node:assert/strict';
import { TRADE, SPARKS, chestKey, held, lampOf, lure, nightly, offered, omen, shift, sideOf, taken, trace, type Omen } from './omen.ts';

const ALL = [20, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 47, 50, 57, 60, 61, 62, 70, 77, 78], blank = (): Omen => ({ r: 0, g: 0, b: 0, k: 0, wide: 0, shine: 0, shake: 0 });
test('ночные числа: свои узнаём, способности и связки не трогаем', () => { for (const fx of ALL) assert.ok(nightly(fx), `${fx}`); for (const fx of [0, 1, 6, 19, 29, 48, 49, 58, 63, 69, 79, 101, 115]) assert.ok(!nightly(fx), `${fx}`); });
test('признак исчез: вещь возвращается к прежнему виду, звук замолкает', () => {
  for (const fx of ALL) { assert.equal(shift(fx, 0, false).say, trace(fx) ? null : 0, `${fx}`); }
  assert.equal(omen(0, 5, 2, blank()), false); for (const t of [0, 1, 9]) assert.equal(lampOf(0, t, 3, 1), 1);
});
test('загрузка посреди события: петля звучит, разовый удар не повторяется', () => {
  for (const fx of [20, 23, 30, 31, 41, 71]) assert.equal(shift(0, fx, true).say, fx); for (const fx of [25, 27, 28]) { assert.equal(shift(0, fx, true).say, null); assert.equal(shift(0, fx, false).say, fx); }
  assert.ok(lampOf(27, 60, 1, 1) > 0.99, 'реле давно сработало, свет ровный'); const o = blank(); assert.ok(omen(41, 60, 2, o) && o.k > 0.5);
});
test('след улучшения молчит всегда: в новой главе и после чужого события на той же вещи', () => { for (const late of [true, false]) for (let fx = 50; fx < 58; fx++) assert.equal(shift(0, fx, late).say, null); assert.deepEqual(shift(38, 53, false), { say: 0, fresh: true }); });
test('сундук: луч навели и увели — предложение то же и не начинается сначала', () => {
  for (let up = 40; up < 48; up++) { assert.equal(offered(up), up); assert.equal(offered(up + 30), up); assert.ok(held(up + 30) && !held(up)); assert.deepEqual(shift(up, up + 30, false), { say: up + 30, fresh: false }); assert.deepEqual(shift(up + 30, up, false), { say: up, fresh: false }); }
  assert.equal(offered(50), 0); assert.ok(shift(40, 41, false).fresh); const a = blank(), b = blank(); for (let t = 0; t < 9; t += 0.1) { omen(42, t, 3, a); omen(72, t, 3, b); assert.ok(b.k > a.k * 1.25, 'удержанная крышка ярче'); }
});
test('обмен: луч удержали или увели — вещь та же, только спокойнее', () => {
  assert.deepEqual(shift(32, TRADE, false), { say: TRADE, fresh: false }); assert.deepEqual(shift(TRADE, 32, false), { say: 32, fresh: false }); assert.ok(shift(0, TRADE, false).fresh && shift(TRADE, 41, false).fresh);
  const a = blank(), b = blank(), span = (o: Omen, fx: number): number => { let lo = 9, hi = 0; for (let t = 0; t < 10; t += 0.02) { omen(fx, t, 2, o); lo = Math.min(lo, o.k); hi = Math.max(hi, o.k); } return hi - lo; };
  assert.ok(span(b, TRADE) < span(a, 32) / 2, 'свет ровнее'); assert.deepEqual([b.r, b.g, b.b, b.wide, b.shake], [a.r, a.g, a.b, a.wide, 0]); assert.ok(b.k >= 1); assert.equal(SPARKS[TRADE]![1], SPARKS[32]![1]); assert.ok(SPARKS[TRADE]![0] > SPARKS[32]![0]);
});
test('кнопка сундука верит серверу: взять может тот, кто не светит', () => {
  for (const mine of [true, false]) for (const other of [true, false]) { assert.equal(chestKey(41, mine, other), 'act.up.light'); assert.equal(chestKey(21, mine, other), 'act.open'); }
  assert.equal(chestKey(71, false, true), 'act.up.take'); assert.equal(chestKey(71, true, false), 'act.up.hold'); assert.equal(chestKey(71, true, true), 'act.up.take'); assert.equal(chestKey(71, false, false), 'act.up.take');
});
test('красного нет: у отсвета зелёного не меньше шести десятых от красного', () => { const o = blank(); for (const fx of ALL) for (const f of [1, 2, 3]) if (omen(fx, 1, f, o)) assert.ok(o.g >= 0.6 * o.r, `${fx}`); });
test('лампы 30 отвечают по очереди и не гаснут', () => { let both = 0; for (let t = 1; t < 12; t += 0.02) { const a = lampOf(30, t, 0, 0), b = lampOf(30, t, 0, 1); assert.ok(Math.min(a, b) > 0.1 && Math.max(a, b) < 0.5); if (a > 0.3 && b > 0.3) both++; } assert.equal(both, 0); });
test('лицо за стеклом: свет зовёт, темнота отпускает до конца', () => { let k = 0; for (let i = 0; i < 180; i++) k = lure(k, true, 1 / 60); assert.equal(k, 1); for (let i = 0; i < 240; i++) k = lure(k, false, 1 / 60); assert.equal(k, 0); });
test('взяли улучшение: узнаём только по названию', () => { assert.equal(taken('night.up43.name'), 43); for (const k of ['night.up43.effect', 'night.up48.name', 'hint.night_chests', '']) assert.equal(taken(k), 0); });
test('подпись сундука за спиной не прыгает с края на край', () => { assert.equal(sideOf(1, 0), 1); assert.equal(sideOf(-1, 1), -1); let s = sideOf(3, 0); for (const a of [3.05, -3.1, 3.1, -2.95]) s = sideOf(a, s); assert.equal(s, 1); assert.equal(sideOf(-2.6, s), -1); });
