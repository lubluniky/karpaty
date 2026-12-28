import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import type { Bank } from './bank.ts';
import { ABILITY, BURST, CHOOSE, COOL, DENY, ECHO, HELD, HUM, NIGHT, PAIRS, groups, night, weak, type Beat } from './heroes.ts';

const root = new URL('../../../', import.meta.url), bank = JSON.parse(readFileSync(new URL('assets/audio/bank.json', root), 'utf8')) as Bank;
const WHO = [1, 2, 3, 4, 5, 6], NEW = /^(hero|pair|night|choose|h\d)$/, ids = (b: Beat[]): string[] => b.map((q) => q[0]), group = (id: string): string => bank.files[bank.sounds[id]!.f]!.group;
const ALWAYS = new Set(['core', 'train', 'bed', 'more', 'hero', 'pair', 'night']);
const span = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i), FX = [1, ...span(20, 28), ...span(30, 47), ...span(50, 57), 60, 61, 62, ...span(70, 78)];
/** Звук есть, лежит в памяти в этот миг и раскрыт заранее: редкие догружаются и опаздывают. */
function has(id: string, extra: string[], why: string, loop = false): void {
  const c = bank.sounds[id]; assert.ok(c, `${why}: нет звука ${id}`); assert.ok(loop ? c.loop : c.v?.length, `${why}: ${id} ${loop ? 'не петля' : 'без вариантов'}`);
  if (id !== 'lamp.flicker') assert.ok(!c.rare, `${why}: ${id} редкий, опоздает`); assert.ok(ALWAYS.has(group(id)) || extra.includes(group(id)), `${why}: ${id} лежит в группе ${group(id)}, её в этот миг нет в памяти`);
}
test('у каждой способности есть звук в двух и более вариантах, в своих руках и у напарника', () => {
  for (const w of WHO) { const a = ABILITY[w]!; for (const b of [a.own, a.mate, a.car ?? [], a.ground ?? []]) for (const id of ids(b)) has(id, [`h${w}`], `способность ${w}`); const own = ids(a.own).find((id) => group(id) === `h${w}`); assert.ok(own && bank.sounds[own]!.v!.length >= 2, `способность ${w}: один вариант`); has(HUM[w]!, [], `зов ${w}`, true); }
});
test('пятнадцать связок: каждая пара одна, у каждой свой ответ мира', () => {
  const seen = new Set<string>(), first = new Set<string>(); let n = 0;
  for (const a of WHO) for (const b of WHO) if (a < b) { const p = PAIRS[++n]!; assert.deepEqual([p.a, p.b], [a, b], `номер ${n}`); seen.add(p.key); const own = ids(p.beats).filter((id) => id.startsWith('pair.')); assert.ok(own.length, p.key); first.add(own[0]!); for (const id of ids(p.beats)) has(id, [`h${a}`, `h${b}`], p.key); }
  assert.equal(n, 15); assert.equal(seen.size, 15); assert.equal(first.size, 15, 'две связки звучат одинаково');
  for (const id of ids(BURST)) has(id, ['h1', 'h2'], 'burst'); for (const id of ids(ECHO)) has(id, ['h2', 'h3'], 'echo');
});
test('защита, пряжка, отказ, ночные вещи и экран выбора озвучены', () => {
  for (const k of [3, 5, 6, 12]) for (const id of ids(HELD[k]!)) has(id, [], `held ${k}`); for (const id of ids([COOL, ...DENY])) has(id, [], 'пряжка');
  for (const k of FX) for (const frame of [2, 3]) { const n = night(k, frame); assert.ok(n, `ночной ${k} молчит`); for (const id of ids(n.beats)) has(id, [], `ночной ${k}`); if (n.hold) has(n.hold, [], `ночной ${k}`, true); }
  assert.equal(night(29), undefined); assert.notDeepEqual(night(40, 2), night(40, 3)); assert.equal(Object.keys(NIGHT).length + 16, FX.length);
  const wait = NIGHT[32]!, hold = NIGHT[78]!, loud = (n: typeof wait): number => n.beats.reduce((s, b) => s + (b[1] ?? 1), 0); assert.ok(hold.every > wait.every && loud(hold) < loud(wait) * 0.6, 'схема под лучом звучит спокойнее'); for (const id of ids(hold.beats)) assert.ok(ids(wait.beats).includes(id), id);
  for (const [k, b] of Object.entries(CHOOSE)) for (const id of ids(b)) has(id, ['choose'], `выбор ${k}`); has('sleep', ['choose'], 'сон'); has('choose.room', ['choose'], 'гул', true); has('breath.heavy', [], 'одышка');
});
test('в памяти вещи только тех, кто едет', () => { assert.deepEqual(groups(2, 5, false), ['hero', 'pair', 'night', 'h2', 'h5']); assert.deepEqual(groups(0, 0, true), ['hero', 'pair', 'night', 'choose']); assert.deepEqual(groups(3, 3, false), ['hero', 'pair', 'night', 'h3']); });
test('слабость: Остап на бегу, Назар в вагоне, Орися на земле, у остальных ничего', () => {
  assert.ok(weak(1, false).up > 1 && weak(2, true).down < 1 && weak(5, false).down < 1); for (const [w, i] of [[2, false], [5, true], [3, true], [4, false], [6, false], [0, true]] as const) assert.deepEqual(weak(w, i), { up: 1, down: 1 });
});
test('новое весит не больше 1,2 МБ', () => { let n = 0; for (const f of Object.values(bank.files)) if (NEW.test(f.group)) n += statSync(new URL('assets/audio/' + f.url, root)).size; assert.ok(n > 0, 'новых файлов нет'); assert.ok(n <= 1.2e6, `${(n / 1e6).toFixed(2)} МБ`); });
test('ночные вещи в вагонах весят не больше 0,5 МБ', () => { let n = 0; for (const f of Object.values(bank.files)) if (f.group === 'night') n += statSync(new URL('assets/audio/' + f.url, root)).size; assert.ok(n > 0 && n <= 0.5e6, `${(n / 1e6).toFixed(2)} МБ`); });
