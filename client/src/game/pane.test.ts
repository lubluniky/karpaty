/** node --test: окно диспетчерской светит издали, вплотную и изнутри его нет. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { seen, warm } from './pane.ts';

test('издали светит, ближе шести метров гаснет, изнутри не видно совсем', () => {
  assert.equal(seen(4.5, 25), 1); assert.equal(seen(12, 21), 1); const mid = seen(12, 17); assert.ok(mid > 0.2 && mid < 0.8, `${mid}`);
  assert.equal(seen(12, 14), 0); for (const [x, z] of [[12, 7], [9, -7], [7, 3], [12, -20]] as const) assert.equal(seen(x, z), 0, `${x} ${z}`);
});
test('проём смотрит наружу, снег — вверх и лежит на земле', () => {
  const g = warm((x, z) => -1 - z * 0.01), p = g.getAttribute('position'), i = g.index!; let out = 0, up = 0;
  for (let k = 0; k < i.count; k += 3) {
    const [a, b, c] = [i.getX(k), i.getX(k + 1), i.getX(k + 2)], ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a), vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
    if (p.getZ(a) === 8.5 && p.getZ(b) === 8.5) { assert.ok(ux * vy - uy * vx > 0); out++; } else { assert.ok(uz * vx - ux * vz > 0); up++; }
  }
  assert.ok(out > 0 && up > 0); g.dispose();
});
