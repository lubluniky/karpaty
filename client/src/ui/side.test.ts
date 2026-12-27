import { test } from 'node:test';
import assert from 'node:assert/strict';
import { side } from './side.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-6, `${a} вместо ${b}`);
test('тень со стороны удара: впереди сверху, справа справа, сзади снизу', () => {
  for (const yaw of [0, 0.7, 2, -2.6, Math.PI]) {
    // Вперёд и вправо — так же, как шагает герой в hero.ts.
    const f = [Math.sin(yaw), Math.cos(yaw)] as const, r = [-Math.cos(yaw), Math.sin(yaw)] as const;
    near(side(yaw, f[0], f[1]), 0);
    near(side(yaw, 3 * r[0], 3 * r[1]), Math.PI / 2);
    near(side(yaw, -r[0], -r[1]), -Math.PI / 2);
    near(side(yaw, -f[0], -f[1]), Math.PI);
  }
});
