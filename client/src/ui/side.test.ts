import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foeAt, side, Warn } from './side.ts';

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

test('ударили сбоку или сзади: слово той стороны, гаснет от поворота, не чаще раза в 4 с', () => {
  assert.deepEqual([0, 0.5, 1.5, -1.5, 3, -3].map(foeAt), ['', '', 'foe.right', 'foe.left', 'foe.back', 'foe.back']);
  const w = new Warn(); let a = -1.5; const at = () => a;
  assert.equal(w.hit(10, at), 'foe.left'); assert.equal(w.turned(), '');
  a = -0.7; assert.equal(w.turned(), ''); a = -0.4; assert.equal(w.turned(), 'foe.left'); assert.equal(w.turned(), '');
  a = 3; assert.equal(w.hit(13.9, at), ''); assert.equal(w.hit(14.1, at), 'foe.back');
  a = 0; assert.equal(w.turned(), 'foe.back'); assert.equal(w.hit(30, at), '');
  a = 1.5; assert.equal(w.hit(31, at), 'foe.right');
});
