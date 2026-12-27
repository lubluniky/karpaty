import test from 'node:test';
import assert from 'node:assert/strict';
import { Clock, Glide, Rolling, Track } from './smooth.ts';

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

/** Поезд на 14 м/с глазами клиента: снимок k приходит в arrive(k), кадры через 16 мс. */
function ride(arrive: (k: number) => number, secs: number) {
  const c = new Clock(), r = new Rolling(), g = new Glide(), v: number[] = [], delay: number[] = [];
  let k = 0, due = 0, last = NaN;
  for (let now = 0; now < secs * 1000; now += 16) {
    while ((due = Math.max(due, arrive(k))) <= now) { c.sample(k, due); r.push(k * 50, k * 0.7, 14); k++; }
    const s = g.at(r.at(c.shown(now)), Number.isNaN(last) ? 0 : 0.016, r);
    v.push(Number.isNaN(last) ? 14 : (s - last) / 0.016); delay.push(c.delay);
    last = s;
  }
  return { v, delay, err: Math.abs(last - (((secs * 1000 - c.delay) / 50) * 0.7)) };
}
const wifi = (from: number, ms: number) => (k: number) => { const t = k * 50 + 5 + ((k * 7919) % 11); return t >= from && t < from + ms ? from + ms : t; };
for (const ms of [300, 1000, 1700, 3000])
  test(`пробка ${ms} мс: поезд не дёргается и догоняет себя`, () => {
    const { v, delay, err } = ride(wifi(5000, ms), 18);
    const calm = v.slice(100, (5000 + Math.min(ms, 1000)) / 16);
    assert.ok(Math.max(...calm.map((x) => Math.abs(x - 14))) < 1.7, 'пока верим догадке, ход ровный');
    assert.ok(Math.min(...v) > -0.01, `назад: ${Math.min(...v)}`);
    assert.ok(Math.max(...v) < 21, `рывок до ${Math.max(...v)}`);
    assert.ok(err < 0.5, `не догнал ${err} м`);
    assert.ok(delay[Math.round((5000 + ms + 6000) / 16)]! < 125, `отставание осталось ${delay[Math.round((5000 + ms + 6000) / 16)]}`);
  });
test('хост потерял секунды или запустился заново: поезд идёт дальше', () => {
  // Мак заснул на 700 мс: снимки не опоздали, их просто не было.
  const { v, err } = ride((k) => k * 50 + 5 + (k >= 100 ? 700 : 0), 14);
  assert.ok(Math.max(...v) < 21 && Math.min(...v) > -0.01, `${Math.min(...v)}…${Math.max(...v)}`);
  assert.ok(Math.abs(err - 9.8) < 0.5, `${err}`); // ровно те 700 мс, что поезд стоял
  const r = new Rolling(); r.push(900000, 500, 14); r.push(50, 100, 0); assert.equal(r.at(40), 100);
  const k = new Track(), o = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }; k.push(900000, 1, 0, 0, 0, 0); k.push(50, 2, 0, 0, 0, 0); k.at(10, o); assert.equal(o.x, 2);
});
test('вошёл на ходу: поезд сразу едет ровно', () => {
  const c = new Clock(), r = new Rolling(), g = new Glide(), v: number[] = [];
  for (let now = 5, k = 0, last = NaN; now < 1000; now += 16) {
    while (k * 50 + 5 <= now) { c.sample(k + 500, k * 50 + 5); r.push((k + 500) * 50, 300 + k * 0.7, 14); k++; }
    const s = g.at(r.at(c.shown(now)), 0.016, r);
    if (last === last) v.push((s - last) / 0.016);
    last = s;
  }
  assert.ok(Math.max(...v) < 16 && Math.min(...v) > 12, `${Math.min(...v)}…${Math.max(...v)}`);
});
test('первая точка — не рывок', () => {
  const r = new Rolling(), g = new Glide();
  g.at(r.at(0), 0.016, r); r.push(50, 600, 0);
  assert.equal(g.at(r.at(60), 0.016, r), 600);
});
