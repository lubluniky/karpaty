/** Столкновения героя с миром: стволы и камни — круги, вода и стены — клетки nav. Без новых объектов. */
import { cellAt, heightAt, TILE, type WorldData } from './data.ts';

const CELL = 4, SKIN = 0.004;
/** На сколько вверх шагаем не глядя, и рост: стена выше головы не мешает. */
const STEP = 0.45, TALL = 1.75;
/** Стена без пола сверху — мебель и борта: порог чуть ниже шага, иначе сквозь табурет в 45 см проходят насквозь. */
const OVER = 0.4;
export interface Collide {
  walkable(x: number, z: number): boolean;
  /** y — высота подошв: от неё зависит, какие стены мешают и можно ли ступить на пол. Не задана — по земле. */
  slide(x: number, z: number, dx: number, dz: number, r: number, out: { x: number; z: number }, y?: number): void;
  /** Преграда, которую ставит и снимает сервер: ворота. hx вдоль, hz поперёк, в осях yaw. */
  bar(key: number, x: number, z: number, yaw: number, hx: number, hz: number, shut: boolean): void;
  /** На чём стоят ноги: пол постройки не выше STEP над y или земля. */
  floor(x: number, z: number, y: number): number;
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

  // Лежачие стволы твёрдые по всей длине, а не кружком в середине: куски [от, до, распилен ли] вдоль ствола. Длины log — flora/plants.ts, ели на путях — props/fallen_tree:
  // распиленная оставляет комель и крону по сторонам, между ними по рельсам проходят.
  const LONG: Record<string, [number, number, number][]> = { log: [[-3.1, 3.1, 0]], fallen: [[-7.8, 7.8, 0], [-7.8, -2.6, 1], [1.6, 7.8, 1]] }, lying: { i: number; ax: number; az: number; a: number; b: number; far: number; cut: number; r: number }[] = [];
  for (let i = 0; i < d.count; i++) for (const [a, b, cut] of LONG[d.types[d.type[i]!]!] ?? []) { const k = d.scale[i]!; lying.push({ i, ax: Math.sin(d.yaw[i]!), az: Math.cos(d.yaw[i]!), a: a * k, b: b * k, far: Math.max(-a, b) * k, cut, r: d.radius[d.type[i]!]! * k * 0.75 }); }
  const walkable = (x: number, z: number) => (cellAt(d, d.nav, x, z) & 1) === 1;
  const boxes = [...d.walls.map((w) => ({ ...w, c: Math.cos(w.yaw), s: Math.sin(w.yaw), far: Math.hypot(w.hx, w.hz), floor: null as null | (typeof d.floors)[number] })),
    ...d.floors.map((f) => ({ ...f, y0: -1e9, y1: 0, c: Math.cos(f.yaw), s: Math.sin(f.yaw), far: Math.hypot(f.hx, f.hz), floor: f }))];
  const topAt = (f: (typeof d.floors)[number], u: number, v: number) => (f.y1 === undefined ? f.y : f.y + (f.y1 - f.y) * Math.min(1, Math.max(0, f.axis === 'x' ? (u / f.hx + 1) / 2 : (v / f.hz + 1) / 2)));
  const floor = (x: number, z: number, y: number) => {
    let top = heightAt(d, x, z);
    for (const b of boxes) { if (!b.floor) continue; const ex = x - b.x, ez = z - b.z, u = ex * b.c - ez * b.s, v = ex * b.s + ez * b.c; if (u < -b.hx || u > b.hx || v < -b.hz || v > b.hz) continue; const t = topAt(b.floor, u, v); if (t > top && t <= y + STEP) top = t; }
    return top;
  };
  let px = 0, pz = 0, py = NaN;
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
    for (const q of lying) {
      const ex = px - d.x[q.i]!, ez = pz - d.z[q.i]!, m = q.r + r, far = q.far + m; if (ex > far || ex < -far || ez > far || ez < -far || (state[q.i] === 1 ? 1 : 0) !== q.cut) continue;
      const t = Math.max(q.a, Math.min(q.b, ex * q.ax + ez * q.az)), ux = ex - q.ax * t, uz = ez - q.az * t, l2 = ux * ux + uz * uz; if (l2 >= m * m) continue;
      const l = Math.sqrt(l2); if (l < 1e-5) { px += q.az * (m + SKIN); pz -= q.ax * (m + SKIN); } else { const k = (m + SKIN - l) / l; px += ux * k; pz += uz * k; } clean = false;
    }
    const feet = py === py ? py : boxes.length ? heightAt(d, px, pz) : 0;
    for (const b of boxes) {
      const ex = px - b.x, ez = pz - b.z, m = b.far + r; if (ex * ex + ez * ez > m * m) continue;
      const u = ex * b.c - ez * b.s, v = ex * b.s + ez * b.c, qu = u < -b.hx ? -b.hx : u > b.hx ? b.hx : u, qv = v < -b.hz ? -b.hz : v > b.hz ? b.hz : v, du = u - qu, dv = v - qv, l2 = du * du + dv * dv; if (l2 >= r * r) continue;
      if ((b.floor ? topAt(b.floor, qu, qv) - STEP : b.y1 - OVER) <= feet || b.y0 >= feet + TALL) continue;
      let nu = 0, nv = 0;
      if (l2 > 1e-10) { const l = Math.sqrt(l2), k = (r + SKIN - l) / l; nu = du * k; nv = dv * k; }
      else { const a = b.hx - Math.abs(u), e = b.hz - Math.abs(v); if (a < e) nu = (u < 0 ? -1 : 1) * (a + r + SKIN); else nv = (v < 0 ? -1 : 1) * (e + r + SKIN); }
      px += nu * b.c + nv * b.s; pz += nv * b.c - nu * b.s; clean = false;
    }
    return clean;
  };
  const bars = new Map<number, (typeof boxes)[number]>();
  return {
    state, walkable, floor,
    bar(key, x, z, yaw, hx, hz, shut) {
      const b = bars.get(key); if (!b === !shut) return;
      if (b) { boxes.splice(boxes.indexOf(b), 1); bars.delete(key); return; }
      const y = heightAt(d, x, z), q = { x, z, yaw, hx, hz, y0: y - 2, y1: y + 6, c: Math.cos(yaw), s: Math.sin(yaw), far: Math.hypot(hx, hz), floor: null }; boxes.push(q); bars.set(key, q);
    },
    slide(x, z, dx, dz, r, out, y) {
      const len = Math.sqrt(dx * dx + dz * dz), steps = Math.max(1, Math.ceil(len / (r * 0.5))), sx = dx / steps, sz = dz / steps;
      px = x; pz = z; py = y ?? NaN;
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
