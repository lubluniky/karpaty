const GAP = 32, AIR = 6;
export interface Box { x: number; y: number; w: number; h: number }
const apart = (a: Box, b: Box): boolean => a.x >= b.x + b.w + AIR || b.x >= a.x + a.w + AIR || a.y >= b.y + b.h + AIR || b.y >= a.y + a.h + AIR;
/** Сдвинуть подпись с кнопок, метки цели и листка, но не дальше, чем нужно. null — места нет: лучше промолчать, чем лечь поверх. */
function clear(W: number, H: number, q: Box, busy: readonly Box[]): { x: number; y: number } | null {
  if (busy.every((b) => apart(q, b))) return { x: q.x, y: q.y }; const xs = [q.x], ys = [q.y]; for (const b of busy) { xs.push(b.x - q.w - AIR, b.x + b.w + AIR); ys.push(b.y - q.h - AIR, b.y + b.h + AIR); }
  let best = Infinity, at: { x: number; y: number } | null = null; for (const x of xs) for (const y of ys) { const far = Math.hypot(x - q.x, y - q.y); if (far < best && x >= 0 && y >= 0 && x + q.w <= W && y + q.h <= H && busy.every((b) => apart({ x, y, w: q.w, h: q.h }, b))) { best = far; at = { x, y }; } } return at;
}
/** Левый верхний угол каждой подписи: стоит над своей вещью, не выходит из полосы, не ложится на соседнюю и на busy. w = 0 — подписи нет. */
export function layOffers(W: number, H: number, a: readonly Box[], busy: readonly Box[] = []): ({ x: number; y: number } | null)[] {
  const o = side(W, H, a), all = [...busy]; return o.map((p, i) => { const { w, h } = a[i]!; if (!w) return p; const at = clear(W, H, { ...p, w, h }, all); if (at) all.push({ ...at, w, h }); return at; });
}
function side(W: number, H: number, a: readonly Box[]): { x: number; y: number }[] {
  const o = a.map((q) => ({ x: Math.max(0, Math.min(W - q.w, q.x - q.w / 2)), y: Math.max(0, Math.min(H - q.h, q.y - q.h - 12)) })), [p, q] = a, [u, v] = o;
  if (!p?.w || !q?.w || !u || !v) return o;
  const flip = p.x > q.x, l = flip ? v : u, r = flip ? u : v, lw = flip ? q.w : p.w, rw = flip ? p.w : q.w, over = l.x + lw + GAP - r.x; if (over <= 0) return o;
  l.x = Math.max(0, Math.min(W - lw - GAP - rw, l.x - over / 2)); r.x = Math.max(r.x, l.x + lw + GAP); if (r.x + rw > W) r.x = W - rw; return o;
}
