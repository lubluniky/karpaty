import test from 'node:test';
import assert from 'node:assert/strict';
import { Keep } from './keep.ts';

test('общее держится, пока нужно хоть одному; своё уходит с главой', () => {
  const train = new Keep(), one = new Keep(), four = new Keep();
  train.add('train'); one.add('train'); one.add('world'); one.add('world'); one.add('tank');
  one.free(); four.add('train'); four.add('world'); // глава 4 взяла world раньше уборки
  assert.deepEqual(['train', 'world', 'tank'].map((k) => Keep.has(k)), [true, true, false]);
  four.free(); assert.deepEqual(['train', 'world'].map((k) => Keep.has(k)), [true, false]);
});

test('место, которое догружается после ухода главы, ничего не удерживает', () => {
  const late = new Keep(); late.add('a'); late.free(); late.add('b'); late.free();
  assert.deepEqual(['a', 'b'].map((k) => Keep.has(k)), [false, false]);
});
