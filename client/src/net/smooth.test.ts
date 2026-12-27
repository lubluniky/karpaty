import test from 'node:test';
import assert from 'node:assert/strict';
import { Clock, Track } from './smooth.ts';

test('между точками ровно, через ноль градусов коротким путём', () => {
  const k = new Track(), o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  k.push(1000, 0, 0, 0, 6.2, 0);
  k.push(1050, 0.2, 0, 0, 0.1, 0);
  k.at(1025, o);
  assert.ok(Math.abs(o.x - 0.1) < 1e-6);
  assert.ok(Math.abs(Math.sin(o.yaw - 0.0084)) < 0.01, String(o.yaw));
  k.at(2000, o);
  assert.ok(Math.abs(o.x - 0.2) < 1e-6, 'дальше последней точки не бежит');
});
test('стоял и пошёл: не ползёт всю паузу', () => {
  const k = new Track(), o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  k.push(1000, 5, 0, 5, 0, 0);
  k.push(3000, 5.2, 0, 5, 0, 0);
  k.at(2900, o);
  assert.equal(o.x, 5);
});
test('прыжок через карту не рисуется полётом', () => {
  const k = new Track(), o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  k.push(1000, 0, 0, 0, 0, 0);
  k.push(1050, 100, 0, 0, 0, 0);
  k.at(1010, o);
  assert.equal(o.x, 100);
});
test('при скачках сети показанное время не идёт назад и не упирается в край', () => {
  const c = new Clock();
  let last = -Infinity, starved = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let arrive = 0;
  const got: [number, number][] = [];
  for (let k = 0; k < 1200; k++) { arrive = Math.max(arrive, k * 50 + 5 + rnd() * 40 + (k % 97 === 0 ? 60 : 0)); got.push([k, arrive]); }
  let i = 0, newest = 0;
  for (let now = 0; now < 59000; now += 16.7) {
    while (i < got.length && got[i]![1] <= now) { c.sample(got[i]![0], got[i]![1]); newest = got[i]![0] * 50; i++; }
    if (now < 3000) continue;
    const s = c.shown(now);
    assert.ok(s >= last, `назад на ${last - s}`);
    last = s;
    if (s > newest) starved++;
  }
  assert.ok(starved < 35, `без данных ${starved} кадров из 3350`);
  assert.ok(c.delay < 200, `отстаём на ${c.delay}`);
});
