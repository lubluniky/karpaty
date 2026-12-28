import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Object3D, Vector3, Vector4 } from 'three';
import { What, newEvent } from '../net/proto.gen.ts';
import type { Seen } from './beings.ts';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Night } = await import('./night.ts');

/** Поезд понарошку: вещи лежат где в data/train.json, стекло, звук и подписи записывают, что им велели. */
function stage() {
  let back = false, mate: Seen | null = null;
  const log: string[] = [], said: [number, number | undefined][] = [], offers: Record<number, [number, number, boolean]> = {}, list: Seen[] = [], groups = [0, 1, 2, 3].map(() => new Object3D());
  const marks = Array.from({ length: 4 }, () => ({ at: new Vector3(), r: 0, glow: new Vector4(), shake: new Vector3() })), lampKs: ((v: Seen) => number)[] = [], eyes = { pos: new Vector3(0, 2.6, 0), dir: new Vector3(0, 0, -1), shake: () => log.push('shake') };
  const saloon = { lurk: (id: string, k: number) => log.push(`lurk ${id} ${k < 0 ? 'ушёл' : 'тут'}`) }, me = { id: 1, frame: 2, x: 0, y: 1, z: 0, yaw: 0, state: 0, fx: 0 };
  const roll = { groups, saloons: new Map([[2, saloon]]), sills: () => [{ id: 'l1', x: -1.2, y: 2.2, z: 0.7 }], wipe: (_f: number, id: string, k: number) => log.push(`wipe ${id} ${k === 0 ? 'дочиста' : 'слегка'}`), breath: () => log.push('breath'), palm: () => log.push('palm'), shiver: () => log.push('shiver'), view: { setDoor: (_f: number, id: string, k: number) => log.push(`door ${id} ${k}`) }, frost: (_f: number, k: number, _n: boolean, id: string) => log.push(`frost ${id} ${k}`) };
  const night = new Night({ marks } as never, { createProp: () => ({ root: new Object3D() }), fx: { burst: (k: string) => log.push(k) } } as never, { night: (fx: number, _p: unknown, _f: number, id?: number) => said.push([fx, id]) } as never, { list, lampKs, get mate() { return mate; } } as never, roll as never, eyes as never, { state: { me: 1, entities: new Map([[1, me]]) } } as never, { offer: (i: number, x: number, _y: number, up: number, hot: boolean) => { offers[i] = [up, x, hot]; } });
  const put = (id: number, name: string, frame: number, x: number, y: number, z: number, fx: number): Seen => { const v = { id, name, x, y, z, d2: x * x + z * z, age: 9, e: { id, frame, x, y, z, fx, state: 0, yaw: 0 } } as unknown as Seen; list.push(v); return v; };
  const run = (sec: number, open = true): void => { for (let t = 0; t < sec; t += 1 / 30) night.update(1 / 30, open, (p) => ({ x: p.x, y: p.y, edge: back })); };
  return { edge: (v: boolean) => { back = v; }, friend: (x: number, z: number, yaw: number, state: number) => { mate = { e: { frame: 0, x, z, yaw, state } } as unknown as Seen; }, night, log, said, offers, marks, lampKs, put, run, groups, me, eyes, list, lit: () => marks.filter((m) => m.r > 0).length, box: (f: number) => groups[f]!.children.find((o) => o.name === 'сундук')! };
}
const FX: [string, number, number[]][] = [['sign', 0, [20]], ['chest', 2, [21, 41, 71]], ['chest', 3, [22, 46, 76]], ['window', 2, [23, 24, 25, 31, 35, 39, 61]], ['lamp', 3, [26, 27, 30, 37, 60]], ['scheme', 2, [32, 51, 78]], ['door', 2, [34]], ['guard_keys', 0, [36, 39]], ['bench', 2, [38, 53, 62]], ['firebox', 1, [50]], ['clock', 2, [56]]];

test('признак исчез: вещь снова прежняя, на ней нет ни отсвета, ни дрожи, ни пара', () => {
  for (const [name, frame, all] of FX) for (const fx of all) {
    const s = stage(), win = name === 'window', v = s.put(7, name, frame, win ? -1.2 : 0.7, 1.4, win ? 0.7 : -3.8, 0); s.run(1); assert.equal(s.said.length + s.log.length + s.lit(), 0, `${name} ${fx}: до события тихо`);
    v.e.fx = fx; s.run(3); const seen = s.lit() + s.log.length + (Math.abs(s.lampKs[0]!(v) - 1) > 0.05 ? 1 : 0); assert.ok(seen > 0 || fx === 27, `${name} ${fx}: признак виден`); v.e.fx = 0; s.run(1); s.log.length = 0; s.run(1);
    assert.deepEqual([s.lit(), s.log.length, s.lampKs[0]!(v)], [0, 0, 1], `${name} ${fx}: вернулась`); if (fx < 50 || fx > 57) assert.deepEqual(s.said.at(-1), [0, 7], `${name} ${fx}: замолчала`); else assert.equal(s.said.length, 0);
  }
});
test('окно после признака протёрто, фигура ушла, иней снят', () => { for (const [fx, word] of [[23, 'wipe l1 дочиста'], [31, 'lurk l1 ушёл'], [61, 'frost l1 0']] as const) { const s = stage(), v = s.put(7, 'window', 2, -1.2, 2.2, 0.7, fx); s.run(2); v.e.fx = 0; s.run(1); assert.ok(s.log.includes(word), `${fx}: ${word}`); } });
test('сквозняк: дверь мотает, потом она стоит так, как велел сервер', () => { for (const st of [2, 0]) { const s = stage(), v = s.put(7, 'door', 2, 0, 2.1, 4.3, 34); v.e.state = 2; s.run(3); assert.ok(new Set(s.log).size > 20, 'качается'); v.e.state = st; v.e.fx = 0; s.run(0.1); assert.match(s.log.at(-1)!, st ? / 1$/ : / 0$/); const n = s.log.length; s.run(1); assert.equal(s.log.length, n, 'больше не трогаем'); } });
test('вещь пропала вместе с признаком: место свободно, звук снят', () => { const s = stage(); s.put(7, 'bench', 2, 0.7, 1.5, -1.4, 38); s.run(1); s.list.length = 0; s.run(0.1); assert.equal(s.lit(), 0); assert.deepEqual(s.said.at(-1), [0, 7]); });
test('загрузка посреди события: вид сразу полный, удар не повторяется', () => {
  const s = stage(); s.put(7, 'window', 2, -1.2, 2.2, 0.7, 25); s.put(8, 'chest', 2, 0.7, 1.35, -3.8, 41); s.put(9, 'firebox', 1, 0, 1.6, -1, 50); s.run(0.05); assert.deepEqual(s.said, [[41, 8]]); assert.ok(!s.log.includes('dust') && !s.log.includes('shake')); assert.equal(s.lit(), 2); assert.ok(s.marks[0]!.glow.x > 0.5, 'без разгорания');
  s.night.forget(); s.run(1); assert.equal(s.said.length, 1, 'смена главы не повторяет');
});
test('обрыв связи посреди события: вернулись — признак тот же, звук один', () => { const s = stage(); s.put(8, 'chest', 2, 0.7, 1.35, -3.8, 41); s.run(2); s.run(1, false); s.run(2); assert.deepEqual(s.said, [[41, 8]]); assert.equal(s.lit(), 1); });
test('сундук раскрыт, пока есть что предложить, и закрыт потом', () => {
  const s = stage(); s.eyes.pos.z = s.me.z = -2; const v = s.put(8, 'chest', 2, 0.7, 1.35, -3.8, 0), look = (): boolean[] => s.box(2).children.map((o) => o.visible); s.run(1); assert.deepEqual(look(), [true, false]);
  for (const fx of [41, 71, 41]) { v.e.fx = fx; s.run(1); assert.deepEqual(look(), [false, true]); assert.deepEqual([s.offers[0]![0], s.offers[0]![2]], [41, fx === 71]); } v.e.fx = 0; s.run(0.1); assert.deepEqual(look(), [true, false]); assert.equal(s.offers[0]![0], 0);
});
test('обмен: от смены 32 и 78 лишней искры нет, голос свой у каждого', () => {
  const s = stage(), v = s.put(7, 'look', 0, 0.7, 1.4, -3.8, 32); s.run(3); s.log.length = 0; for (const fx of [78, 32, 78]) { v.e.fx = fx; s.run(0.1); } assert.deepEqual(s.log, []); assert.deepEqual(s.said.map((q) => q[0]), [32, 78, 32, 78]); s.run(5); assert.equal(s.log.filter((k) => k === 'tick').length, 1);
});
test('подпись одна и только у самого сундука: тот же вагон, рядом, в кадре, не с площадки', () => {
  const s = stage(), at = (frame: number, z: number, look = -1): number[] => { Object.assign(s.me, { frame, x: 0, z }); s.eyes.pos.set(0, 2.6, z); s.eyes.dir.set(0, 0, look); s.run(0.1); return [s.offers[0]?.[0] ?? 0, s.offers[1]?.[0] ?? 0]; };
  s.put(7, 'scheme', 2, -0.7, 2.4, 4.2, 51); s.put(8, 'chest', 2, 0.7, 1.35, -3.8, 41); s.put(9, 'chest', 3, -0.75, 1.35, -3.8, 44); // два предложения и след третьего, взятого раньше
  assert.deepEqual(at(2, -2), [41, 0], 'салон, у сундука'); assert.deepEqual(at(3, -2), [0, 44], 'мастерская, у сундука'); assert.deepEqual(at(2, 1), [0, 0], 'другой конец салона'); assert.deepEqual(at(2, -4.8), [0, 0], 'площадка за дверью'); assert.deepEqual(at(1, -2), [0, 0], 'кабина'); assert.deepEqual(at(0, -2), [0, 0], 'улица');
  assert.deepEqual(at(2, -2), [41, 0]); s.edge(true); assert.deepEqual(at(2, -2), [0, 0], 'за спиной'); s.edge(false);
  assert.deepEqual(at(2, -1.1), [41, 0], 'рядом'); const seen = [-1.02, -0.98, -1.02, -0.98].map((z) => at(2, z)[0]); assert.equal(new Set(seen).size, 1, 'у границы не мигает');
});
test('установка звучит только по названию, успех — по щелчку и двум подсказкам', () => {
  const s = stage(); s.put(7, 'lamp', 3, 0, 3, 2, 30); s.run(3); s.said.length = 0; const say = (what: number, key: string, src = 0): void => { const e = newEvent(); e.what = what; e.key = key; e.src = src; s.night.event(e); };
  say(What.toast, 'hint.night_chests'); say(What.bang, '', 7); say(What.click, '', 99); assert.equal(s.said.length, 0); say(What.click, '', 7); say(What.toast, 'hint.night_glass'); say(What.toast, 'night.up43.name'); assert.deepEqual(s.said.map((q) => q[0]), [1, 1, 53]);
});
test('щелчок успеха пришёл сразу после того, как число сняли: успех звучит, а через секунду уже нет', () => {
  const click = (s: ReturnType<typeof stage>): void => { const e = newEvent(); e.what = What.click; e.src = 7; s.night.event(e); }, s = stage(), v = s.put(7, 'window', 2, -1.2, 2.2, 0.7, 35); s.run(2); v.e.fx = 0; s.run(0.05); s.said.length = 0; click(s); click(s); assert.deepEqual(s.said, [[1, 7]]);
  v.e.fx = 35; s.run(1); v.e.fx = 0; s.run(1); s.said.length = 0; click(s); assert.equal(s.said.length, 0);
});
test('вторая лампа звенит через полпериода после первой', () => { const s = stage(); s.put(7, 'lamp', 1, 0, 3, -2, 30); s.put(8, 'lamp', 3, 0, 3, 2, 30); s.run(1); assert.deepEqual(s.said, [[30, 7]]); s.run(0.4); assert.deepEqual(s.said, [[30, 7], [30, 8]]); });
test('живое событие важнее следов: следов пять, а место для события есть', () => { const s = stage(); for (let i = 0; i < 5; i++) s.put(10 + i, 'clock', 2, 0, 3, i * 0.1, 56); s.put(7, 'chest', 2, 0.7, 1.35, -3.8, 41); s.run(1); assert.equal(s.lit(), 4); assert.ok(s.marks.some((m) => Math.abs(m.at.z + 3.8) < 0.01)); });
test('табличка отвечает на луч: один её греет, два зажигают и трясут, с какой стороны ни свети', () => {
  for (const side of [1, -1]) { const s = stage(); Object.assign(s.me, { frame: 0, x: 0, z: 0 }); s.eyes.pos.set(0, 1.6, 0); s.eyes.dir.set(0, 0, side); s.put(7, 'sign', 0, 0, 1.6, 3 * side, 20); const m = s.marks[0]!;
    const look = () => { let k = 0, warm = 0, shake = 0; for (let i = 0; i < 78; i++) { s.run(0.03); k += m.glow.x + m.glow.y + m.glow.z; warm += m.glow.x / m.glow.z; shake += Math.abs(m.shake.x); } return { k: k / 78, warm: warm / 78, shake: shake / 78 }; }; // полный период мигания
    s.run(1); const none = look(); s.me.state = 1; s.run(1); const one = look(); s.friend(0.5, 0, side > 0 ? 0 : Math.PI, 1); s.run(1); const two = look();
    assert.ok(none.warm < 1.1 && one.warm > 3, `цвет: ${none.warm.toFixed(2)} → ${one.warm.toFixed(2)}`); assert.ok(one.k > none.k * 1.3 && two.k > one.k * 1.8, `яркость ${[none, one, two].map((q) => q.k.toFixed(2))}`); assert.ok(two.shake > one.shake * 1.5, 'дрожит под двумя');
    s.me.state = 0; s.friend(0.5, 0, side > 0 ? 0 : Math.PI, 0); s.run(1.5); assert.ok(Math.abs(look().warm - none.warm) < 0.05, 'лучи увели: снова холодная'); }
});
const word = (s: ReturnType<typeof stage>, key: string): void => { const e = newEvent(); e.what = What.toast; e.key = key; s.night.event(e); };
test('встреча 13 не вышла: её лампа темна 4–6 с и разгорается, соседняя горит, порядок слов и признака любой', () => {
  for (const first of ['слова', 'признак']) { const s = stage(), v = s.put(82, 'lamp', 2, 0, 3.2, 2, 26), w = s.put(83, 'lamp', 2, 0, 3.2, -2, 0), k = (): number => s.lampKs[0]!(v); s.run(3); if (first === 'слова') word(s, 'hint.night_relay_miss'); v.e.fx = 0; if (first !== 'слова') { s.run(0.1); word(s, 'hint.night_relay_miss'); }
    let dark = 0; for (let i = 0; i < 300; i++) { s.run(1 / 30); if (k() < 0.02) dark++; assert.equal(s.lampKs[0]!(w), 1); } assert.ok(dark / 30 >= 4 && dark / 30 <= 6, `${first}: темно ${dark / 30} с`); assert.equal(k(), 1, 'снова горит'); }
});
test('темнота только у 13 и только после неудачи', () => {
  for (const [fx, key] of [[60, 'hint.night_relay_miss'], [26, 'hint.night_relay_ok'], [26, '']] as const) { const s = stage(), v = s.put(82, 'lamp', 2, 0, 3.2, 2, fx); s.run(3); if (key) word(s, key); v.e.fx = 0; s.run(0.1); assert.equal(s.lampKs[0]!(v), 1, `${fx} ${key}`); }
  const s = stage(), v = s.put(82, 'lamp', 2, 0, 3.2, 2, 26); s.run(3); v.e.fx = 27; s.run(0.4); assert.equal(s.lampKs[0]!(v), 1, 'успех: сразу ровно'); v.e.fx = 0; s.run(1); word(s, 'hint.night_relay_miss'); assert.equal(s.lampKs[0]!(v), 1, 'слова о другой встрече');
  const a = stage(), b = a.put(82, 'lamp', 2, 0, 3.2, 2, 26); a.run(3); b.e.fx = 0; word(a, 'hint.night_relay_miss'); a.run(1); assert.equal(a.lampKs[0]!(b), 0); a.night.forget(); assert.equal(a.lampKs[0]!(b), 1, 'новая глава начинает со светом');
});
