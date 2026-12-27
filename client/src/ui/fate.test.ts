import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fate, WHY } from './fate.ts';

test('чёрный экран называет, кто сбил; старый удар после подъёма не в счёт', () => {
  const f = new Fate(); assert.equal(f.key, `${WHY}foe`); f.struck('controller', false); assert.equal(f.key, `${WHY}controller`); f.struck('passenger', true); assert.equal(f.key, `${WHY}cold`); f.struck('passenger', false); assert.equal(f.key, `${WHY}foe`); f.struck('controller', false); f.up(); assert.equal(f.key, `${WHY}foe`);
});
test('у каждой причины есть слова на обоих языках', () => {
  const rules = readFileSync(new URL('../../../server/internal/rules/ch4.go', import.meta.url), 'utf8') + readFileSync(new URL('../../../server/internal/rules/empty.go', import.meta.url), 'utf8') + readFileSync(new URL('../../../server/internal/rules/switchman.go', import.meta.url), 'utf8');
  const named = [...rules.matchAll(/r\.blame\("(\w+)"\)/g)].map((m) => m[1]!); assert.deepEqual(named.sort(), ['caught', 'missed']);
  for (const lang of ['uk', 'ru']) { const w = JSON.parse(readFileSync(new URL(`../../../data/i18n/${lang}/ui.json`, import.meta.url), 'utf8')) as Record<string, string>; for (const k of ['foe', 'cold', 'controller', ...named]) assert.ok(w[WHY + k], `${lang}: ${k}`); }
});
