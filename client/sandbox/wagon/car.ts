/** Заготовка вагона по размерам montage-wagon. Ноль — верх рельса. Уйдёт, когда ляжет assets/models/wagon.glb. */
import { DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type Material } from 'three';
import { Geo, V, curve, rng } from './geo.ts';
import { mat } from './mats.ts';

const FL = 1.05, X = 1.15, Z = 4.3, WZ = [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5], PZ = [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2], W2 = 0.425, Y0 = 0.85, Y1 = 1.65;
const ceil = (x: number) => 1.99 + 0.36 * Math.sqrt(Math.max(0, 1 - (x / 1.2) ** 2));
export interface Car { root: Group; panes: Mesh[]; bulb: MeshStandardMaterial; milk: MeshStandardMaterial }

export function standIn(): Car {
  const root = new Group(), r = rng(33), wood = new Geo(), floor = new Geo(), skin = new Geo(), white = new Geo(), metal = new Geo(), cloth = new Geo(), up = new Matrix4().makeTranslation(0, FL, 0);
  for (const g of [wood, floor, skin, white, metal, cloth]) g.at(up);
  const t = (g: Geo, v = 0.12) => { g.tint = 1 + (r() - 0.5) * 2 * v; return g; };
  for (const s of [-1, 1]) {
    const b = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f = 0.004, v = 0.12) => t(wood, v).box(s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, y0, y1, z0, z1, f);
    for (let z = -Z; z < Z - 0.02; z += 0.12) b(X - 0.012, X + 0.02, 0.1, 0.77, z, Math.min(Z, z + 0.1185), 0.005);
    b(X - 0.028, X, 0, 0.13, -Z, Z, 0.006); b(X - 0.036, X, 0.757, 0.813, -Z, Z, 0.008); b(X + 0.02, X + 0.03, 0.7, 0.86, -Z, Z); b(X - 0.004, X + 0.05, Y1 + 0.03, 2.0, -Z, Z, 0.002, 0.03); b(X - 0.022, X, Y1 + 0.052, Y1 + 0.097, -Z, Z, 0.006); for (const [c, d] of [[0.03, 1.985], [0.055, 2.01], [0.085, 2.045], [0.12, 2.085]] as const) b(X - c, X + 0.05, d - 0.02, d + 0.06, -Z, Z, 0.012, 0.02);
    for (const w of WZ) {
      for (const k of [-1, 1]) b(X - 0.026, X + 0.05, Y0 - 0.02, Y1 + 0.03, w + k * (W2 + 0.012) - 0.017, w + k * (W2 + 0.012) + 0.017, 0.006);
      b(X - 0.026, X + 0.05, Y1, Y1 + 0.03, w - W2 - 0.03, w + W2 + 0.03, 0.006); b(X - 0.062, X + 0.05, Y0 - 0.026, Y0 + 0.006, w - W2 - 0.055, w + W2 + 0.055, 0.009);
      for (const k of [-1, 1]) b(X + 0.02, X + 0.055, Y0 + 0.006, Y1 - 0.006, w + k * 0.391 - 0.026, w + k * 0.391 + 0.026, 0.006);
      b(X + 0.02, X + 0.055, Y0 + 0.006, Y0 + 0.07, w - 0.366, w + 0.366, 0.006); b(X + 0.02, X + 0.055, Y1 - 0.058, Y1 - 0.004, w - 0.366, w + 0.366, 0.006);
      white.tint = 0.9; white.box(s > 0 ? X - 0.01 : -X, s > 0 ? X : -X + 0.01, 1.775, 1.955, w - 0.59, w + 0.59, 0.003);
      // занавеска с перехватом
      for (const k of [-1, 1]) { const P: Vector3[][] = []; for (let i = 0; i <= 22; i++) { const u = i / 22, col: Vector3[] = []; for (let j = 0; j <= 9; j++) { const q = j / 9, wide = q < 0.56 ? 0.2 - (0.145 * q) / 0.56 : 0.055 + 0.07 * ((q - 0.56) / 0.44), f = Math.sin(u * 22 + w * 5 + Math.sin(q * 3) * 0.5) * 0.012; col.push(V(s * (X - 0.052 - f), Y1 + 0.04 - q * 0.8, w + k * (0.475 - u * wide))); } P.push(col); } sheet(cloth, P, 0.8); }
      metal.tint = 1; metal.tube([V(s * (X - 0.05), Y1 + 0.03, w - 0.5), V(s * (X - 0.05), Y1 + 0.03, w + 0.5)], 0.006, 8);
    }
    for (const p of PZ.slice(1, -1)) { b(X, X + 0.02, Y0 - 0.02, Y1 + 0.04, p - 0.26, p + 0.26, 0.002); for (const k of [-1, 1]) b(X - 0.016, X + 0.002, Y0 + 0.01, Y1 - 0.01, p + k * 0.185 - 0.027, p + k * 0.185 + 0.027, 0.005); b(X - 0.012, X + 0.004, 0.92, 1.58, p - 0.135, p + 0.135, 0.011); }
    // полка с сеткой
    for (const [y, x, q] of [[1.8, 0.29, 0.01], [1.855, 0.29, 0.007], [1.788, 0.16, 0.006]] as const) metal.tube([V(s * (X - x), y, -1.4), V(s * (X - x), y, 4.26)], q, 8);
    for (const p of PZ) if (p > -1.6) metal.tube(curve([V(s * X, 1.788, p), V(s * (X - 0.28), 1.788, p), V(s * (X - 0.306), 1.82, p), V(s * (X - 0.296), 1.86, p)], 10), 0.008, 7);
  }
  for (let x = -1.08; x < 1.07; x += 0.09) { const a = x + 0.0015, c = x + 0.0885, y = Math.min(ceil(a), ceil(c)); t(white, 0.05).box(a, c, y - 0.004, y + 0.03, -Z, Z, 0.005); }
  t(wood).box(-0.15, 0.15, ceil(0) - 0.02, ceil(0) + 0.01, -Z, Z, 0.006);
  for (const p of PZ) for (let i = 0; i < 14; i++) { const a = -1.1 + (i * 2.2) / 14, c = a + 2.2 / 14, y = (ceil(a) + ceil(c)) / 2, m = new Matrix4().makeRotationZ(Math.atan2(ceil(c) - ceil(a), c - a)).setPosition((a + c) / 2, FL + y - 0.018, Math.max(-Z + 0.03, Math.min(Z - 0.03, p))); wood.tint = 1; wood.at(m).box(-0.083, 0.083, -0.02, 0.02, -0.03, 0.03, 0.006); } wood.at(up);
  for (let x = -X; x < X; x += 0.128) { floor.tint = (0.75 + 0.4 * Math.exp(-((x / 0.3) ** 4))) * (0.92 + r() * 0.16); floor.box(x + 0.001, x + 0.127, -0.03, 0, -Z, Z, 0.003); }
  // торцы: проём, дверь, филёнки
  for (const s of [-1, 1]) { const z = s * Z, d = (x0: number, x1: number, y0: number, y1: number, th: number) => t(wood).box(x0, x1, y0, y1, s > 0 ? z - th : z - 0.01, s > 0 ? z + 0.01 : z + th, 0.007); for (const k of [-1, 1]) { const q = (a: number, c: number) => (k > 0 ? [a, c] : [-c, -a]) as [number, number]; d(...q(0.35, X), 0, 2.3, 0.004); d(...q(0.35, 0.43), 0, 1.99, 0.04); d(...q(0.47, 1.03), 0.16, 0.72, 0.016); d(...q(0.47, 1.03), 0.89, 1.83, 0.016); d(...q(0.43, X), 0.75, 0.85, 0.026); d(...q(0.245, 0.345), 0, 1.93, 0.02); } d(-0.45, 0.45, 1.945, 2.035, 0.045); d(-1.1, 1.1, 2.03, 2.4, 0.006); d(-0.25, 0.25, 0, 0.8, 0.018); d(-0.25, 0.25, 1.83, 1.94, 0.02); }
  // скамьи: боковина, подушки
  const bench = (s: number, z: number, f: number, k: number) => {
    const x0 = s < 0 ? -X + 0.012 : 0.3, x1 = s < 0 ? -0.3 : X - 0.012, xm = (x0 + x1) / 2, edge = s < 0 ? x1 : x0;
    t(wood).box(x0, x1, 0.35, 1.12, z - 0.02, z + 0.02, 0.004); t(wood).box(x0, x1, 1.09, 1.145, z - 0.05, z + 0.05, 0.016); t(wood).box(edge - 0.017, edge + 0.017, 0.3, 1.15, z - 0.07, z + 0.07, 0.008); metal.tint = 0.9; metal.tube(curve([V(edge, 1.13, z - 0.05), V(edge, 1.2, z - 0.045), V(edge, 1.215, z), V(edge, 1.2, z + 0.045), V(edge, 1.13, z + 0.05)], 12), 0.008, 8);
    for (const [q, on] of [[1, f], [-1, k]] as const) { if (!on) continue; const a = z + q * 0.02, c = z + q * 0.47; t(wood).box(edge - 0.017, edge + 0.017, 0, 0.6, Math.min(a, c), Math.max(a, c), 0.008); t(wood).box(x0, x1, 0.33, 0.42, c - 0.013, c + 0.013, 0.006); cushion(skin, xm, (x1 - x0) - 0.05, 0.37, z + q * 0.245, 0.43, 0.105, r); back(skin, xm, (x1 - x0) - 0.05, 0.52, 1.07, z + q * 0.022, q, r); }
  };
  for (const [z, f, k] of [[4.17, 0, 1], [2.8, 1, 1], [1.4, 1, 1], [0, 1, 1], [-1.4, 0, 1]] as const) bench(-1, z, f, k);
  for (const [z, f, k] of [[2.8, 0, 1], [1.4, 1, 1], [0, 1, 1], [-1.4, 1, 1], [-2.8, 1, 0]] as const) bench(1, z, f, k);
  for (const [s, z] of [[-1, 2.1], [1, 2.1], [-1, 0.7], [1, -0.7]] as const) { t(wood).box(s < 0 ? -X : X - 0.335, s < 0 ? -X + 0.335 : X, 0.694, 0.716, z - 0.18, z + 0.18, 0.007); for (const k of [-1, 1]) metal.tube(curve([V(s * (X - 0.02), 0.46, z + k * 0.12), V(s * (X - 0.1), 0.54, z + k * 0.12), V(s * (X - 0.27), 0.69, z + k * 0.12)], 6), 0.007, 6); }
  // светильники
  const bulb = new MeshStandardMaterial({ color: '#201408', emissive: '#ffbf7a', emissiveIntensity: 22, roughness: 0.2 }), milk = new MeshStandardMaterial({ color: '#6a5a44', emissive: '#ffb065', emissiveIntensity: 1.5, roughness: 0.25, side: DoubleSide }), lit = new Geo(), shade = new Geo(); lit.at(up); shade.at(up);
  for (const z of [2.1, -2.1]) { const y = ceil(0) - 0.014, m = new Matrix4().makeTranslation(0, FL + y, z); metal.tint = 1; metal.at(m).lathe([[0, -0.05], [0.02, -0.05], [0.024, -0.035], [0.06, -0.012], [0.066, 0]], 20); white.tint = 1.1; white.at(m).lathe([[0.022, -0.05], [0.05, -0.052], [0.108, -0.077], [0.168, -0.118], [0.17, -0.121], [0.168, -0.112], [0.11, -0.07], [0.05, -0.046], [0.02, -0.04]], 32); lit.at(m).lathe([[0.0005, -0.165], [0.018, -0.16], [0.029, -0.145], [0.031, -0.13], [0.026, -0.112], [0.016, -0.092], [0.0145, -0.075]], 18); }
  for (const [s, z] of [[-1, 2.8], [1, 2.8], [1, 0], [-1, -2.8]] as const) { metal.at(up).tube(curve([V(s * (X - 0.02), 1.39, z), V(s * (X - 0.08), 1.365, z), V(s * (X - 0.115), 1.365, z), V(s * (X - 0.125), 1.39, z), V(s * (X - 0.125), 1.43, z)], 14), 0.0065, 8); const m = new Matrix4().makeTranslation(s * (X - 0.125), FL + 1.44, z); metal.at(m).lathe([[0.007, -0.03], [0.02, -0.022], [0.024, -0.008], [0.024, 0.006]], 14); shade.at(m).lathe([[0.021, 0.004], [0.034, 0.018], [0.043, 0.042], [0.045, 0.066], [0.05, 0.088], [0.062, 0.106], [0.066, 0.112]], 24); }
  const ao = (x: number, y: number, z: number) => { const h = y - FL, w = X - Math.abs(x); return (0.62 + 0.38 * Math.min(1, h / 0.35)) * (0.7 + 0.3 * Math.min(1, Math.max(0, w) / 0.12 + 0.55)) * (h > 1.9 ? 1 - (h - 1.9) * 0.35 : 1) * (0.94 + 0.06 * Math.sin(x * 9 + z * 5) * Math.sin(y * 7 - z * 3)); };
  const put = (g: Geo, m: Material) => { const o = new Mesh(g.shade(ao).build(), m); o.castShadow = o.receiveShadow = true; root.add(o); };
  put(wood, mat('veneer', { gain: 1.7 })); put(floor, mat('floor', { gain: 1.3 })); put(skin, mat('leather', { color: '#e6cdbb', gain: 1.5, rough: 0.74 })); put(white, mat('enamel')); put(metal, mat('brass')); put(cloth, mat('cloth', { color: '#7a3a30', two: true }));
  root.add(new Mesh(lit.build(), bulb), new Mesh(shade.build(), milk));
  const panes = [-1, 1].map((s) => { const m = new Mesh(new PlaneGeometry(2 * Z, 0.72)); m.rotation.y = (-s * Math.PI) / 2; m.position.set(s * 1.18, FL + 1.25, 0); m.name = 'glass.windows'; root.add(m); return m; });
  return { root, panes, bulb, milk };
}
function sheet(g: Geo, P: Vector3[][], uv: number) {
  const n = P.length, m = P[0]!.length, a = new Vector3(), b = new Vector3(), id: number[][] = [];
  for (let i = 0; i < n; i++) { id.push([]); for (let j = 0; j < m; j++) { a.subVectors(P[Math.min(n - 1, i + 1)]![j]!, P[Math.max(0, i - 1)]![j]!); b.subVectors(P[i]![Math.min(m - 1, j + 1)]!, P[i]![Math.max(0, j - 1)]!); a.cross(b).normalize(); const p = P[i]![j]!; id[i]!.push(g.v(p.x, p.y, p.z, a.x, a.y, a.z, (i / n) * 0.42 * uv, (j / m) * 0.8 * uv, 0.8 + 0.3 * Math.sin(i * 1.3))); } }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) g.quad(id[i]![j]!, id[i + 1]![j]!, id[i + 1]![j + 1]!, id[i]![j + 1]!);
}
/** Продавленная подушка: края круглые, середина просела. */
function cushion(g: Geo, cx: number, w: number, y: number, cz: number, d: number, h: number, r: () => number) {
  const N = 26, M = 16, id: number[][] = [], q = (t: number, L: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(t) - 1 + 0.07 / L) / (0.07 / L)) ** 2)), sx = (r() - 0.5) * 0.3, dip = 0.02 + r() * 0.02;
  const H = (u: number, v: number) => h - 0.04 + 0.04 * Math.min(q(u, w), q(v, d)) + 0.014 * (1 - u * u) * (1 - v * v) - dip * Math.exp(-((u * w / 2 - sx) ** 2 + (v * d / 2) ** 2) / 0.022) + 0.004 * Math.sin(u * 13 + v * 5) * Math.sin(v * 9 - u * 4);
  grid(g, N, M, (u, v) => [cx + (u * w) / 2, y + H(u, v), cz + (v * d) / 2], (u, v) => 0.95 + 0.4 * Math.exp(-((u - sx) ** 2 + v * v) * 2.5) - 0.3 * (Math.abs(v) > 0.93 ? 1 : 0), id, false);
}
function back(g: Geo, cx: number, w: number, y0: number, y1: number, z: number, s: number, r: () => number) {
  const id: number[][] = [], d = y1 - y0, q = (t: number, L: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(t) - 1 + 0.06 / L) / (0.06 / L)) ** 2)), o = r();
  const H = (u: number, v: number) => 0.055 * Math.min(q(u, w), q(v, d)) + 0.008 * (1 - v * v) - 0.013 * [-0.5, 0, 0.5].reduce((a, c) => a + Math.exp(-((((u - c) * w) / 0.024) ** 2)), 0) + 0.003 * Math.sin(u * 17 + o * 6) * Math.sin(v * 7);
  grid(g, 40, 12, (u, v) => [cx + (u * w) / 2, (y0 + y1) / 2 + (v * d) / 2, z + s * (H(u, v) + 0.03 * (1 - (v + 1) / 2))], (_, v) => 0.95 + 0.3 * Math.exp(-((v - 0.5) ** 2) * 8), id, s > 0);
}
function grid(g: Geo, N: number, M: number, f: (u: number, v: number) => [number, number, number], c: (u: number, v: number) => number, id: number[][], flip: boolean) {
  const a = new Vector3(), b = new Vector3(), e = 0.004;
  for (let i = 0; i <= N; i++) { id.push([]); for (let j = 0; j <= M; j++) { const k = (t: number) => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.6), u = k((i / N) * 2 - 1), v = k((j / M) * 2 - 1), p = f(u, v); a.set(...f(u + e, v)).sub(b.set(...f(u - e, v))); const t = new Vector3(...f(u, v + e)).sub(b.set(...f(u, v - e))); if (flip) a.cross(t); else a.copy(t.cross(a)); a.normalize(); id[i]!.push(g.v(...p, a.x, a.y, a.z, p[0] * 1, p[1] + p[2], c(u, v))); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) if (flip) g.quad(id[i]![j]!, id[i + 1]![j]!, id[i + 1]![j + 1]!, id[i]![j + 1]!); else g.quad(id[i]![j]!, id[i]![j + 1]!, id[i + 1]![j + 1]!, id[i + 1]![j]!);
}
