import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRIP, SWING, swing } from './swing.ts';

test('дверь идёт плавно, ручка поворачивается раньше полотна', () => {
  assert.ok(SWING >= 0.4 && SWING <= 0.6);
  assert.deepEqual([swing(0, false).leaf, swing(SWING, false).leaf, swing(0, true).leaf, swing(SWING, true).leaf], [0, 1, 0, 1]);
  assert.equal(swing(GRIP, false).leaf, 0); assert.equal(swing(GRIP, false).grip, 1);
  assert.equal(swing(SWING, false).grip, 0); assert.equal(swing(SWING, true).grip, 0);
  for (const shut of [false, true]) { let was = 0; for (let t = 0; t <= SWING + 1e-9; t += 1 / 60) { const k = swing(t, shut).leaf; assert.ok(k >= was - 1e-9 && k - was < 0.11, `рывок ${k - was} на ${t.toFixed(2)} с`); was = k; } }
});
