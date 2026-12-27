import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { troupe } from './troupe.ts';

const read = (f: string): string => { const u = new URL(`../../../${f}`, import.meta.url); return existsSync(u) ? readFileSync(u, 'utf8') : ''; };
const props = JSON.parse(read('data/props.json')) as Record<string, { chapter?: number }>, monsters = JSON.parse(read('data/monsters.json')) as Record<string, { chapter?: number }>;

test('каждая вещь из файлов главы есть на её репетиции', () => {
  for (const n of [1, 2, 3, 4, 5]) {
    const all = read(`data/chapters/ch${n}.json`) + read(`assets/world/ch${n}.json`), got = new Set(troupe(props, n));
    assert.deepEqual(Object.keys(props).filter((k) => new RegExp(`"type": ?"${k}"`).test(all) && !got.has(k)), [], `глава ${n}`);
  }
});
test('Контролёр выходит в третьей и в пятой, безбилетник — везде', () => {
  if (monsters.controller?.chapter === 3) assert.deepEqual([1, 2, 3, 4, 5].filter((n) => troupe(monsters, n).includes('controller')), [3, 5]);
  for (const n of [1, 2, 3, 4, 5]) assert.ok(troupe(monsters, n).includes('passenger'));
});
