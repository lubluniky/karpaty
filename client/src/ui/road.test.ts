import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LISOVA, LIT } from '../world/lit.ts';
import { road } from './road.ts';

const read = (f: string): string => readFileSync(new URL(f, import.meta.url), 'utf8'), at = (s: number) => road(LISOVA - s)?.key ?? '';
test('станция там же, где в данных главы 1', () => { const stops = (JSON.parse(read('../../../data/chapters/ch1.json')) as { track: { stops: { id: string; s: number }[] } }).track.stops; assert.equal(stops.find((q) => q.id === 'lisova')?.s, LISOVA); });
test('«Вогні за поворотом» — только пока их не видно', () => {
  for (let s = LIT; s <= LISOVA + 5; s += 5) assert.equal(at(s), '', `огни видно, а строка висит: ${s} м`);
  for (let s = LIT - 299; s < LIT; s += 5) assert.equal(at(s), 'ui.go.turn', `${s} м`);
});
test('дальше поворота — сколько осталось', () => { assert.deepEqual(road(1440), { key: 'ui.go.km', n: '1,4' }); assert.deepEqual(road(980), { key: 'ui.go.m', n: '1000' }); assert.deepEqual(road(721), { key: 'ui.go.m', n: '700' }); });
test('строку в игре и огни в лесу ведут одни и те же метры', () => { assert.match(read('./hud.ts'), /road\(net\.state\.world\.next\)/); assert.match(read('../world/lisova.ts'), />= LIT\b/); });
