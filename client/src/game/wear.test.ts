import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { wearOf } from './wear.ts';

test('щит: целый, побитый, почти сломанный — по износу', () => {
  assert.deepEqual([0, 0.2, 0.34, 0.35, 0.69, 0.7, 1].map(wearOf), [0, 0, 0, 1, 1, 2, 2]);
});
test('в модели щита есть все три вида и общие поперечины', () => {
  const b = readFileSync('assets/models/props/shutter.glb'), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name?: string; children?: number[] }[] }, by = (n: string) => j.nodes.filter((x) => x.name === n);
  for (const n of ['whole', 'broken', 'worn', 'lvl.33', 'lvl.67']) assert.equal(by(n).length, 1, n);
  const inside = new Set(by('whole')[0]!.children), loose = j.nodes.filter((x, i) => x.name === 'lvl.100' && !inside.has(i)); assert.equal(loose.length, 1, 'поперечины вне whole');
});
