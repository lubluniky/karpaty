/** Мягкие тела полем расстояний: рука и фигура. Заглушка до моделей montage. */
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { noise3 } from './geo.ts';
export type P3 = readonly [number, number, number];
export type Field = (x: number, y: number, z: number) => number;
export interface Prim { d: Field; c: Color; k: number; /** пальцы: каждый сам по себе, с ладонью сливаются мягко */ g?: number }
const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
export const cap = (a: P3, b: P3, r0: number, r1: number): Field => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], q = bx * bx + by * by + bz * bz; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / q)); return len(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t); }; };
export const ell = (c: P3, r: P3): Field => { const m = Math.min(...r); return (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], e = (z - c[2]) / r[2], k = len(a, b, e), g = len(a / r[0], b / r[1], e / r[2]); return g < 1e-6 ? -m : k * (k - 1) / g; }; };
export const box = (c: P3, h: P3, r: number): Field => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0], b = Math.abs(y - c[1]) - h[1], e = Math.abs(z - c[2]) - h[2]; return len(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)) + Math.min(0, Math.max(a, b, e)) - r; };
/** Сетка по нулю поля: вершина на клетку, цвет от ближайшей детали. */
export function sdfMesh(P: Prim[], lo: P3, hi: P3, h: number, bump: (x: number, y: number, z: number) => number = () => 0): BufferGeometry {
  const nx = Math.ceil((hi[0] - lo[0]) / h), ny = Math.ceil((hi[1] - lo[1]) / h), nz = Math.ceil((hi[2] - lo[2]) / h), F = new Float32Array(nx * ny * nz);
  const field = (x: number, y: number, z: number) => { let d = 1e3, f = 1e3, cur = 0, w = 1e3; for (const p of P) { const q = p.d(x, y, z), g = p.g ?? 0; if (g && g !== cur) { f = Math.min(f, w); w = 1e3; cur = g; } const o = g ? w : d, t = Math.max(0, p.k - Math.abs(q - o)) / p.k, v = Math.min(o, q) - t * t * p.k * 0.25; if (g) w = v; else d = v; } f = Math.min(f, w); if (f < 1e2) { const t = Math.max(0, 0.009 - Math.abs(f - d)) / 0.009; d = Math.min(f, d) - t * t * 0.00225; } return Math.abs(d) < h * 6 ? d + bump(x, y, z) : d; };
  // блоками 4×4×4: далеко от поверхности хватает знака в середине
  for (let K = 0; K < nz; K += 4) for (let J = 0; J < ny; J += 4) for (let I = 0; I < nx; I += 4) {
    const m = field(lo[0] + (I + 1.5) * h, lo[1] + (J + 1.5) * h, lo[2] + (K + 1.5) * h), far = Math.abs(m) > h * 5.5;
    for (let k = K; k < Math.min(nz, K + 4); k++) for (let j = J; j < Math.min(ny, J + 4); j++) for (let i = I; i < Math.min(nx, I + 4); i++) F[(k * ny + j) * nx + i] = far ? m : field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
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
const C = (s: string) => new Color(s);
/** Стрілочник: длинная форменная шинель, фуражка, фонарь в опущенной руке. Лицом к нам, стоит слишком прямо. */
export function signalman(): BufferGeometry {
  const coat = C('#14161a'), dark = C('#0b0c0e'), face = C('#1b1a19'), P: Prim[] = [], add = (d: Field, c: Color, k = 0.03) => P.push({ d, c, k });
  const body = cap([0, 1.42, 0], [0, 0.5, 0], 0.15, 0.235); add((x, y, z) => Math.max(body(x, y, z) + Math.sin(Math.atan2(z, x) * 7 + y * 2) * 0.012 * Math.max(0, 1.2 - y), 0.34 - y), coat, 0.05);
  for (const s of [-1, 1]) add(cap([0, 1.5, 0], [s * 0.185, 1.435, 0], 0.085, 0.072), coat, 0.07); add(cap([0, 1.49, 0], [0.012, 1.6, 0.01], 0.092, 0.07), dark, 0.03); // поднятый воротник
  add(cap([0.215, 1.42, 0], [0.275, 1.15, 0.0], 0.07, 0.06), coat, 0.05); add(cap([0.275, 1.15, 0], [0.3, 0.88, 0.05], 0.058, 0.05), coat, 0.03); add(ell([0.302, 0.83, 0.055], [0.036, 0.055, 0.04]), dark, 0.01);
  add(cap([-0.215, 1.42, 0], [-0.262, 1.15, -0.01], 0.07, 0.06), coat, 0.05); add(cap([-0.262, 1.15, -0.01], [-0.262, 0.86, 0.02], 0.058, 0.05), coat, 0.03); add(ell([-0.262, 0.8, 0.02], [0.034, 0.06, 0.04]), dark, 0.01);
  add(ell([0.022, 1.69, 0.012], [0.086, 0.118, 0.1]), face, 0.012); const T = (f: Field): Field => (x, y, z) => { const a = 0.19, X = x - 0.02, Y = y - 1.69; return f(X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a), z); }; // голова чуть набок: стоит прямо, а слушает
  add(T((x, y, z) => Math.max(ell([0, 0.098, -0.008], [0.145, 0.048, 0.15])(x, y, z), 0.082 - y)), dark, 0.008); add(T(ell([0, 0.072, -0.004], [0.099, 0.03, 0.108])), dark, 0.006); add(T(ell([0, 0.06, 0.1], [0.075, 0.012, 0.05])), dark, 0.006);
  for (const s of [-1, 1]) { add(cap([s * 0.095, 0.5, 0], [s * 0.1, 0.1, 0], 0.075, 0.06), dark, 0.03); add(ell([s * 0.105, 0.05, 0.05], [0.055, 0.05, 0.135]), dark, 0.02); }
  return sdfMesh(P, [-0.42, -0.04, -0.34], [0.42, 1.96, 0.34], 0.024, (x, y, z) => (noise3(x * 9, y * 5, z * 9) - 0.5) * 0.012);
}
/** Кисть в кожаной перчатке на рукояти. Рукоять — ось X, запястье уходит в +Z. */
export function glove(): BufferGeometry {
  const g = C('#ffffff'), seam = C('#8a8a8a'), P: Prim[] = [], add = (d: Field, k = 0.008, c = g, n = 0) => P.push({ d, c, k, g: n });
  const F = [[-0.0385, 0.0035, 0.0114, 0.011], [-0.0128, 0.004, 0.0121, 0.001], [0.0118, 0.001, 0.0117, -0.002], [0.0345, -0.0065, 0.0101, 0.004]] as const;
  for (const [x, up, r, out] of F) { const m: P3 = [x * 0.96, 0.031 + up, 0.041], p: P3 = [x * 1.02, 0.0355 + up, -0.004 - out * 0.7], d: P3 = [x * 0.99 - out * 0.25, 0.0135 + up * 0.5 + out * 0.35, -0.0335 - out * 0.35], t: P3 = [x * 0.96, -0.0145 + out * 0.4, -0.0265], e: P3 = [x * 0.98, -0.024, -0.008]; const n = Math.round(x * 1000) + 50; add(cap(m, p, r * 1.04, r * 0.98), 0.004, g, n); add(cap(p, d, r * 1.02, r * 0.95), 0.003, g, n); add(cap(d, t, r * 0.95, r * 0.9), 0.003, g, n); add(cap(t, e, r * 0.9, r * 0.82), 0.003, g, n); add(ell([x * 0.95, 0.0335 + up, 0.0425], [0.0118, 0.0098, 0.0135]), 0.009); }
  const palm = box([0.0, 0.0105, 0.066], [0.027, 0.0045, 0.03], 0.0155); add(palm, 0.012); add(cap([-0.03, 0.008, 0.06], [-0.012, 0.004, 0.1], 0.018, 0.021), 0.014); add(cap([0.03, 0.007, 0.055], [0.014, 0.003, 0.1], 0.016, 0.021), 0.014);
  add(cap([-0.02, 0.0, 0.088], [-0.0465, -0.004, 0.052], 0.0185, 0.0155), 0.014); add(cap([-0.0465, -0.004, 0.052], [-0.043, -0.0195, 0.022], 0.0148, 0.0128), 0.006); add(cap([-0.043, -0.0195, 0.022], [-0.021, -0.0275, 0.002], 0.0128, 0.011), 0.005);
  add(cap([0, 0.004, 0.095], [0, 0, 0.15], 0.0265, 0.031), 0.014); add(cap([-0.0265, 0.004, 0.148], [0.0265, 0.004, 0.148], 0.0055, 0.0055), 0.004, seam); // манжета
  const R = (x: number, y: number, z: number) => { let b = 0; for (const [fx, up] of F) { const q = Math.abs(x - fx) < 0.012 ? 1 : 0; b += q * (Math.sin((z + 0.004) * 1500) * 0.00035 * Math.exp(-((z + 0.004) ** 2) / 0.00008) + Math.sin((y - 0.013 - up * 0.4) * 1500) * 0.00035 * Math.exp(-((y - 0.012) ** 2 + (z + 0.035) ** 2) / 0.00015)); } return b + (noise3(x * 90, y * 90, z * 55) - 0.5) * 0.0022 + (noise3(x * 34 + 5, y * 34, z * 90) - 0.5) * 0.0026 * Math.min(1, Math.max(0, (z - 0.03) * 20)); };
  return sdfMesh(P, [-0.078, -0.058, -0.062], [0.066, 0.068, 0.168], 0.0025, R);
}
/** Рукав куртки: плотная ткань, складки у запястья и вязаная манжета. */
export function sleeve(): BufferGeometry {
  const cloth = C('#ffffff'), knit = C('#3a3530'), P: Prim[] = [], ax: P3 = [0, 0.002, 0.15], el: P3 = [0.03, -0.045, 0.52];
  P.push({ d: cap([0, 0.002, 0.128], [0.002, -0.002, 0.165], 0.0375, 0.041), c: knit, k: 0.004 }, { d: cap([0.001, -0.002, 0.182], el, 0.05, 0.07), c: cloth, k: 0.006 }); void ax;
  return sdfMesh(P, [-0.1, -0.15, 0.08], [0.13, 0.09, 0.6], 0.0056, (x, y, z) => { const a = Math.atan2(y + 0.02, x), t = Math.exp(-Math.max(0, z - 0.15) * 9); return z < 0.146 ? Math.sin(a * 44) * 0.0011 : (Math.abs(noise3(x * 15 + z * 7, y * 15, z * 27 + a * 0.6) - 0.5) * 2 - 0.35) * -0.013 * (0.45 + t * 0.6) + (noise3(x * 42, y * 42, z * 34) - 0.5) * 0.004; });
}
