import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const at = (p: string) => new URL(`../../../data/i18n/${p}`, import.meta.url);
/** Ключи верхнего уровня по порядку, с повторами: JSON.parse молча оставляет последний. */
const keys = (text: string): string[] => [...text.matchAll(/"((?:[^"\\]|\\.)*)"\s*(:?)/g)].filter((m) => m[2]).map((m) => m[1]!);
const files = readdirSync(at('uk')).filter((f) => f.endsWith('.json'));

test('в словарях нет повторов: второй ключ молча подменил бы первый', () => {
  assert.deepEqual(keys('{"a": "x: \\"b\\": 1", "a": "y"}'), ['a', 'a']);
  for (const lang of ['uk', 'ru']) { const seen = new Map<string, string>(), twice: string[] = []; for (const f of files) for (const k of keys(readFileSync(at(`${lang}/${f}`), 'utf8'))) { if (seen.has(k)) twice.push(`${k}: ${seen.get(k)} и ${f}`); seen.set(k, f); } assert.deepEqual(twice, [], lang); }
});
test('у украинского и русского одни и те же ключи', () => { for (const f of files) { const a = keys(readFileSync(at(`uk/${f}`), 'utf8')).sort(), b = keys(readFileSync(at(`ru/${f}`), 'utf8')).sort(); assert.deepEqual(a, b, f); } });
