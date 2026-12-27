import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

// Сервер и столкновения знают вещь по файлу мира, а нарисовать её могли забыть: игрок упирается в пустоту и собирает снег. Каждый тип, который трогают, кто-то рисует.
const root = new URL('../../../', import.meta.url), read = (f: string): string => readFileSync(new URL(f, root), 'utf8');
const flora = read('client/src/world/flora/index.ts'), things = read('client/src/world/things.ts');
const plants = new Set([...flora.matchAll(/^\s+add\('(\w+)'/gm)].map((m) => m[1]!)), alias = new Map([.../const ALIAS[^{]*\{(.*)\}/.exec(flora)![1]!.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1]!, m[2]!]));
const models = new Map([...things.matchAll(/(\w+): \{ models: \[([^\]]+)\]/g)].map((m) => [m[1]!, [...m[2]!.matchAll(/'([^']+)'/g)].map((q) => q[1]!)]));

test('списки разобраны', () => { assert.ok(plants.has('spruce') && alias.get('deadwood') === 'spruce' && models.get('suitcase')?.length === 4); });
for (const f of readdirSync(new URL('assets/world/', root)).filter((x) => /^ch\d+\.json$/.test(x)).sort()) test(`${f}: всё, что можно взять, нарисовано`, () => {
  const types = (JSON.parse(read(`assets/world/${f}`)) as { objectTypes: string[] }).objectTypes, objects = JSON.parse(read('data/objects.json')) as Record<string, unknown>;
  assert.deepEqual(types.filter((t) => t in objects && !plants.has(alias.get(t) ?? t) && !models.has(t)), []);
});
test('у каждой вещи есть модель', () => { for (const [k, l] of models) for (const n of l) for (const e of ['glb', 'json']) assert.ok(existsSync(new URL(`assets/models/props/${n}.${e}`, root)), `${k}: ${n}.${e}`); });
