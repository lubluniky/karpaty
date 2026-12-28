import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layOffers } from './chestlay.ts';

test('две подписи у сундуков: в полосе, не друг на друге, каждая со своей стороны', () => {
  for (const [W, H] of [[880, 120], [760, 110], [1150, 300]] as const) for (let x = -200; x <= W + 200; x += 37) for (let z = -200; z <= W + 200; z += 41) for (const y of [-50, 60, 900]) {
    const a = [{ x, y, w: 235, h: 72 }, { x: z, y: 80, w: 190, h: 54 }], [p, q] = layOffers(W, H, a) as [{ x: number; y: number }, { x: number; y: number }], s = `${W}×${H}, ${x} и ${z}`;
    for (const [i, o] of [p, q].entries()) assert.ok(o.x >= 0 && o.x + a[i]!.w <= W && o.y >= 0 && o.y + a[i]!.h <= H, `${s}: за краем`);
    assert.ok(p.x + 235 <= q.x || q.x + 190 <= p.x, `${s}: друг на друге`); if (Math.abs(x - z) > 1) assert.equal(p.x < q.x, x < z, `${s}: поменялись местами`);
  }
});
test('одна подпись стоит над вещью посередине', () => { assert.deepEqual(layOffers(880, 200, [{ x: 440, y: 150, w: 200, h: 60 }, { x: 0, y: 0, w: 0, h: 0 }])[0], { x: 340, y: 78 }); });
test('на кнопку, метку цели и листок подпись не ложится: сдвигается, а негде — её нет', () => {
  const W = 880, H = 130, busy = [{ x: 800, y: 60, w: 62, h: 62 }, { x: 640, y: 66, w: 90, h: 50 }, { x: 0, y: 0, w: 206, h: 130 }], hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; let shown = 0, moved = 0;
  for (let x = -100; x < W + 100; x += 13) for (let y = -60; y < H + 200; y += 17) for (let g = 0; g < W; g += 97) { const all = [...busy, { x: g, y: 20, w: 120, h: 50 }], q = layOffers(W, H, [{ x, y, w: 235, h: 58 }, { x: 0, y: 0, w: 0, h: 0 }], all)[0]; if (!q) continue; shown++; const r = { ...q, w: 235, h: 58 }; if (Math.abs(q.x - Math.max(0, Math.min(W - 235, x - 117.5))) > 1) moved++; assert.ok(q.x >= 0 && q.x + 235 <= W && q.y >= 0 && q.y + 58 <= H, `${x},${y}: за краем`); for (const b of all) assert.ok(!hit(r, b), `${x},${y}, метка ${g}: поверх`); }
  assert.ok(shown > 1000 && moved > 100, `${shown} и ${moved}`); assert.equal(layOffers(W, H, [{ x: 440, y: 90, w: 200, h: 60 }, { x: 0, y: 0, w: 0, h: 0 }], [{ x: 0, y: 0, w: W, h: H }])[0], null); const flip = layOffers(W, H, [{ x: 440, y: 90, w: 200, h: 60 }, { x: 0, y: 0, w: 0, h: 0 }], busy)[0]; assert.deepEqual(flip, { x: 340, y: 18 }, 'никто не мешает — стоит над вещью');
});
