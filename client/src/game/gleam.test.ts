import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bound, drum, dynamo, ember, relay, sag, shy, slide, SNUFF, snuff, steady, sway, tint } from './gleam.ts';
import { calm, revive, SCORES, sign, type Sign } from './scores.ts';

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
test('связка 13: щёлкнуло — темно, плафоны загораются по очереди и возвращаются к обычной силе', () => { assert.equal(relay(0, 0, 3.5), 1); for (const i of [0, 1, 2, 3]) assert.ok(relay(0.3, i, 3.2) < 0.15, 'темно у всех'); assert.deepEqual([0, 1, 2, 3].map((i) => relay(0.8, i, 2.7) > 1.5), [true, true, false, false]); assert.ok(relay(1.4, 3, 2.1) > 1.6, 'горят все'); assert.equal(relay(3.5, 3, 0), 1); });
test('щурятся только от света, а не от свиста', () => { assert.equal(shy(28), 1); for (const fx of [107, 113, 114]) assert.ok(shy(fx) > 0.6); for (const fx of [0, 2, 108, 23]) assert.equal(shy(fx), 0); });
test('уход от удара: быстро вбок и назад в ноль', () => { assert.equal(sway(0), 0); assert.ok(sway(0.1) > 0.95); assert.ok(Math.abs(sway(0.94)) < 0.02); assert.equal(sway(9), 0); });
test('партитур пятнадцать, миги по порядку и укладываются в связку', () => { const pairs = (JSON.parse(readFileSync(new URL('../../../data/heroes.json', import.meta.url), 'utf8')) as { pairs: { id: number; duration: number }[] }).pairs; assert.equal(SCORES.length, pairs.length); SCORES.forEach((s, i) => { let t = -1; assert.ok(s.beats.length); for (const [at] of s.beats) { assert.ok(at >= t && at <= pairs[i]!.duration, `связка ${i + 1}`); t = at; } if (s.every) assert.ok(s.every.from > t && (s.every.step >= 1 || s.every.cue === 'coal')); }); });
const PAIRS = (JSON.parse(readFileSync(new URL('../../../data/heroes.json', import.meta.url), 'utf8')) as { pairs: { duration: number }[] }).pairs;
/** Что глаз видит в первые две секунды: все каналы знака и крупные миги партитуры. */
const seen = (n: number): number[] => {
  const long = PAIRS[n - 1]!.duration, out: number[] = [], o = calm(), beats = SCORES[n - 1]!.beats, big = (c: string, t: number): number => (beats.some((b) => b[1] === c && t >= b[0] && t < b[0] + 0.3) ? 1 : 0);
  for (let t = 0.05; t < 2; t += 0.05) { sign(n, t, long - t, o); out.push(o.near, o.away, o.beam, o.wide, o.copper, o.low, o.high, o.fog, o.heads, o.chest, o.trail, big('bolts', t), big('knock', t)); } return out;
};
test('у каждой связки свой знак: за две секунды любые две расходятся заметно', () => {
  const rest = calm(), still: number[] = []; for (let i = 0; i < seen(1).length / 13; i++) still.push(rest.near, rest.away, rest.beam, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const gap = (a: number[], b: number[]): number => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i]!)), 0), all = PAIRS.map((_, i) => seen(i + 1));
  all.forEach((a, i) => { assert.ok(gap(a, still) > 0.4, `связка ${i + 1} ничего не меняет`); for (let j = 0; j < i; j++) assert.ok(gap(a, all[j]!) > 0.4, `связки ${j + 1} и ${i + 1} похожи`); });
});
test('знак виден за полсекунды, гаснет к концу связки и не скачет в покой', () => PAIRS.forEach((p, i) => {
  if (i !== 10 && i !== 14 && i !== 12) { const o = calm(); let top = 0; for (let t = 0; t <= 0.5; t += 1 / 60) { sign(i + 1, t, p.duration - t, o); top = Math.max(top, Math.abs(o.near - 1), Math.abs(o.away - 1), o.low, o.fog, Math.abs(o.heads), o.trail, o.chest); } assert.ok(top > 0.3, `связка ${i + 1}: за полсекунды ${top}`); }
  const o = sign(i + 1, p.duration, 0, calm()); assert.deepEqual(o, calm(), `связка ${i + 1}`);
}));
test('знак после обрыва: долгое видно сразу', () => { const o: Sign = calm(); sign(10, 9, 1e9, o); assert.ok(o.away < 0.3 && o.low > 0.9); sign(4, 9, 1e9, o); assert.equal(o.fog, 1); sign(14, 9, 1e9, o); assert.equal(o.trail, 1); });
test('засов: влетает за десятую секунды, открывается медленно, без скачков', () => { assert.equal(slide(0, 0, true), 0); assert.ok(slide(0.1, 0, true) > 0.9); assert.equal(slide(1, 0, true), 1); assert.ok(slide(0.1, 1, false) > 0.9); assert.equal(slide(1, 1, false), 0); });
test('цвет между двумя', () => { assert.equal(tint(0x102030, 0xffffff, 0), 0x102030); assert.equal(tint(0x102030, 0xfedcba, 1), 0xfedcba); });
test('лампа 26 тлеет у самого дна и вспыхивает: на трети силы плафон для глаза цел', () => {
  for (const id of [82, 83, 7, 140]) { let low = 9, high = 0, deep = 0, n = 0, flash = 0, was = 0; for (let t = 1; t < 21; t += 1 / 60) { const k = sag(t, id); low = Math.min(low, k); high = Math.max(high, k); n++; if (k < 0.12) deep++; if (k > 0.25 && was <= 0.25) flash++; was = k; }
    assert.ok(low >= 0.03 && high > 0.4 && high < 0.6, `${low}…${high}`); assert.ok(deep / n > 0.65, `темна только ${deep / n}`); assert.ok(flash >= 14 && flash <= 30, `вспышек за 20 с: ${flash}, чаще — лампа не успевает потемнеть, а глазам тяжело`); }
  assert.ok(sag(0, 7) > 0.9);
});
test('27: свет встаёт ровно за треть секунды', () => { assert.ok(steady(0) < 0.2); for (let t = 0.3; t < 5; t += 0.1) assert.equal(steady(t), 1); });
test('26 не удержали: пять секунд темно, потом лампа разгорается и горит как прежде', () => { for (let t = 0; t < 5; t += 0.05) assert.equal(snuff(t), 0, `${t}`); let was = 0; for (let t = 5; t < 8; t += 1 / 60) { const k = snuff(t); assert.ok(k >= 0 && k <= 1 && Math.abs(k - was) < 0.2, `скачок на ${t}`); was = k; } assert.equal(snuff(SNUFF), 1); });
test('дребезг: резкий удар и быстрый спад', () => { assert.equal(drum(0), 0); assert.ok(drum(0.02) > 0.8 && drum(1.5) < 0.01); });
test('второй пульс: ровно два удара, и через секунду света уже нет', () => { let hits = 0, was = 0, up = false; for (let t = 0; t < 1; t += 1 / 60) { const k = revive(t); if (k > was) up = true; else if (up && k < was) { hits++; up = false; } was = k; } assert.equal(hits, 2); assert.equal(revive(0), 0); assert.equal(revive(0.8), 0); assert.equal(revive(9), 0); });
test('пока связка действует, мир об этом помнит: ни одной тихой полутора секунд до самого конца', () => PAIRS.forEach((p, i) => {
  if (p.duration <= 2) return; const o = calm(); let quiet = 0;
  for (let t = 0; t < p.duration - 0.5; t += 1 / 60) { sign(i + 1, t, p.duration - t, o); quiet = Math.max(Math.abs(o.near - 1), Math.abs(o.away - 1), Math.abs(o.beam - 1), o.low, o.high, o.fog, o.trail) > 0.1 ? 0 : quiet + 1 / 60; assert.ok(quiet < 1.5, `связка ${i + 1}: тихо к ${t.toFixed(1)} с из ${p.duration}`); }
}));
