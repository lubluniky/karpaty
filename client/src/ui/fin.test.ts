import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finTop } from './fin.ts';

test('страница итогов: главы 1–4 кончаются в 03:33, последняя в 03:34', () => {
  for (const lang of ['uk', 'ru']) {
    const w = JSON.parse(readFileSync(new URL(`../../../data/i18n/${lang}/ui.json`, import.meta.url), 'utf8')) as Record<string, string>, t = (k: string): string => w[k] ?? `нет ${k}`;
    for (const c of [1, 2, 3, 4]) assert.equal(finTop(c, t), `${w[`ui.fin.end.${c}`]} · 03:33`, `${lang} ${c}`); assert.equal(finTop(5, t), '03:34', lang);
  }
});
