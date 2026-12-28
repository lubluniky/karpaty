import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offered } from './offer.ts';

const all = JSON.parse(readFileSync(new URL('../../../data/recipes.json', import.meta.url), 'utf8')) as Record<string, { build?: string; near?: string; item?: string }>;
const bag = readFileSync(new URL('./bag.ts', import.meta.url), 'utf8');

test('в крафте нет построек, которые игра не умеет ставить', () => {
  const shown = Object.keys(all).filter((k) => offered(all[k]!)).sort();
  assert.deepEqual(shown, ['bandage', 'crank', 'crowbar', 'flare', 'nailgun', 'nails', 'plank', 'shutter']);
});
test('сумка спрашивает offered до того, как рисует рецепт', () => {
  assert.match(bag, /if \(!offered\(r\)\) continue;/);
});
