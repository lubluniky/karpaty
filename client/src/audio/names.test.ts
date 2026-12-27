import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import type { Bank } from './bank.ts';
import { NAMES } from './names.ts';

const root = new URL('../../../', import.meta.url), bank = JSON.parse(readFileSync(new URL('assets/audio/bank.json', root), 'utf8')) as Bank;
test('у каждого имени игры есть звук', () => { for (const [n, ls] of Object.entries(NAMES)) for (const [id] of ls) assert.ok(bank.sounds[id]?.v, `${n} → ${id}`); });
test('файлы банка на месте, клипы внутри файлов', () => {
  for (const f of Object.values(bank.files)) assert.ok(existsSync(new URL('assets/audio/' + f.url, root)), f.url);
  for (const [id, c] of Object.entries(bank.sounds)) { const sec = bank.files[c.f]!.sec; for (const [a, d] of c.v ?? []) assert.ok(a > bank.mark && a + d <= sec, id); if (c.loop) assert.ok(c.loop[0] > bank.mark && c.loop[1] < sec, id); }
});
test('все петли движка есть в банке', () => { for (const m of readFileSync(new URL('client/src/audio/index.ts', root), 'utf8').matchAll(/new Loop\('([^']+)'/g)) assert.ok(bank.sounds[m[1]!]?.loop || m[1] === 'amb.rain', m[1]); });
test('у каждой реплики главы есть запись', () => {
  const ls = (JSON.parse(readFileSync(new URL('data/voice.json', root), 'utf8')) as { lines: { id: string }[] }).lines; if (!Object.keys(bank.voice).length) return;
  // Главу с draft: true ещё озвучивают: её реплики пока идут только текстом.
  const draft = readdirSync(new URL('data/chapters', root)).filter((f) => f.endsWith('.json') && (JSON.parse(readFileSync(new URL('data/chapters/' + f, root), 'utf8')) as { draft?: boolean }).draft).map((f) => `scene.${f.slice(0, -5)}.`);
  for (const { id } of ls) { if (draft.some((d) => id.startsWith(d))) continue; const k = bank.voice[id] ? id : `${id}@0`; assert.ok(bank.voice[k] && existsSync(new URL(`assets/audio/voice/${k}.m4a`, root)), id); }
});
