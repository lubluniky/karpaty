import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anyFree, cover, deed, HEROES, pairOf, seatedOrder, shapeOf, whoAt, type Frame } from './heroes.ts';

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

const F: Frame = { size: [1824, 840], people: Object.fromEntries([2, 5, 1, 3, 4, 6].map((id, i) => [id, { rect: [0, 0, 1, 1], face: [0, 0, 1, 1], zone: [0.08 + i * 0.14, 0.1, 0.14, 0.55] }])) as Frame['people'] };
test('палец находит того, кто под ним, и никого в проходе и у кнопок', () => {
  assert.deepEqual(seatedOrder(F), [2, 5, 1, 3, 4, 6]); assert.equal(whoAt(F, 0.1, 0.3), 2); assert.equal(whoAt(F, 0.9, 0.3), 6); assert.equal(whoAt(F, 0.02, 0.3), 0); assert.equal(whoAt(F, 0.5, 0.8), 0);
});
test('кадр закрывает экран целиком, лица по краям не срезаны', () => {
  for (const [w, h] of [[912, 420], [1194, 834], [1440, 900], [1920, 1080], [912, 360], [1024, 768]] as const) {
    const s = shapeOf(w, h), size: [number, number] = s === 'wide' ? [1824, 840] : [2388, 1668], c = cover(w, h, size);
    assert.ok(c.x <= 0.01 && c.y <= 0.01 && c.x + c.w >= w - 0.01 && c.y + c.h >= h - 0.01, `${w}×${h}`);
    assert.ok(c.x + 0.09 * c.w >= 0.02 * w && c.y + 0.14 * c.h >= 0 && c.y + 0.46 * c.h < 0.55 * h, `${w}×${h}: лица в кадре`);
  }
});
test('что делает кнопка: взять, отпустить, занято', () => { assert.equal(deed(0, 2, 3), ''); assert.equal(deed(2, 2, 3), 'free'); assert.equal(deed(3, 2, 3), 'busy'); assert.equal(deed(4, 2, 3), 'take'); });
test('без вопросов берут просимого, потом своё место, потом свободного; отказ не повторяют', () => {
  const no = new Set<number>(); assert.equal(anyFree(5, 0, 0, no), 5); assert.equal(anyFree(5, 0, 5, no), 3); assert.equal(anyFree(0, 1, 1, no), 2); no.add(2); assert.equal(anyFree(0, 1, 1, no), 3); assert.equal(anyFree(0, 0, 3, no), 1);
});
