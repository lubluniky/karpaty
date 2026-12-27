export type Rnd = () => number;
export function rng(seed: number): Rnd {
  let s = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (i: number, j: number, s: number) => { let t = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 974634777)) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
/** Шум, который повторяется через px клеток по x и py по y. */
export function tileNoise(x: number, y: number, px: number, py: number, s = 0): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const i0 = ((i % px) + px) % px, i1 = (i0 + 1) % px, j0 = ((j % py) + py) % py, j1 = (j0 + 1) % py;
  return (hash(i0, j0, s) * (1 - u) + hash(i1, j0, s) * u) * (1 - v) + (hash(i0, j1, s) * (1 - u) + hash(i1, j1, s) * u) * v;
}
export function fbm(x: number, y: number, px: number, py: number, oct: number, s = 0): number {
  let a = 0.5, r = 0, n = 0;
  for (let o = 0; o < oct; o++) { r += a * tileNoise(x, y, px, py, s + o); n += a; a *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2; }
  return r / n;
}
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
