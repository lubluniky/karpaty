import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HEROES, pairOf } from './heroes.ts';

test('номер пары: все пятнадцать по порядку, порядок двоих не важен', () => {
  let n = 0; for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) { n++; assert.equal(pairOf(a, b), n); assert.equal(pairOf(b, a), n); }
  assert.equal(n, 15); for (const [a, b] of [[0, 3], [3, 0], [2, 2], [7, 1]] as const) assert.equal(pairOf(a, b), 0);
});
test('у шестерых и у пятнадцати пар есть все слова', () => {
  for (const l of ['uk', 'ru']) {
    const w = JSON.parse(readFileSync(new URL(`../../../data/i18n/${l}/heroes.json`, import.meta.url), 'utf8')) as Record<string, string>;
    for (const k of HEROES.slice(1)) for (const f of ['name', 'trade', 'why', 'skill', 'does', 'gift', 'need']) assert.ok(w[`hero.${k}.${f}`]?.trim(), `${l} hero.${k}.${f}`);
    for (let i = 1; i <= 15; i++) for (const f of ['name', 'both']) assert.ok(w[`pair.${i}.${f}`]?.trim(), `${l} pair.${i}.${f}`);
  }
});
