import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layOffers } from './offerlay.ts';

test('две подписи у сундуков: в полосе, не друг на друге, каждая со своей стороны', () => {
  for (const [W, H] of [[880, 120], [760, 110], [1150, 300]] as const) for (let x = -200; x <= W + 200; x += 37) for (let z = -200; z <= W + 200; z += 41) for (const y of [-50, 60, 900]) {
    const a = [{ x, y, w: 235, h: 72 }, { x: z, y: 80, w: 190, h: 54 }], [p, q] = layOffers(W, H, a) as [{ x: number; y: number }, { x: number; y: number }], s = `${W}×${H}, ${x} и ${z}`;
    for (const [i, o] of [p, q].entries()) assert.ok(o.x >= 0 && o.x + a[i]!.w <= W && o.y >= 0 && o.y + a[i]!.h <= H, `${s}: за краем`);
    assert.ok(p.x + 235 <= q.x || q.x + 190 <= p.x, `${s}: друг на друге`); if (Math.abs(x - z) > 1) assert.equal(p.x < q.x, x < z, `${s}: поменялись местами`);
  }
});
test('одна подпись стоит над вещью посередине', () => { assert.deepEqual(layOffers(880, 200, [{ x: 440, y: 150, w: 200, h: 60 }, { x: 0, y: 0, w: 0, h: 0 }])[0], { x: 340, y: 78 }); });
