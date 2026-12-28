import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bound, drum, dynamo, ember, flare, relay, sag, shy, steady, sway } from './gleam.ts';
import { SCORES } from './scores.ts';

test('грелка: тлеет, пока крышка закрыта, ярко, пока открыта, и тлеет до конца действия', () => {
  assert.equal(ember(0, true), 0); assert.ok(ember(0.15, true) <= 0.31, 'до крышки только тлеет'); assert.ok(ember(0.6, true) > 0.95); assert.ok(ember(0.6, false) > 0.95, 'письмо с Fx ещё в пути'); const late = ember(1.8, true); assert.ok(late > 0.2 && late < 0.4); assert.equal(ember(3, false), 0);
});
test('грелка после обрыва: тлеет без вспышки, а снятый Fx гасит', () => { assert.ok(ember(Infinity, true) > 0.2 && ember(Infinity, true) < 0.4); assert.equal(ember(Infinity, false), 0); });
test('грелка гаснет без скачков', () => { let was = ember(0, true); for (let t = 0; t < 4; t += 1 / 60) { const k = ember(t, t < 2.5); assert.ok(Math.abs(k - was) < 0.32, `скачок на ${t.toFixed(2)}: ${was} → ${k}`); was = k; } });
test('динамо: луч расходится за секунду, держится и сужается мягко', () => {
  assert.equal(dynamo(0, 7), 0); assert.ok(dynamo(1.2, 5.8) > 0.99); assert.ok(dynamo(6.8, 0.2) < 0.7); assert.equal(dynamo(7, 0), 0); assert.equal(dynamo(Infinity, 3), 1, 'вошёл посреди: сразу широкий');
  let was = 0; for (let t = 0; t < 7.2; t += 1 / 60) { const k = dynamo(t, Math.max(0, 7 - t)); assert.ok(k >= 0 && k <= 1 && Math.abs(k - was) < 0.12, `скачок на ${t.toFixed(2)}`); was = k; }
});
test('бинт: держится под своей вещью и связкой, ноль снимает', () => { let on = false; const seen = [3, 3, 1, 105, 3, 0, 1, 111, 0].map((fx) => (on = bound(on, fx))); assert.deepEqual(seen, [true, true, true, true, true, false, false, true, false]); });
test('связка 13: плафоны щёлкают по очереди и возвращаются к обычной силе', () => { assert.equal(relay(0.03, 0, 3.4), 0.15); assert.equal(relay(0.03, 1, 3.4), 1); assert.equal(relay(0.15, 1, 3.3), 0.15); assert.ok(relay(1, 0, 2.5) > 1.3); assert.equal(relay(3.5, 0, 0), 1); });
test('щурятся только от света, а не от свиста', () => { assert.equal(shy(28), 1); for (const fx of [107, 113, 114]) assert.ok(shy(fx) > 0.6); for (const fx of [0, 2, 108, 23]) assert.equal(shy(fx), 0); });
test('уход от удара: быстро вбок и назад в ноль', () => { assert.equal(sway(0), 0); assert.ok(sway(0.1) > 0.95); assert.ok(Math.abs(sway(0.69)) < 0.02); assert.equal(sway(9), 0); });
test('партитур пятнадцать, миги по порядку и укладываются в связку', () => { const pairs = (JSON.parse(readFileSync(new URL('../../../data/heroes.json', import.meta.url), 'utf8')) as { pairs: { id: number; duration: number }[] }).pairs; assert.equal(SCORES.length, pairs.length); SCORES.forEach((s, i) => { let t = -1; assert.ok(s.beats.length); for (const [at] of s.beats) { assert.ok(at >= t && at <= pairs[i]!.duration, `связка ${i + 1}`); t = at; } if (s.every) assert.ok(s.every.from > t && s.every.step >= 1); }); });
test('вспышка связки: быстро вверх, к концу второй секунды темно', () => { assert.equal(flare(0), 0); assert.ok(flare(0.3) > 0.99); assert.ok(flare(1.3) > 0.2); assert.equal(flare(2.2), 0); });
test('лампа 26 проседает, но не гаснет, и 27 возвращает ровный свет', () => { let low = 9, high = 0; for (let t = 1; t < 20; t += 1 / 60) { const k = sag(t, 7); low = Math.min(low, k); high = Math.max(high, k); } assert.ok(low >= 0.12 && high < 0.5, `${low}…${high}`); assert.ok(high - low > 0.1, 'не трещит'); assert.equal(sag(0, 7) > 0.9, true); assert.ok(steady(0) < 0.5); for (let t = 0.6; t < 5; t += 0.1) assert.equal(steady(t), 1); });
test('дребезг: резкий удар и быстрый спад', () => { assert.equal(drum(0), 0); assert.ok(drum(0.02) > 0.8 && drum(1.5) < 0.01); });
