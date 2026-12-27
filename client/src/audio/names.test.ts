import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import type { Bank } from './bank.ts';
import { NAMES } from './names.ts';

const root = new URL('../../../', import.meta.url), bank = JSON.parse(readFileSync(new URL('assets/audio/bank.json', root), 'utf8')) as Bank;
test('у каждого имени игры есть звук', () => { for (const [n, ls] of Object.entries(NAMES)) for (const [id] of ls) assert.ok(bank.sounds[id]?.v, `${n} → ${id}`); });
test('файлы банка на месте, клипы внутри файлов', () => {
  for (const f of Object.values(bank.files)) assert.ok(existsSync(new URL('assets/audio/' + f.url, root)), f.url);
  for (const [id, c] of Object.entries(bank.sounds)) { const sec = bank.files[c.f]!.sec; for (const [i, [a, d]] of (c.v ?? []).entries()) assert.ok(a > bank.mark && a + d <= (c.rare ? bank.files[`${id}.${i}`]!.sec : sec), id); if (c.loop) assert.ok(c.loop[0] > bank.mark && c.loop[1] < sec, id); }
});
test('все петли движка есть в банке', () => { for (const m of readFileSync(new URL('client/src/audio/index.ts', root), 'utf8').matchAll(/new Loop\('([^']+)'/g)) assert.ok(bank.sounds[m[1]!]?.loop || m[1] === 'amb.rain', m[1]); });
// Глава N проверяется строго с первой своей записи: пока её не озвучили совсем, тексты можно сливать без звука.
test('у каждой реплики озвученной главы есть запись', t => {
  const ls = (JSON.parse(readFileSync(new URL('data/voice.json', root), 'utf8')) as { lines: { id: string }[] }).lines; if (!Object.keys(bank.voice).length) return;
  const ch = (id: string) => /^scene\.(ch\d+)\./.exec(id)?.[1], have = new Set(Object.keys(bank.voice).map(ch)), wait = ls.filter(l => !have.has(ch(l.id)));
  if (wait.length) t.diagnostic(`ждут озвучки: ${wait.length} (${[...new Set(wait.map(l => ch(l.id)))].join(', ')})`);
  // Новый текст едет в main раньше записи: он вписан в wait.json, в игре идёт субтитрами. Записали — строку из списка убрать.
  const later = new Set(JSON.parse(readFileSync(new URL('wait.json', import.meta.url), 'utf8')) as string[]), ok = (id: string) => bank.voice[id] || bank.voice[`${id}@0`];
  const soon = ls.filter(l => later.has(l.id) && !ok(l.id)); if (soon.length) t.diagnostic(`без голоса, только субтитры: ${soon.length}`);
  for (const { id } of ls) { if (!have.has(ch(id)) || (later.has(id) && !ok(id))) continue; const k = bank.voice[id] ? id : `${id}@0`; assert.ok(bank.voice[k] && existsSync(new URL(`assets/audio/voice/${k}.m4a`, root)), id); }
});
