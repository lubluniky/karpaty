/** Мягкие тела полем расстояний, взято у forge-2-look (sandbox/k1). Уйдёт, когда придут люди montage. */
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { noise3 } from './geo.ts';
export type P3 = readonly [number, number, number];
export type Field = (x: number, y: number, z: number) => number;
export interface Prim { d: Field; c: Color; k: number }
const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
export const cap = (a: P3, b: P3, r0: number, r1: number): Field => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], q = bx * bx + by * by + bz * bz; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / q)); return len(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t); }; };
export const ell = (c: P3, r: P3): Field => { const m = Math.min(...r); return (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], e = (z - c[2]) / r[2], k = len(a, b, e), g = len(a / r[0], b / r[1], e / r[2]); return g < 1e-6 ? -m : k * (k - 1) / g; }; };
export const box = (c: P3, h: P3, r: number): Field => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0], b = Math.abs(y - c[1]) - h[1], e = Math.abs(z - c[2]) - h[2]; return len(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)) + Math.min(0, Math.max(a, b, e)) - r; };
/** Сетка по нулю поля: вершина на клетку, цвет от ближайшей детали. */
export function sdfMesh(P: Prim[], lo: P3, hi: P3, h: number, bump: (x: number, y: number, z: number) => number = () => 0): BufferGeometry {
  const nx = Math.ceil((hi[0] - lo[0]) / h), ny = Math.ceil((hi[1] - lo[1]) / h), nz = Math.ceil((hi[2] - lo[2]) / h), F = new Float32Array(nx * ny * nz);
  const field = (x: number, y: number, z: number) => { let d = 1e3; for (const p of P) { const q = p.d(x, y, z), t = Math.max(0, p.k - Math.abs(q - d)) / p.k; d = Math.min(d, q) - t * t * p.k * 0.25; } return Math.abs(d) < h * 6 ? d + bump(x, y, z) : d; };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[(k * ny + j) * nx + i] = field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const id = new Int32Array(F.length).fill(-1), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], S = [1, nx, nx * ny] as const, q = [0, 0, 0];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = (k * ny + j) * nx + i; let sx = 0, sy = 0, sz = 0, m = 0;
    for (let a = 0; a < 3; a++) for (let e = 0; e < 4; e++) { const u = (a + 1) % 3, v = (a + 2) % 3; q[a] = 0; q[u] = e & 1; q[v] = e >> 1; const p0 = o + q[0]! + q[1]! * S[1] + q[2]! * S[2], f0 = F[p0]!, f1 = F[p0 + S[a]!]!; if (f0 < 0 !== f1 < 0) { q[a] = f0 / (f0 - f1); sx += q[0]!; sy += q[1]!; sz += q[2]!; m++; } }
    if (!m) continue; id[o] = pos.length / 3; const x = lo[0] + (i + sx / m) * h, y = lo[1] + (j + sy / m) * h, z = lo[2] + (k + sz / m) * h, e = h * 0.35, gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e), l = len(gx, gy, gz) || 1;
    pos.push(x, y, z); nor.push(gx / l, gy / l, gz / l); let b = 1e3, w = P[0]!; for (const p of P) { const t = p.d(x, y, z); if (t < b) { b = t; w = p; } } col.push(w.c.r, w.c.g, w.c.b);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = (k * ny + j) * nx + i; for (let a = 0; a < 3; a++) { const f0 = F[o]!, f1 = F[o + S[a]!]!; if (f0 < 0 === f1 < 0) continue; const u = S[(a + 1) % 3]!, v = S[(a + 2) % 3]!, A = id[o]!, B = id[o - u]!, D = id[o - v]!, E = id[o - u - v]!; if (A < 0 || B < 0 || D < 0 || E < 0) continue; if (f0 < 0) idx.push(A, B, E, A, E, D); else idx.push(A, E, B, A, D, E); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); return g;
}
