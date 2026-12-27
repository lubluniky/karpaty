/**
 * Геометрия звена 4 м: x поперёк, y вверх (0 — верх головки рельса), z вдоль 0…4. По кривой её гнёт вершинный шейдер.
 * info: x — вид поверхности M, y — середина по z, z — номер шпалы (0 — не шпала) или x середины у камней и травы.
 */
import { BufferAttribute, InstancedBufferGeometry } from 'three';

export const GAUGE = 0.76, LINK = 4, SLEEPERS = 7;
/** Центр рельса от оси. */
export const RAIL_X = GAUGE / 2 + 0.0255;
export const M = { gravel: 0, wood: 1, rail: 2, plate: 3, iron: 4, stone: 5, grass: 6 } as const;
/** Поперечник насыпи: x, y. Между рельсами щебень чуть ниже верха шпал. */
const BED = [[-2.45, -1.02], [-2.05, -0.76], [-1.7, -0.53], [-1.35, -0.31], [-1.08, -0.2], [-0.84, -0.158], [-0.6, -0.166], [-0.3, -0.176], [0, -0.17], [0.3, -0.176], [0.6, -0.166], [0.84, -0.158], [1.08, -0.2], [1.35, -0.31], [1.7, -0.53], [2.05, -0.76], [2.45, -1.02]];
export function bedY(x: number): number {
  for (let i = 1; i < BED.length; i++) if (x <= BED[i]![0]!) { const a = BED[i - 1]!, b = BED[i]!; return a[1]! + (b[1]! - a[1]!) * (x - a[0]!) / (b[0]! - a[0]!); }
  return -1.02;
}
/** Узкоколейный рельс 107 мм, правая половина снизу вверх; x от оси рельса. */
const HALF = [[0.046, -0.107], [0.0445, -0.0985], [0.018, -0.088], [0.0075, -0.079], [0.0065, -0.045], [0.0095, -0.034], [0.0245, -0.0285], [0.0255, -0.011], [0.0235, -0.0045], [0.0185, -0.0012], [0.009, -0.0001]];

export type Rnd = () => number;
export function random(seed: number): Rnd {
  let s = Math.imul(seed, 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type V3 = [number, number, number];

export class Shape {
  P: number[] = []; N: number[] = []; U: number[] = []; I: number[] = []; X: number[] = [];
  vert(p: V3, n: V3, u: number, v: number, info: V3): number { this.P.push(...p); this.N.push(...n); this.U.push(u, v); this.I.push(...info); return this.P.length / 3 - 1; }
  /** Сетка a×b вершин; f(i, j) даёт место, uv. Нормали по соседям. */
  grid(a: number, b: number, info: V3, f: (i: number, j: number) => { p: V3; u: number; v: number }, flip = false): void {
    const base = this.P.length / 3, pts = Array.from({ length: a * b }, (_, k) => f(k % a, (k / a) | 0)), at = (i: number, j: number) => pts[Math.min(b - 1, Math.max(0, j)) * a + Math.min(a - 1, Math.max(0, i))]!.p;
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) {
      const l = at(i - 1, j), r = at(i + 1, j), d = at(i, j - 1), t = at(i, j + 1), u: V3 = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], w: V3 = [t[0] - d[0], t[1] - d[1], t[2] - d[2]];
      const n: V3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], s = (flip ? -1 : 1) / (Math.hypot(...n) || 1), q = pts[j * a + i]!;
      this.vert(q.p, [n[0] * s, n[1] * s, n[2] * s], q.u, q.v, info);
    }
    for (let j = 0; j < b - 1; j++) for (let i = 0; i < a - 1; i++) { const k = base + j * a + i; if (flip) this.X.push(k, k + 1, k + a, k + 1, k + a + 1, k + a); else this.X.push(k, k + a, k + 1, k + 1, k + a, k + a + 1); }
  }
  /** Полоса вдоль z по ломаной [x, y][], слева направо сверху. Угол круче crease остаётся острым. */
  strip(prof: number[][], cuts: number, info: V3, crease = 0.8): void {
    const nr = prof.slice(1).map((b, i) => { const a = prof[i]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, l = Math.hypot(dx, dy); return [-dy / l, dx / l]; });
    let run = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i]!, b = prof[i + 1]!, n = nr[i]!, w = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), k = this.P.length / 3;
      const soft = (m?: number[]): V3 => { if (!m || m[0]! * n[0]! + m[1]! * n[1]! < crease) return [n[0]!, n[1]!, 0]; const x = m[0]! + n[0]!, y = m[1]! + n[1]!, l = Math.hypot(x, y); return [x / l, y / l, 0]; };
      const na = soft(nr[i - 1]), nb = soft(nr[i + 1]);
      for (let j = 0; j <= cuts; j++) { const z = LINK * j / cuts; this.vert([a[0]!, a[1]!, z], na, run, z, info); this.vert([b[0]!, b[1]!, z], nb, run + w, z, info); }
      for (let j = 0; j < cuts; j++) { const q = k + j * 2; this.X.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      run += w;
    }
  }
  /** Восемь углов: 0–3 низ, 4–7 верх, по кругу (−−, +−, ++, −+). Рёбра острые. */
  hexa(c: V3[], info: V3, bottom = false): void {
    for (const [a, b, d, e] of [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], ...(bottom ? [[0, 1, 2, 3]] : [])] as [number, number, number, number][]) {
      const p = c[a]!, q = c[b]!, r = c[e]!, u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1, m: V3 = [n[0] / l, n[1] / l, n[2] / l];
      const flat = Math.abs(m[1]) > 0.6, side = Math.abs(m[0]) > 0.6, k = [c[a]!, c[b]!, c[d]!, c[e]!].map((w) => this.vert(w, m, flat ? w[2] : side ? w[2] : w[0], flat ? w[0] : w[1], info));
      this.X.push(k[0]!, k[1]!, k[2]!, k[0]!, k[2]!, k[3]!);
    }
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, info: V3): void { this.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], info); }
  /** Гайка или головка болта на щеке рельса, ось по x. */
  bolt(x: number, dir: number, y: number, z: number, r: number, len: number, turn: number): void {
    const info: V3 = [M.iron, 0, 0], ring = Array.from({ length: 6 }, (_, i) => { const a = turn + i * Math.PI / 3; return [y + Math.sin(a) * r, z + Math.cos(a) * r] as const; }), c = this.vert([x + dir * len * 1.12, y, z], [dir, 0, 0], y, z, info);
    ring.forEach(([ay, az], i) => {
      const [by, bz] = ring[(i + 1) % 6]!, m = turn + (i + 0.5) * Math.PI / 3, n: V3 = [0, Math.sin(m), Math.cos(m)], q = [this.vert([x, ay, az], n, ay, az, info), this.vert([x, by, bz], n, by, bz, info), this.vert([x + dir * len, by, bz], n, by, bz, info), this.vert([x + dir * len, ay, az], n, ay, az, info)] as const;
      const f = [this.vert([x + dir * len, ay, az], [dir, 0, 0], ay, az, info), this.vert([x + dir * len, by, bz], [dir, 0, 0], by, bz, info)] as const;
      if (dir > 0) this.X.push(q[0], q[2], q[1], q[0], q[3], q[2], c, f[1], f[0]); else this.X.push(q[0], q[1], q[2], q[0], q[2], q[3], c, f[0], f[1]);
    });
  }
  build(): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry(), f = (k: string, a: number[], c: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(a), c));
    f('position', this.P, 3); f('normal', this.N, 3); f('uv', this.U, 2); f('info', this.I, 3); g.setIndex(this.X); return g;
  }
}

/** Подробность: 0 — под ногами, 1 — рядом, 2 — даль. */
export function link(lod: 0 | 1 | 2): InstancedBufferGeometry {
  const s = new Shape(), r = random(11), mid = (i: number) => (i + 0.5) * LINK / SLEEPERS;
  s.strip(lod < 1 ? BED : BED.filter((_, i) => (lod < 2 ? [0, 2, 3, 4, 5, 8, 11, 12, 13, 14, 16] : [0, 3, 5, 8, 11, 13, 16]).includes(i)), [12, 5, 2][lod]!, [M.gravel, 0, 0], 0.3);
  for (let i = 0; i < SLEEPERS; i++) {
    const z = mid(i), info: V3 = [M.wood, z, i + 1], hw = 0.1 + r() * 0.018;
    if (lod === 2) { s.box(-0.75, 0.75, -0.2, -0.107, z - hw, z + hw, info); continue; }
    // Верх и бока одной сеткой: края подгнили и осели, торцы разошлись.
    const nx = lod ? 5 : 10, prof = lod ? [[-1, -0.23], [-0.98, -0.118], [0, -0.106], [0.98, -0.118], [1, -0.23]] : [[-1, -0.23], [-1, -0.14], [-0.93, -0.112], [-0.4, -0.105], [0.35, -0.106], [0.92, -0.113], [1, -0.14], [1, -0.23]];
    const wob = Array.from({ length: nx * 2 }, () => r()), rot = [r() ** 3, r() ** 3], L0 = -0.75 - r() * 0.05, L1 = 0.75 + r() * 0.05;
    const at = (a: number, j: number) => {
      const t = a / (nx - 1), x = L0 + (L1 - L0) * t, [q, y] = prof[j] as [number, number], end = Math.max(0, 1 - Math.min(t, 1 - t) * 6), bad = rot[t < 0.5 ? 0 : 1]! * end, w = wob[a * 2 + (q > 0 ? 1 : 0)]!;
      return [x, y - (j > 0 && j < prof.length - 1 ? bad * 0.035 + (Math.abs(q) > 0.9 ? w * 0.012 : 0) : 0), z + q * hw * (1 - bad * 0.3) * (0.95 + w * 0.09)] as V3;
    };
    let run = 0; const vs = prof.map((p, j) => { if (j) { const o = prof[j - 1]!; run += Math.hypot((p[0]! - o[0]!) * hw, p[1]! - o[1]!); } return run; });
    s.grid(nx, prof.length, info, (a, j) => { const p = at(a, j); return { p, u: vs[j]!, v: p[0] }; });
    for (const e of [0, nx - 1]) { const n: V3 = [e ? 1 : -1, 0, 0], c = prof.map((_, j) => { const p = at(e, j); return s.vert(p, n, p[2], p[1] * 0.35, [M.wood, z, i + 1.5]); }); for (let j = 1; j < c.length - 1; j++) if (e) s.X.push(c[0]!, c[j]!, c[j + 1]!); else s.X.push(c[0]!, c[j + 1]!, c[j]!); }
  }
  for (const side of [-1, 1]) {
    const pick = lod === 0 ? HALF : lod === 1 ? HALF.filter((_, i) => [0, 2, 4, 6, 7, 9].includes(i)) : HALF.filter((_, i) => [0, 7, 9].includes(i)), c = side * RAIL_X;
    s.strip([...pick.map(([x, y]) => [-x!, y!]), ...pick.map(([x, y]) => [x!, y!]).reverse()].map(([x, y]) => [x! + c, y!]), lod === 2 ? 1 : 4, [M.rail, 0, 0], 0.55);
    if (lod === 2) continue;
    for (const o of [-1, 1]) {
      // Накладка на стыке звеньев: лежит в пазухе рельса.
      const a = c + o * 0.0065, b = c + o * 0.0185, x0 = Math.min(a, b), x1 = Math.max(a, b); s.box(x0, x1, -0.0855, -0.034, -0.23, 0.23, [M.plate, 0, 0]);
      if (lod === 0) for (const z of [-0.17, -0.065, 0.065, 0.17]) s.bolt(c + o * 0.0185, o, -0.06, z, o * side > 0 ? 0.0155 : 0.0135, o * side > 0 ? 0.017 : 0.009, r() * 3);
      for (let i = 0; i < SLEEPERS; i++) {
        const z = mid(i), info: V3 = [M.iron, z, i + 1], zz = z + o * side * 0.04, x = c + o * 0.051, up = r() * 0.012;
        if (lod === 0) { s.box(c + o * 0.061 - 0.042, c + o * 0.061 + 0.042, -0.111, -0.1, z - 0.075, z + 0.075, info); s.box(x - 0.011, x + 0.011, -0.11, -0.084 + up, zz - 0.011, zz + 0.011, info); s.box(x - o * 0.007 - 0.0145, x - o * 0.007 + 0.0145, -0.093 + up, -0.08 + up, zz - 0.015, zz + 0.015, info); }
        else if (o * side > 0) s.box(x - 0.017, x + 0.017, -0.112, -0.083, zz - 0.014, zz + 0.014, info);
      }
    }
  }
  return s.build();
}

/** Макушка и два кольца по пять вершин. */
const STONE = [[0, 1, 0], ...Array.from({ length: 5 }, (_, i) => [Math.sin(i * 1.2566) * 0.82, 0.52, Math.cos(i * 1.2566) * 0.82]), ...Array.from({ length: 5 }, (_, i) => [Math.sin(i * 1.2566 + 0.628), -0.35, Math.cos(i * 1.2566 + 0.628)])];

/** Метр насыпи: колотые камни и пучки травы. big — только крупные камни, для второго круга. */
export function rubble(big: boolean): InstancedBufferGeometry {
  const s = new Shape(), r = random(5), n = 104;
  for (let i = 0; i < n; i++) {
    const wide = r() < 0.6 ? (r() - 0.5) * 1.9 : Math.sign(r() - 0.5) * (0.85 + r() ** 1.5 * 1.35), size = 0.017 + r() ** 2 * 0.03, z = r(), a = r() * 6.283, tilt = (r() - 0.5) * 0.9, up = r(), sx = 0.85 + r() * 0.5, sz = 0.7 + r() * 0.35, sy = 0.5 + r() * 0.3, k = Array.from({ length: 11 }, r);
    if (Math.abs(Math.abs(wide) - RAIL_X) < 0.034 + size || (big && size < 0.026)) continue;
    const y = bedY(wide) + size * (up * 0.4 - 0.08), ca = Math.cos(a), sa = Math.sin(a), info: V3 = [M.stone, z, wide];
    // Галька из пяти граней по кругу, колотая: каждая вершина сдвинута по-своему. Низ в насыпи, его не рисуем.
    const id = STONE.map(([x, h, w], j) => {
      const g = 0.74 + 0.42 * k[j]!, X = x! * size * sx * g, Z = w! * size * sz * g, Y = h! * size * sy * g + X * tilt, l = Math.hypot(x! / sx, h! / sy, w! / sz), nx = x! / sx / l, nz = w! / sz / l;
      return s.vert([wide + X * ca + Z * sa, y + Y, z + Z * ca - X * sa], [nx * ca + nz * sa, h! / sy / l, nz * ca - nx * sa], X, Z, info);
    });
    for (let j = 0; j < 5; j++) { const m = (j + 1) % 5; s.X.push(id[0]!, id[1 + m]!, id[1 + j]!, id[1 + j]!, id[1 + m]!, id[6 + j]!, id[1 + m]!, id[6 + m]!, id[6 + j]!); }
  }
  if (!big) for (let t = 0; t < 9; t++) {
    const side = r() < 0.5 ? -1 : 1, x0 = t < 2 ? (r() - 0.5) * 0.6 : side * (1.05 + r() * 1.1), z0 = r(), tall = 0.07 + r() * 0.17, m = 7 + (r() * 5 | 0);
    for (let b = 0; b < m; b++) {
      const a = r() * 6.283, h = tall * (0.5 + r() * 0.6), lean = 0.25 + r() * 0.75, w = 0.0022 + r() * 0.0022, bx = x0 + Math.cos(a) * 0.02 * r(), bz = z0 + Math.sin(a) * 0.02 * r(), y = bedY(x0) - 0.01, cx = -Math.sin(a) * w, cz = Math.cos(a) * w, info: V3 = [M.grass, z0, x0], nn: V3 = [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4];
      const row = [0, 0.5, 1].map((q) => { const o = lean * h * q * q, yy = y + h * q * (1 - lean * 0.35 * q), p: V3 = [bx + Math.cos(a) * o, yy, bz + Math.sin(a) * o], f = 1 - q; return q < 1 ? [s.vert([p[0] - cx * (0.4 + f), p[1], p[2] - cz * (0.4 + f)], nn, 0, q, info), s.vert([p[0] + cx * (0.4 + f), p[1], p[2] + cz * (0.4 + f)], nn, 1, q, info)] : [s.vert(p, nn, 0.5, 1, info)]; });
      s.X.push(row[0]![0]!, row[0]![1]!, row[1]![0]!, row[0]![1]!, row[1]![1]!, row[1]![0]!, row[1]![0]!, row[1]![1]!, row[2]![0]!);
    }
  }
  return s.build();
}

/** Пролёт мостика, 4 м: две железные балки под рельсами, связи, мостки с перилами с одной стороны, деревянная опора. */
export function span(): InstancedBufferGeometry {
  const s = new Shape(), r = random(3), iron: V3 = [M.iron, 2, 0.6];
  for (const q of [-1, 1]) {
    const x = q * RAIL_X; s.box(x - 0.1, x + 0.1, -0.245, -0.225, 0, 4, iron); s.box(x - 0.008, x + 0.008, -0.66, -0.24, 0, 4, iron); s.box(x - 0.11, x + 0.11, -0.685, -0.662, 0, 4, iron);
    for (const z of [0.6, 1.6, 2.6, 3.6]) s.box(x - 0.09, x + 0.09, -0.66, -0.24, z - 0.006, z + 0.006, iron);
    // Нога опоры с развалом.
    const y0 = -0.95, y1 = -5.2, w = 0.11, a = q * 0.55, b = q * 1.35, i: V3 = [M.wood, 2, 1];
    s.hexa([[b - w, y1, 2 - w], [b + w, y1, 2 - w], [b + w, y1, 2 + w], [b - w, y1, 2 + w], [a - w, y0, 2 - w], [a + w, y0, 2 - w], [a + w, y0, 2 + w], [a - w, y0, 2 + w]], i);
    const c = q * 0.98, m = -2.9; s.hexa([[-c - 0.04, m - 0.1, 2 + q * 0.14], [-c + 0.04, m - 0.1, 2 + q * 0.14], [-c + 0.04, m - 0.1, 2 + q * 0.2], [-c - 0.04, m - 0.1, 2 + q * 0.2], [q * 0.6 - 0.04, -1.05, 2 + q * 0.14], [q * 0.6 + 0.04, -1.05, 2 + q * 0.14], [q * 0.6 + 0.04, -1.05, 2 + q * 0.2], [q * 0.6 - 0.04, -1.05, 2 + q * 0.2]], i);
  }
  s.box(-0.95, 0.95, -0.95, -0.69, 1.88, 2.12, [M.wood, 2, 1]); for (const z of [1, 3]) s.box(-0.4, 0.4, -0.5, -0.43, z - 0.03, z + 0.03, iron);
  for (const z of [0, 2]) { s.box(0.5, 1.42, -0.25, -0.17, z + 0.2, z + 0.29, iron); s.box(1.38, 1.43, -0.25, 0.92, z + 0.22, z + 0.27, iron); }
  for (const y of [0.4, 0.9]) s.box(1.39, 1.42, y, y + 0.035, 0, 4, iron);
  for (let i = 0; i < 17; i++) { if (i === 6) continue; const z = 0.12 + i * 0.235, g = r() * 0.012; s.box(0.82, 1.4 + r() * 0.06, -0.168 - g, -0.128 - g, z - 0.105, z + 0.105, [M.wood, z, i + 2]); }
  return s.build();
}
