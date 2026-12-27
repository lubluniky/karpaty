/** Страховка картинки без браузера: чем лечит, в каком порядке и не чаще ли раза в десять секунд. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Net } from '../net/types.ts';
import { Guard, type Body } from './guard.ts';

function rig(over: Partial<Body> = {}) {
  const log: string[] = [], said: string[] = [], box = new Map<string, string>(); let t = 100;
  const body = { world: {}, placed: true, astray: false, falls: 0, mend: () => { log.push(`место ${t}`); return true; }, ...over } as { -readonly [K in keyof Body]: Body[K] };
  const net = { state: { link: 'open', me: 1, entities: new Map([[1, {}]]) }, renew: () => log.push(`вход ${t}`) } as unknown as Net, e = { lost: false, torn: 0 };
  const g = new Guard(body, net, { reload: () => log.push(`страница ${t}`), now: () => t, store: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } } });
  const run = (sec: number) => { const warn = console.warn; console.warn = (m: string) => { said.push(m); }; try { for (let i = 0; i < sec * 10; i++) { t = Math.round(t * 10 + 1) / 10; g.update(0.1, e); } } finally { console.warn = warn; } };
  const stall = (sec: number) => { t += sec; };
  return { body, net, e, log, said, run, stall };
}

test('здоровую игру не трогает', () => { const r = rig(); r.run(60); assert.deepEqual(r.log, []); });
test('герой не число: сразу на место, причина в консоли', () => {
  const r = rig({ mend() { r.log.push('место'); r.body.astray = false; return true; } }); r.body.astray = true; r.run(1);
  assert.deepEqual(r.log, ['место']); assert.deepEqual(r.said, ['картинка сломалась: место героя — не число, возвращаю на место']);
});
test('вторая поломка раньше десяти секунд ждёт', () => {
  let n = 0; const r = rig({ mend() { n++; r.body.astray = false; return true; } });
  r.body.astray = true; r.run(1); r.body.astray = true; r.run(8.5); assert.equal(n, 1); r.run(2); assert.equal(n + r.log.length, 2);
});
test('не помогает: место, вход, страница, и страница не по кругу', () => {
  const r = rig(); r.body.astray = true; r.run(25);
  assert.deepEqual(r.log.map((s) => s.split(' ')[0]), ['место', 'вход', 'страница']); assert.ok(Number(r.log[2]!.split(' ')[1]) - Number(r.log[0]!.split(' ')[1]) >= 20);
});
test('другая беда лечится сначала простым, а не продолжает прошлую', () => {
  const r = rig({ mend() { r.log.push('место'); r.body.astray = false; return true; } }); r.body.astray = true; r.run(11); r.body.placed = false; r.run(4); assert.deepEqual(r.log, ['место', 'место']);
});
test('герой без места: две с половиной секунды терпим, потом чиним', () => {
  const r = rig(); r.body.placed = false; r.run(2); assert.equal(r.log.length, 0); r.run(1); assert.equal(r.log.length, 1);
});
test('без здорового места входит заново', () => { const r = rig({ mend: () => false }); r.body.placed = false; r.run(4); assert.match(r.log[0]!, /^вход/); });
test('вошли, а себя в мире нет: двенадцать секунд терпим, входим заново, потом ещё раз, потом страница', () => {
  const r = rig({ placed: false }); r.net.state.entities.clear(); r.run(11.5); assert.deepEqual(r.log, []); r.run(1); assert.match(r.log[0]!, /^вход/); assert.equal(r.log.length, 1);
  r.run(26); assert.deepEqual(r.log.map((s) => s.split(' ')[0]), ['вход', 'вход', 'страница']);
});
test('поток занят двадцать секунд: письма ещё в очереди, заново не входим', () => {
  const r = rig({ placed: false }); r.net.state.entities.clear(); r.run(1); r.stall(20); r.run(1); assert.deepEqual(r.log, []); r.net.state.entities.set(1, {} as never); r.body.placed = true; r.run(30); assert.deepEqual(r.log, []);
});
test('каждый кадр по две с половиной секунды: лечим всё равно', () => {
  const r = rig({ placed: false }); r.net.state.entities.clear(); for (let i = 0; i < 9; i++) { r.stall(2.4); r.run(0.1); } assert.deepEqual(r.log, []); for (let i = 0; i < 5; i++) { r.stall(2.4); r.run(0.1); } assert.match(r.log[0] ?? '', /^вход/);
});
test('один упавший кадр не повод, шесть подряд повод', () => { const r = rig(); r.body.falls = 1; r.run(5); assert.equal(r.log.length, 0); r.body.falls = 6; r.run(1); assert.equal(r.log.length, 1); });
test('нет связи или мира — это загрузка, а не поломка', () => { const r = rig(); r.body.placed = false; r.net.state.link = 'lost'; r.run(20); r.net.state.link = 'open'; r.body.world = null; r.run(20); assert.deepEqual(r.log, []); });
test('видеокарта не вернулась: страница', () => { const r = rig(); r.e.lost = true; r.run(20); assert.equal(r.log.length, 0); r.run(6); assert.match(r.log[0]!, /^страница/); });
test('две потери карты без кадров между ними не складываются в одну', () => { const r = rig(); r.e.lost = true; r.run(1); r.stall(30); r.run(20); assert.deepEqual(r.log, []); r.run(6); assert.match(r.log[0]!, /^страница/); });
