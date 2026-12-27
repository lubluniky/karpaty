/** Столкновения героя с миром: стволы и камни — круги, вода и стены — клетки nav. Без новых объектов. */
import { cellAt, TILE, type WorldData } from './data.ts';

const CELL = 4, SKIN = 0.004;
export interface Collide {
  walkable(x: number, z: number): boolean;
  slide(x: number, z: number, dx: number, dz: number, r: number, out: { x: number; z: number }): void;
  /** Ближайший предмет, до края которого не дальше r. */
  nearest(x: number, z: number, r: number): number;
  /** Состояния с сервера: 1 — срублено, идти не мешает; 1 и 2 не предлагаются. */
  state: Uint8Array;
}

export function createCollide(d: WorldData): Collide {
  // Сетка предметов: по 16×16 клеток в плитке.
  const side = TILE / CELL, start = new Int32Array(d.tiles * side * side + 1), items = new Int32Array(d.count), state = new Uint8Array(d.count);
  const cell = (cx: number, cz: number): number => {
    const r = Math.floor(cz / side) - d.z0; if (r < 0 || r >= d.rows) return -1;
    const c = Math.floor(cx / side) - d.x0[r]!; if (c < 0 || c >= d.nx[r]!) return -1;
    return ((d.first[r]! + c) * side + (cz - (r + d.z0) * side)) * side + cx - (c + d.x0[r]!) * side;
  };
  let maxR = 0; const own = new Int32Array(d.count);
  for (let i = 0; i < d.count; i++) { const c = own[i] = cell(Math.floor(d.x[i]! / CELL), Math.floor(d.z[i]! / CELL)); if (c >= 0) start[c + 1]!++; maxR = Math.max(maxR, d.radius[d.type[i]!]! * d.scale[i]!); }
  for (let i = 0; i < start.length - 1; i++) start[i + 1]! += start[i]!;
  const fill = start.slice(); for (let i = 0; i < d.count; i++) if (own[i]! >= 0) items[fill[own[i]!]!++] = i;

  const walkable = (x: number, z: number) => (cellAt(d, d.nav, x, z) & 1) === 1;
  let px = 0, pz = 0;
  /** Выталкивает точку из стволов и закрытых клеток. true — ничего не задето. */
  const push = (r: number): boolean => {
    let clean = true;
    // Клетки: ближайшая точка квадрата, радиус поменьше, чтобы проходить в щель шириной в метр.
    const rr = Math.min(r, 0.45), i0 = Math.floor(px - rr), i1 = Math.floor(px + rr), j0 = Math.floor(pz - rr), j1 = Math.floor(pz + rr);
    const ci = Math.floor(px), cj = Math.floor(pz);
    for (let pass = 0; pass < 2; pass++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // Сначала соседи по стороне, потом по углу: иначе на ровной стене цепляются углы клеток.
      if ((pass === 0) !== (i === ci || j === cj) || (i === ci && j === cj)) continue;
      if (walkable(i + 0.5, j + 0.5)) continue;
      const x0 = i, z0 = j, qx = px < x0 ? x0 : px > x0 + 1 ? x0 + 1 : px, qz = pz < z0 ? z0 : pz > z0 + 1 ? z0 + 1 : pz;
      const ex = px - qx, ez = pz - qz, l2 = ex * ex + ez * ez; if (l2 >= rr * rr || l2 < 1e-12) continue;
      const l = Math.sqrt(l2), k = (rr + SKIN - l) / l; px += ex * k; pz += ez * k; clean = false;
    }
    const reach = r + maxR, a0 = Math.floor((px - reach) / CELL), a1 = Math.floor((px + reach) / CELL), b0 = Math.floor((pz - reach) / CELL), b1 = Math.floor((pz + reach) / CELL);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const c = cell(a, b); if (c < 0) continue;
      for (let k = start[c]!, e = start[c + 1]!; k < e; k++) {
      const i = items[k]!, R = d.radius[d.type[i]!]! * d.scale[i]!; if (R <= 0 || state[i] === 1) continue;
      const ex = px - d.x[i]!, ez = pz - d.z[i]!, m = R + r, l2 = ex * ex + ez * ez; if (l2 >= m * m) continue;
      const l = Math.sqrt(l2);
      if (l < 1e-5) { px += m + SKIN; clean = false; continue; }
      const s = (m + SKIN - l) / l; px += ex * s; pz += ez * s; clean = false;
      }
    }
    return clean;
  };
  return {
    state, walkable,
    slide(x, z, dx, dz, r, out) {
      const len = Math.sqrt(dx * dx + dz * dz), steps = Math.max(1, Math.ceil(len / (r * 0.5))), sx = dx / steps, sz = dz / steps;
      px = x; pz = z;
      const free = walkable(x, z);
      for (let s = 0; s < steps; s++) {
        const bx = px, bz = pz; px += sx; pz += sz;
        let ok = push(r); for (let k = 0; k < 4 && !ok; k++) ok = push(r);
        // Зажат между стволом и водой: остаёмся, где стояли. Уже внутри запретного — выпускаем.
        if (free && (!ok && !push(r) || !walkable(px, pz))) { px = bx; pz = bz; break; }
      }
      out.x = px; out.z = pz;
    },
    nearest(x, z, r) {
      const reach = r + maxR, a0 = Math.floor((x - reach) / CELL), a1 = Math.floor((x + reach) / CELL), b0 = Math.floor((z - reach) / CELL), b1 = Math.floor((z + reach) / CELL); let best = -1, bd = r;
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const c = cell(a, b); if (c < 0) continue;
      for (let k = start[c]!, e = start[c + 1]!; k < e; k++) {
        const i = items[k]!; if (state[i]) continue;
        const ex = x - d.x[i]!, ez = z - d.z[i]!, l = Math.sqrt(ex * ex + ez * ez) - d.radius[d.type[i]!]! * d.scale[i]!; if (l <= bd) { bd = l; best = i; }
        }
      }
      return best;
    },
  };
}
