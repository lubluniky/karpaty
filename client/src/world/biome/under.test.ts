import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWorld, railAt, type RailPose } from '../data.ts';
import { under } from './under.ts';

const at = (p: string) => new URL(`../../../../${p}`, import.meta.url), json = (p: string) => JSON.parse(readFileSync(at(p), 'utf8'));
test('глава 3: под горой каменный пол, до портала лес', () => {
  const bin = readFileSync(at('assets/world/ch3.bin')), d = parseWorld(json('assets/world/ch3.json'), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer), stone = under(d, json('data/biomes/ch3.json'));
  const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, on = (s: number) => { railAt(d.rail, s, p); return stone(p.x, p.z); };
  assert.equal(on(200), false); for (const s of [260, 700, 990, 1500, 1740]) assert.equal(on(s), true, `путь ${s}`); assert.equal(on(1800), false);
  for (const n of ['mirror', 'lamp', 'place3']) assert.equal(stone(d.points[n]!.x, d.points[n]!.z), true, n);
});
