import assert from 'node:assert/strict';
import test from 'node:test';
import { Jerk, MOST } from './jerk.ts';

const DT = 1 / 60;
function run(j: Jerk, f: number, sec: number): number[] { const r: number[] = []; for (let t = 0; t < sec; t += DT) { j.update(DT); r.push(j.tilt(f)); } return r; }

test('трогание откидывает назад на 2–3° и отпускает за секунду', () => {
  for (const f of [1, 2, 3]) {
    const j = new Jerk(); j.go(1); const r = run(j, f, 3), top = Math.max(...r) * 180 / Math.PI;
    assert.ok(top > 2 && top < 3, `вагон ${f}: ${top}`); assert.ok(r.slice(90).every((x) => Math.abs(x) < 0.002), `вагон ${f} ещё качается через полторы секунды`);
    for (let i = 1; i < r.length; i++) assert.ok(Math.abs(r[i]! - r[i - 1]!) < 0.012, 'скачок между кадрами');
  }
});
test('волна идёт от паровоза к хвосту', () => {
  const when = [1, 2, 3].map((f) => { const j = new Jerk(); j.go(1); const r = run(j, f, 2); return r.indexOf(Math.max(...r)); }); assert.ok(when[0]! <= when[1]! && when[1]! < when[2]!, String(when));
});
test('остановка слабее и в другую сторону, вместе не больше 3°', () => {
  const j = new Jerk(); j.go(-0.55); const r = run(j, 2, 2), low = Math.min(...r) * 180 / Math.PI; assert.ok(low < -1 && low > -1.7, String(low));
  const k = new Jerk(); for (let i = 0; i < 5; i++) k.go(1); assert.ok(run(k, 1, 2).every((x) => Math.abs(x) <= MOST));
});
test('в покое ничего не движется', () => { const j = new Jerk(); j.go(1); run(j, 2, 8); assert.equal(j.tilt(2), 0); assert.equal(j.lag(2), 0); assert.equal(j.swing(2), 0); });
