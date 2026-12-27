import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Blind, PRESS } from './blind.ts';

const rig = (usual = 17) => {
  let t = 1000; const log: string[] = [], due: [number, () => void][] = [];
  const b = new Blind({ show: (k) => log.push(`экран ${k}`), tell: (n) => log.push(`хост ${n}`), usual: () => usual, now: () => t, later: (f, ms) => due.push([t + ms, f]) });
  const run = (ms: number, gap: number) => { const end = t + ms; while (t < end) { t += gap; for (const d of due.splice(0)) if (d[0] <= t) d[1](); else due.push(d); b.frame(); } };
  return { b, log, run };
};
test('экран сразу, а уходит не с картой, а с ровными кадрами', () => {
  const { b, log, run } = rig(); b.lose(); assert.deepEqual(log, ['экран 1', 'хост 2']);
  run(4000, 16); b.regain(); run(8000, 400); assert.equal(b.on, true, 'рывки ещё идут'); run(900, 16); assert.equal(b.on, true); run(300, 16); assert.deepEqual(log, ['экран 1', 'хост 2', 'хост 3', 'экран 0']);
});
test('не вернулось за 15 секунд: кнопка, вернулось позже — уходит сам', () => {
  const { b, log, run } = rig(); b.lose(); run(PRESS - 100, 16); assert.equal(log.includes('экран 2'), false); run(300, 16); assert.equal(log.at(-1), 'экран 2'); b.regain(); run(1500, 16); assert.equal(log.at(-1), 'экран 0');
});
test('кнопка от прошлой потери в новой не всплывает раньше времени', () => {
  const { b, log, run } = rig(); b.lose(); run(500, 16); b.regain(); run(1500, 16); b.lose(); run(PRESS - 1000, 16); assert.equal(log.includes('экран 2'), false);
});
test('медленный планшет: его обычный кадр не рывок', () => { const { b, run } = rig(90); b.lose(); b.regain(); run(1600, 200); assert.equal(b.on, false); });
test('рывкам нет конца: полминуты после возврата, и играем', () => { const { b, run } = rig(); b.lose(); b.regain(); run(29e3, 300); assert.equal(b.on, true); run(2000, 300); assert.equal(b.on, false); });
test('потеряли второй раз, пока ждали; связь поднялась заново', () => {
  const { b, log, run } = rig(); b.again(); assert.equal(log.length, 0); b.lose(); b.regain(); run(500, 16); b.lose(); run(3000, 16); assert.equal(b.on, true); assert.equal(log.length, 2); b.again(); assert.equal(log.at(-1), 'хост 2'); b.regain(); run(1500, 16); assert.equal(b.on, false);
});
