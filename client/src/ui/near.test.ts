/** Сумка и карточка щита обещают не больше, чем примет сервер (act.go: nearBuild и give берут с 3 м, верстак — только в своём вагоне). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { NetEntity } from '../net/types.ts';
import { at, GIVE, gives } from './near.ts';

const body = (typeName: string, frame: number, wx: number, wz: number): NetEntity => ({ typeName, frame, wx, wz }) as unknown as NetEntity, me = body('hero', 3, 0, 0);
test('верстак: рядом и в своём вагоне', () => { const see = (frame: number, d: number): boolean => at(me, [body('chest', 3, 0, 0.5), body('workbench', frame, d, 0)], 'workbench'); assert.ok(see(3, 2)); assert.ok(!see(3, 2.8)); assert.ok(!see(2, 1), 'за стеной соседнего вагона'); assert.ok(!see(0, 1), 'с земли'); assert.ok(!at(undefined, [me], 'hero')); });
test('другу: запас на шаг, из вагона в вагон можно', () => { assert.ok(GIVE <= 3 - 0.16); assert.ok(gives(me, body('hero', 2, 2.5, 0))); assert.ok(!gives(me, body('hero', 3, 2.85, 0))); assert.ok(!gives(me, undefined)); });
test('сумка и карточка меряют этим, а не своим', () => { const src = (f: string): string => readFileSync(new URL(f, import.meta.url), 'utf8'); assert.match(src('./bag.ts'), /beside\(s\.entities\.get\(s\.me\)/); assert.match(src('./bag.ts'), /gives\(me/); assert.match(src('./aids.ts'), /e\.frame !== me\.frame/); });
