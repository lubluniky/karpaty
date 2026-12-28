const GAP = 16;
/** Левый верхний угол каждой подписи: стоит над своей вещью, не выходит из полосы и не ложится на соседнюю. w = 0 — подписи нет. */
export function layOffers(W: number, H: number, a: readonly { x: number; y: number; w: number; h: number }[]): { x: number; y: number }[] {
  const o = a.map((q) => ({ x: Math.max(0, Math.min(W - q.w, q.x - q.w / 2)), y: Math.max(0, Math.min(H - q.h, q.y - q.h - 12)) })), [p, q] = a, [u, v] = o;
  if (!p?.w || !q?.w || !u || !v) return o;
  const flip = p.x > q.x, l = flip ? v : u, r = flip ? u : v, lw = flip ? q.w : p.w, rw = flip ? p.w : q.w, over = l.x + lw + GAP - r.x; if (over <= 0) return o;
  l.x = Math.max(0, Math.min(W - lw - GAP - rw, l.x - over / 2)); r.x = Math.max(r.x, l.x + lw + GAP); if (r.x + rw > W) r.x = W - rw; return o;
}
