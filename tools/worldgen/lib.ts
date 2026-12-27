/** Общее для генератора: случайность, шум, PNG. Всё повторяемо: одно зерно — одни байты. */
import { deflateSync } from 'node:zlib';

export type Rnd = () => number;
export function random(seed: number): Rnd {
  let s = Math.imul(seed, 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(i: number, j: number, seed: number): number {
  let t = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041)) | 0;
  t = Math.imul(t ^ (t >>> 13), 1274126177); t = Math.imul(t ^ (t >>> 16), 2246822519); return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
}
/** Шум 0–1; per > 0 — повторяется через per клеток. */
export function noise(x: number, y: number, seed = 1, per = 0): number {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
  const m = (k: number) => (per ? ((k % per) + per) % per : k), i0 = m(i), i1 = m(i + 1), j0 = m(j), j1 = m(j + 1);
  return (hash(i0, j0, seed) * (1 - u) + hash(i1, j0, seed) * u) * (1 - v) + (hash(i0, j1, seed) * (1 - u) + hash(i1, j1, seed) * u) * v;
}
export function fbm(x: number, y: number, oct: number, seed = 1, per = 0): number {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise(x, y, seed + o * 17, per); n += a; x *= 2; y *= 2; per *= 2; a *= 0.5; }
  return s / n;
}
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const part = (t: string, d: Buffer) => {
    const b = Buffer.concat([Buffer.from(t, 'latin1'), d]), o = Buffer.alloc(b.length + 8); let c = 0xffffffff;
    for (const v of b) c = CRC[(c ^ v) & 255]! ^ (c >>> 8);
    o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return o;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(raw, { level: 6 })), part('IEND', Buffer.alloc(0))]);
}
