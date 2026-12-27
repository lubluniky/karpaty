import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bench, turned, winch } from './bench.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../data/${f}`, import.meta.url), 'utf8')), recipes = read('recipes.json');
const at = (bag: Record<string, number>, chapter = 2, mend = false) => bench({ count: (k) => bag[k] ?? 0, chapter, mend, nailgun: recipes.nailgun });

test('верстак главы 1 тот же: доски, если есть дерево, и ничего без него или когда досок уже на щит', () => {
  // Всё, что можно носить, кроме обломка и полного набора на гвоздомёт.
  for (const item of Object.keys(read('items.json'))) if (item !== 'crank_broken') for (const chapter of [1, 2]) for (const n of [1, 99]) {
    if (item !== 'wood') assert.equal(at({ [item]: n }, chapter), 'none', item);
    assert.equal(at({ [item]: n, wood: 3 }, chapter), item === 'plank' && n > 1 ? 'none' : 'plank', item);
  }
  assert.equal(at({ iron: 3, gear: 9, wood: 1 }), 'plank'); assert.equal(at({ iron: 99, gear: 1, wood: 1 }), 'plank');
  assert.equal(at({ iron: 99, gear: 99, wood: 1 }, 1), 'plank', 'в главе 1 гвоздомёта нет, сколько железа ни носи'); assert.equal(at({ iron: 99, gear: 99 }, 1), 'none');
});
test('обломок рукояти чинят, когда железо отложено; раньше срока он досок не загораживает', () => {
  assert.equal(at({ crank_broken: 1, wood: 5, iron: 9, gear: 9 }, 2, true), 'mend'); assert.equal(at({ crank_broken: 1, wood: 5 }), 'plank');
  assert.equal(at({ crank_broken: 1 }), 'mend', 'без дерева кнопка есть: сервер скажет, чего не хватает');
});
test('гвоздомёт: хватает железа и шестерён и своего ещё нет', () => { assert.equal(at({ iron: 4, gear: 2, wood: 5 }), 'nailgun'); assert.equal(at({ iron: 4, gear: 2, wood: 5, nailgun: 1 }), 'plank'); });
test('лебёдка: без рукояти осмотреть, с рукоятью крутить, поднята — молчит', () => {
  assert.equal(winch(0, 0), 'use'); assert.equal(winch(0, 1), 'crank'); assert.equal(winch(1, 0), 'crank'); assert.equal(winch((57 << 8) | 1, 0), 'crank'); assert.equal(turned((57 << 8) | 1), 57); assert.equal(winch((100 << 8) | 1, 1), 'none');
});
for (const l of ['uk', 'ru']) test(`слова к кнопкам: ${l}`, () => { const w = read(`i18n/${l}/act.json`); for (const k of ['mend', 'nailgun', 'plank', 'crank', 'fit', 'use']) assert.ok(w[`act.${k}`], k); });
