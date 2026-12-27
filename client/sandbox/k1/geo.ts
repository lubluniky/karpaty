/** Сборщик геометрии кадра: детали с фаской и развёрткой в метрах, всё одного материала уходит в одну сетку. */
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
export class Geo {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = []; tint = 1; private m = new Matrix4(); private a = new Vector3();
  get count() { return this.p.length / 3; }
  /** Всё следующее ставится этим преобразованием. */
  at(m: Matrix4 | null): this { if (m) this.m.copy(m); else this.m.identity(); return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, t = 1): number { const a = this.a; a.set(x, y, z).applyMatrix4(this.m); this.p.push(a.x, a.y, a.z); a.set(nx, ny, nz).transformDirection(this.m); this.n.push(a.x, a.y, a.z); this.u.push(u, v); t *= this.tint; this.c.push(t, t, t); return this.count - 1; }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** Брусок с фаской: грань ловит свет, без неё металл выглядит картоном. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b = 0.004, uv = 1): this {
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as const, h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] as const, o = c[0] * 1.7 + c[1] * 2.3 + c[2] * 3.1; b = Math.min(b, h[0], h[1], h[2]);
    const P = (s: number[], ax: number, n: number[]) => { const q = [0, 1, 2].map((k) => c[k]! + s[k]! * (k === ax ? h[k]! : h[k]! - b)) as [number, number, number], U = ax === 0 ? q[2] : q[0], V = ax === 1 ? q[2] : q[1]; return this.v(...q, n[0]!, n[1]!, n[2]!, (U + o) * uv, (V + o * 0.7) * uv); };
    const id: Record<string, number> = {}, S = [-1, 1];
    for (let ax = 0; ax < 3; ax++) for (const s of S) { const q: number[] = []; const [e, f] = [(ax + 1) % 3, (ax + 2) % 3]; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const k = [0, 0, 0]; k[ax] = s; k[e] = i; k[f] = j; const n = k.map((w, r) => (r === ax ? w : w * 0.18)); const g = P(k, ax, n); id[`${ax}${k}`] = g; q.push(g); } if (s > 0) this.quad(q[0]!, q[1]!, q[2]!, q[3]!); else this.quad(q[0]!, q[3]!, q[2]!, q[1]!); }
    for (let ax = 0; ax < 3; ax++) { const [e, f] = [(ax + 1) % 3, (ax + 2) % 3]; for (const i of S) for (const j of S) { const A = [0, 0, 0], B = [0, 0, 0]; A[e] = B[e] = i; A[f] = B[f] = j; A[ax] = -1; B[ax] = 1; const q = [id[`${e}${A}`]!, id[`${e}${B}`]!, id[`${f}${B}`]!, id[`${f}${A}`]!]; if (i * j > 0) this.quad(q[0]!, q[3]!, q[2]!, q[1]!); else this.quad(q[0]!, q[1]!, q[2]!, q[3]!); } }
    for (const i of S) for (const j of S) for (const k of S) { const K = [i, j, k], t = [id[`0${K}`]!, id[`1${K}`]!, id[`2${K}`]!]; if (i * j * k > 0) this.i.push(...t); else this.i.push(t[0]!, t[2]!, t[1]!); }
    return this;
  }
  /** Тело вращения вокруг Y: пары [радиус, высота]. Острые углы повторяй дважды. */
  lathe(pr: readonly (readonly [number, number])[], seg = 32, uv = 1): this {
    const s = this.count, L: number[] = [0]; for (let k = 1; k < pr.length; k++) L.push(L[k - 1]! + Math.hypot(pr[k]![0] - pr[k - 1]![0], pr[k]![1] - pr[k - 1]![1])); const R = Math.max(...pr.map((q) => q[0]));
    for (let k = 0; k < pr.length; k++) { const same = (a: number, b: number) => pr[a] && pr[b] && Math.hypot(pr[a]![0] - pr[b]![0], pr[a]![1] - pr[b]![1]) < 1e-6, i0 = k > 0 && !same(k - 1, k) ? k - 1 : k, i1 = k < pr.length - 1 && !same(k, k + 1) ? k + 1 : k; let dx = pr[i1]![0] - pr[i0]![0], dy = pr[i1]![1] - pr[i0]![1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); this.v(c * pr[k]![0], pr[k]![1], q * pr[k]![0], c * dy, -dx, q * dy, j / seg * R * 6.283 * uv, L[k]! * uv); } }
    const w = seg + 1; for (let k = 0; k < pr.length - 1; k++) for (let j = 0; j < seg; j++) { const o = s + k * w + j; this.i.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); } return this;
  }
  tube(pts: Vector3[], rad: number | ((t: number) => number), sides = 12, uv = 1, tint: (t: number) => number = () => 1, caps = true): this {
    const up = new Vector3(0.13, 0.98, 0.17), a = new Vector3(), b = new Vector3(), d = new Vector3(), s = this.count, N = pts.length, R = typeof rad === 'number' ? () => rad : rad; let len = 0;
    d.copy(pts[1]!).sub(pts[0]!).normalize(); if (Math.abs(d.dot(up)) > 0.9) up.set(1, 0.1, 0); a.crossVectors(d, up).normalize();
    for (let k = 0; k < N; k++) { d.copy(pts[Math.min(k + 1, N - 1)]!).sub(pts[Math.max(k - 1, 0)]!).normalize(); a.addScaledVector(d, -a.dot(d)).normalize(); b.crossVectors(d, a); if (k) len += pts[k]!.distanceTo(pts[k - 1]!); const t = k / (N - 1), r = R(t), q = tint(t), p = pts[k]!; for (let j = 0; j <= sides; j++) { const f = j / sides * Math.PI * 2, x = Math.cos(f), y = Math.sin(f), nx = a.x * x + b.x * y, ny = a.y * x + b.y * y, nz = a.z * x + b.z * y; this.v(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, j / sides * Math.max(r * 6.283 * uv, 0.06), len * uv, q); } }
    const w = sides + 1; for (let k = 0; k < N - 1; k++) for (let j = 0; j < sides; j++) { const o = s + k * w + j; this.i.push(o, o + 1, o + w, o + 1, o + w + 1, o + w); }
    if (caps) for (const k of [0, N - 1]) { const e = k ? 1 : -1, p = pts[k]!, r = R(k ? 1 : 0); d.copy(pts[k ? N - 1 : 1]!).sub(pts[k ? N - 2 : 0]!).normalize().multiplyScalar(e); if (r < 0.002) continue; const c = this.v(p.x, p.y, p.z, d.x, d.y, d.z, 0, 0), o = this.count; for (let j = 0; j <= sides; j++) { const q = s + k * w + j; const x = this.p[q * 3]!, y = this.p[q * 3 + 1]!, z = this.p[q * 3 + 2]!; this.p.push(x, y, z); this.n.push(d.x, d.y, d.z); this.u.push(this.u[q * 2]!, 0.02); this.c.push(this.tint, this.tint, this.tint); } for (let j = 0; j < sides; j++) if (e > 0) this.i.push(c, o + j, o + j + 1); else this.i.push(c, o + j + 1, o + j); }
    return this;
  }
  /** Затемнить углы и низ: дешёвая запечённая тень. */
  shade(f: (x: number, y: number, z: number) => number): this { for (let k = 0; k < this.count; k++) { const s = f(this.p[k * 3]!, this.p[k * 3 + 1]!, this.p[k * 3 + 2]!); for (let e = 0; e < 3; e++) this.c[k * 3 + e]! *= s; } return this; }
  build(): BufferGeometry { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.c), 3)); g.setIndex(this.i); return g; }
}
export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Плавная линия через точки. */
export function curve(pts: Vector3[], n: number): Vector3[] { const o: Vector3[] = [], N = pts.length - 1; for (let i = 0; i <= n; i++) { const t = i / n * N, k = Math.min(N - 1, Math.floor(t)), f = t - k, a = pts[Math.max(0, k - 1)]!, b = pts[k]!, c = pts[k + 1]!, d = pts[Math.min(N, k + 2)]!, g = (p: number, q: number, r: number, s: number) => 0.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - s) * f * f + (3 * q - p - 3 * r + s) * f * f * f); o.push(V(g(a.x, b.x, c.x, d.x), g(a.y, b.y, c.y, d.y), g(a.z, b.z, c.z, d.z))); } return o; }
export function rng(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Гладкий шум 3D, 0–1. */
export function noise3(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c);
  const h = (m: number, n: number, o: number) => { let t = Math.imul(m, 374761393) + Math.imul(n, 668265263) + Math.imul(o, 1440662683) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const L = (p: number, q: number, t: number) => p + (q - p) * t; return L(L(L(h(i, j, k), h(i + 1, j, k), u), L(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), L(L(h(i, j, k + 1), h(i + 1, j, k + 1), u), L(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w);
}
export const fbm3 = (x: number, y: number, z: number, o = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); t += a; a *= 0.5; x *= 2.03; y *= 2.01; z *= 1.99; } return s / t; };
