import test from 'node:test';
import assert from 'node:assert/strict';
import { aside, Both, Press, Reply, WAIT } from './press.ts';

const free = (cool = 0, coolMax = 0, who = 1) => ({ who, cool, coolMax, free: true });
test('нажал — вещь пуста в тот же кадр, раньше ответа сервера', () => {
  const p = new Press(); p.update(0.016, free()); assert.equal(p.part, 1); assert.equal(p.push(free()), true); assert.equal(p.part, 0);
  p.update(0.016, free()); assert.equal(p.part, 0, 'сервер ещё молчит'); assert.equal(p.push(free()), false, 'второй раз не уходит'); assert.equal(p.denied, 0);
  p.update(0.05, free(320, 320)); assert.equal(p.waits, false); p.update(0.05, free(80, 320)); assert.equal(p.part, 0.75);
});
test('длину перезарядки говорит сервер: первая проба короче', () => { const p = new Press(); p.push(free()); p.update(0.1, free(60, 120)); assert.equal(p.part, 0.5); });
test('готова — одна отмашка, а после входа ни одной', () => {
  const p = new Press(); p.update(0.016, free()); assert.equal(p.ready, 0); const q = new Press(); q.update(0.016, free(50, 320)); assert.equal(q.ready, 0);
  q.update(5, free(0, 320)); q.update(0.016, free(0, 320)); assert.equal(q.ready, 1);
});
test('отказ и молчание сервера возвращают вещь без отмашки', () => {
  const p = new Press(); p.update(0.016, free()); p.push(free()); p.refuse(); p.update(0.016, free()); assert.deepEqual([p.part, p.denied, p.ready], [1, 1, 0]);
  p.push(free()); p.update(WAIT + 0.1, free()); assert.deepEqual([p.part, p.denied, p.ready], [1, 1, 0]); assert.equal(p.push(free()), true);
});
test('рано нажал — отказ, и просьба не уходит; не выбран, лежит или окно открыто — тихо', () => {
  const p = new Press(); assert.equal(p.push(free(10, 320)), false); assert.equal(p.denied, 1);
  assert.equal(p.push(free(0, 0, 0)), false); assert.equal(p.push({ ...free(), free: false }), false); assert.equal(p.denied, 1);
});
test('обрыв посреди перезарядки: сервер прислал остаток заново', () => { const p = new Press(); p.update(0.1, free(200, 320)); p.update(0.1, free(0, 0, 0)); p.update(0.1, free(160, 320)); assert.equal(p.part, 0.5); assert.equal(p.ready, 0); });

const close = { far: 6.9, aboard: false }, far = { far: 7.1, aboard: false }, train = { far: 19, aboard: true };
test('окно ответа: 7 м по земле или оба на борту, моя вещь готова', () => {
  const r = new Reply(5, 7); assert.equal(r.calls(close, true), false); r.hear(2, 0.05); assert.ok(r.part > 0.9); r.update(2.4); assert.ok(Math.abs(r.part - 0.5) < 0.03, 'обводка убывает вместе с окном');
  assert.deepEqual([r.calls(close, true), r.calls(far, true), r.calls(train, true), r.calls(close, false)], [true, false, true, false]);
});
test('окно закрывается раньше сервера ровно на дорогу письма', () => {
  const r = new Reply(5, 7); r.hear(2, 0.3); r.update(4.65); assert.equal(r.calls(close, true), true); r.update(0.1); assert.equal(r.calls(close, true), false); assert.equal(r.from, 0);
  r.hear(3, 0); r.update(4.95); assert.equal(r.from, 0, 'десятая доля про запас');
});
test('ответ, падение и обрыв закрывают окно', () => { const r = new Reply(5, 7); r.hear(2, 0); r.shut(); assert.equal(r.calls(close, true), false); r.update(1); assert.equal(r.from, 0); });

test('«почти»: друг достал вещь, а моя стынет или до него чуть дальше предела; когда зовут по-настоящему — нет', () => {
  const r = new Reply(5, 7); assert.equal(r.almost(close, false), false); r.hear(4, 0);
  // 7,73 м — на столько разошлась первая же живая пара
  assert.deepEqual([r.almost(close, false), r.almost({ far: 7.73, aboard: false }, true), r.almost(close, true), r.almost({ far: 26, aboard: false }, true), r.almost(train, false)], [true, true, false, false, true]);
  r.update(5); assert.equal(r.almost(close, false), false);
});
test('сторона друга: слева, справа, на виду, и у края не мигает', () => {
  assert.deepEqual([aside(0, 5, 0, 0), aside(0, -5, 0, 0), aside(0, 0.5, 5, 0)], [-1, 1, 0]); // смотрю вдоль +z, левая рука на +x
  assert.equal(aside(Math.PI / 2, 0, 5, 0), 1); assert.equal(aside(0, Math.sin(0.6) * 5, Math.cos(0.6) * 5, 0), 0); assert.equal(aside(0, Math.sin(0.6) * 5, Math.cos(0.6) * 5, -1), -1);
  assert.equal(aside(0, 0.1, -5, 1), 1, 'точно за спиной сторону не меняет'); assert.notEqual(aside(0, 0, -5, 0), 0);
});
test('связка на кнопке: от письма до снятого Fx, кольцо убывает ровно', () => {
  const b = new Both(); assert.equal(b.update(0.1, 0), 0); assert.equal(b.n, 0); b.start(15, 10); assert.equal(b.update(0.1, 5), 0, 'Fx ещё в пути'); assert.equal(b.n, 15);
  b.update(4.9, 115); assert.ok(Math.abs(b.part - 0.5) < 0.01); b.update(5.2, 115); assert.ok(b.n === 15 && b.part > 0, 'сервер ещё держит'); assert.equal(b.update(0.05, 0), 15, 'конец — ровно один раз'); assert.equal(b.update(0.05, 0), 0); assert.equal(b.n, 0);
  b.start(4, 3); b.update(0.5, 0); assert.equal(b.update(0.6, 0), 4, 'Fx так и не пришёл');
  b.update(0.1, 109); assert.deepEqual([b.n, b.part], [9, 1], 'вошёл посреди: видно, что действует'); b.update(3, 109); assert.equal(b.part, 1); assert.equal(b.update(0.1, 6), 9);
});
