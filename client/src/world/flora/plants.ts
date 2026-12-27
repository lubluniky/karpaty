/** Породы карпатского леса. Строятся кодом в двух уровнях; скелет от зерна варианта, поэтому упрощённая ель повторяет полную. */
import { IcosahedronGeometry, Vector3 } from 'three';
import { Mesh3, type V } from './mesh.ts';
import { clamp, fbm, mix, rng, smooth, type Rnd } from './rand.ts';
import { CUT, STUMP_H } from './material.ts';
import { LAYER } from './textures.ts';

const { bark: BARK, rock: ROCK, moss: MOSS, bough: BOUGH, under: UNDER } = LAYER;
const v3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), UP = v3(0, 1, 0);
type Rect = [number, number, number, number];
const TOP: Rect = [0.004, 0.996, 0.496, 0.006], HANG: Rect = [0.506, 0.996, 0.998, 0.006];

/** Вырезы слоя under: [u слева, v сверху, u справа, v снизу]. */
const FROND = [0, 1, 2, 3].map((i) => [i / 8 + 0.004, 0.012, (i + 1) / 8 - 0.004, 0.496] as Rect);
const GRASS: Rect[] = [[0.505, 0.01, 0.745, 0.249], [0.755, 0.01, 0.995, 0.249]], TUFT: Rect = [0.504, 0.3, 0.746, 0.499], BILB: Rect = [0.755, 0.262, 0.996, 0.499], TWIGS: Rect = [0.004, 0.5, 0.496, 0.998];
const SORREL: Rect = [0.504, 0.504, 0.746, 0.746], LITTER: Rect = [0.754, 0.504, 0.996, 0.746];

// ---------- ель ----------
export const SPRUCE = [
  { H: 26, R: 0.33, live: 0.3, n: 92, spread: 3.3, dead: 34 }, { H: 22, R: 0.27, live: 0.36, n: 78, spread: 2.7, dead: 30 },
  { H: 19, R: 0.2, live: 0.46, n: 56, spread: 2.0, dead: 34 }, { H: 17, R: 0.24, live: 2, n: 0, spread: 0, dead: 52 },
  // опушка: 4 — лапы ярусами почти от земли, 5 — у самых рельсов, крона начинается выше паровоза
  { H: 23, R: 0.31, live: 0.075, n: 125, spread: 3.3, dead: 9, tier: 5, sag: 0.54 }, { H: 24, R: 0.29, live: 0.27, n: 95, spread: 3, dead: 18, tier: 5, sag: 0.4 },
] as { H: number; R: number; live: number; n: number; spread: number; dead: number; tier?: number; sag?: number }[];
/** Лапа: пологая карта сверху и занавеска свисающих веток под ней. */
function bough(m: Mesh3, r: Rnd, at: Vector3, az: number, len: number, drop: number, kH: number, lod: 0 | 1, wide: number, hang = 1) {
  const seg = lod ? 2 : 3, ca = Math.cos(az), sa = Math.sin(az), rows: Vector3[] = [], ph = r();
  for (let i = 0; i <= seg; i++) { const q = i / seg, x = q * len * (1 - 0.1 * drop * q); rows.push(v3(at.x + ca * x, at.y - len * drop * (q * 0.95 - 0.5 * q * q * q), at.z + sa * x)); }
  const lat = v3(-sa, 0, ca), nrm = (p: Vector3, o: Vector3) => o.set((p.x - at.x) * 0.34 / len + ca * 0.18, 0.85, (p.z - at.z) * 0.34 / len + sa * 0.18).normalize();
  const w = len * 0.3 * wide, roll = (r() - 0.5) * 0.35, info = (k: number): V => ({ ao: mix(0.36, 1, (k / seg) ** 0.7), flutter: 0.1 + 0.5 * (k / seg), phase: ph, bend: at.y / kH });
  for (const s of [-1, 1]) {
    // две половины с перегибом по стеблю
    const side = lat.clone().multiplyScalar(s * w / 2).add(v3(0, (-0.3 + s * roll) * w / 2, 0)), mid = rows.map((p) => p.clone().add(side)), um = 0.25, ue = s < 0 ? TOP[0] : TOP[2];
    m.strip(mid, side, BOUGH, [um, TOP[1], ue, TOP[3]], nrm, info);
  }
  const hw = len * (lod ? 0.3 : 0.26) * (0.8 + r() * 0.5) * wide * hang, down = v3(lat.x * (r() - 0.5) * 0.35, -1, lat.z * (r() - 0.5) * 0.35).normalize().multiplyScalar(hw / 2);
  m.strip(rows.map((p) => p.clone().add(down)), down, BOUGH, HANG, (p, o) => o.set(p.x - at.x + ca, 0.4, p.z - at.z + sa).normalize(), (k) => { const q = info(k); q.ao! *= 0.8; q.flutter! *= 1.4; return q; });
}
export function spruce(v: number, lod: 0 | 1): Mesh3 {
  const S = SPRUCE[v]!, m = new Mesh3(), r = rng(40 + v * 19), kH = 28, a0 = r() * 6.28, sw = 0.12 + r() * 0.2, P = v3();
  const at = (y: number, o: Vector3) => { const t = y / S.H; return o.set(Math.cos(a0) * (sw * Math.sin(t * 5) + t * t * 0.5), y, Math.sin(a0) * (sw * Math.sin(t * 4 + 1) - sw * 0.84)); }, rad = (y: number) => S.R * (1 - clamp(y / S.H)) ** 0.9 + 0.015;
  const ys = lod ? [-0.4, 0.7, CUT, 4, S.H * 0.5, S.H] : [-0.4, 0, 0.14, 0.34, 0.8, CUT, 1.3, 1.8, 3, 5, 8, 12, S.H * 0.7, S.H], pts = ys.map((y) => at(y, v3())), rr = ys.map((y) => rad(Math.max(0, y)) * (lod ? 0.95 : 1));
  const lobes = 4 + (v % 2), p0 = r() * 6;
  m.tube(pts, rr, lod ? 6 : 14, BARK, {
    reps: 2, vLen: 1.15, at: (i) => { const y = ys[i]!; return { ao: mix(0.42, 1, smooth(-0.1, 0.8, y)), bend: y / kH, mark: 0.95 * (1 - smooth(0.05, 1.5, y)) + 0.16 }; },
    bump: (i, a) => { const y = Math.max(0, ys[i]!), f = Math.exp(-y / 0.3); return 1 + f * (0.42 + 0.5 * Math.max(0, Math.sin(a * lobes + p0)) ** 1.5) + (lod ? 0 : 0.045 * Math.sin(a * 3 + y * 1.3) + 0.03 * Math.sin(a * 7 + y * 4)); },
  });
  // сухие обломанные сучья
  const y1 = Math.min(S.H * 0.93, S.H * S.live + 1.5);
  for (let i = 0; i < S.dead; i++) {
    const y = mix(v === 3 ? 1.5 : 1.15, y1, ((i + r() * 0.8) / S.dead) ** 1.15), a = i * 2.4 + r() * 1.4, l = 0.1 + r() ** 2.1 * (v === 3 ? 2.1 : 1.55) * (0.55 + 0.6 * smooth(1.5, 6, y)), d = -0.12 - r() * 0.45, k = r(), q = r(), big = l > 0.45, seg = lod ? 1 : big ? 4 : 2, w = 0.009 + 0.012 * k + 0.006 * l, j0 = r(), j1 = r();
    if (lod && (l < 0.7 || i % 2)) continue; at(y, P); const R = rad(y), p = v3(P.x + Math.cos(a) * R * 0.75, P.y, P.z + Math.sin(a) * R * 0.75), pts2 = [p.clone()], w2 = [w * 1.5]; let an = a, dy = d * 0.4 + 0.1;
    for (let s = 1; s <= seg; s++) { an += (r() - 0.5) * 0.5; dy += (d - dy) * 0.5 + (r() - 0.5) * 0.24; p.x += Math.cos(an) * l / seg; p.z += Math.sin(an) * l / seg; p.y += dy * l / seg; pts2.push(p.clone()); w2.push(w * (1 - 0.72 * s / seg)); }
    m.tube(pts2, w2, lod || !big ? 3 : 4, BARK, { reps: 0.25, vLen: 0.9, at: () => ({ ao: 0.7, bend: y / kH, mark: 0.34 }) });
    if (big) for (let s = 0; s < (l > 1 ? 2 : 1); s++) {
      const z = l * (0.75 + 0.5 * j0) * (s ? 0.7 : 1), b0 = pts2[Math.max(0, pts2.length - 2 - s)]!, aa = an + (s ? 0.8 : -0.15) * (j1 > 0.5 ? 1 : -1), side = v3(-Math.sin(aa), (q - 0.5) * 1.3, Math.cos(aa)).normalize().multiplyScalar(z * 0.4), end = v3(b0.x + Math.cos(aa) * z, b0.y + z * (d - 0.1), b0.z + Math.sin(aa) * z);
      m.strip([end, b0.clone()], side, UNDER, TWIGS, (_, o) => o.set(Math.cos(aa) * 0.4, 0.8, Math.sin(aa) * 0.4).normalize(), () => ({ ao: 0.6, flutter: 0.1, phase: k, bend: y / kH }));
    }
  }
  // опушечная: свет сбоку, поэтому ярусы целые, нижние лапы длинные, тяжёлые и висят
  if (S.tier) for (let i = 0; i < S.n; i++) {
    const T = S.n / S.tier, k = Math.floor(i / S.tier), j = i % S.tier, f = (k + 0.5) / T, y = mix(S.live, 0.985, (k / T) ** 0.94) * S.H + (r() - 0.5) * 0.24, az = k * 2.1 + j * 6.283 / S.tier + (r() - 0.5) * 0.55, len = S.spread * ((1 - f) ** 0.82 * 0.9 + 0.1) * Math.min(1, 0.8 + f * 3) * (0.78 + r() * 0.34), drop = mix(S.sag!, -0.3, f ** 0.8) + (r() - 0.5) * 0.16, wd = 1.3 + r() * 0.35; at(y, P);
    if (lod && (i * 2) % 5 > 1) continue; bough(m, r, P, az, lod ? len * 1.06 : len, drop, kH, lod, lod ? wd * 1.45 : wd, lod ? 0.42 : 0.5);
  }
  else for (let i = 0; i < S.n; i++) {
    const f = (i + r() * 0.6) / S.n, y = mix(S.live, 0.985, f ** 0.92) * S.H, az = i * 2.4 + r() * 0.7, shape = (1 - f) ** 0.72 * smooth(-0.1, 0.13, f) * 0.92 + 0.1, len = S.spread * shape * (0.72 + r() * 0.5), drop = mix(0.62, -0.25, smooth(0.1, 1, f)) + (r() - 0.5) * 0.2, wd = 1 + r() * 0.3; at(y, P);
    if (lod && i % 3) continue; bough(m, r, P, az, lod ? len * 1.12 : len, drop, kH, lod, lod ? wd * 2 : wd * 1.12);
  }
  return m;
}
/** Молодая ёлка: мутовки неровные, между ними мелочь, низ редеет без света, ствол кривоват. 2 — чахлая, почти голая. */
export function sapling(v: number, lod: 0 | 1): Mesh3 {
  const m = new Mesh3(), r = rng(80 + v * 7), H = [3.6, 2, 4.6][v]!, W = [0.36, 0.44, 0.31][v]!, a0 = r() * 6.28, P = v3(), kink = 0.05 * H;
  const at = (y: number, o: Vector3) => { const t = y / H; return o.set(Math.cos(a0) * kink * Math.sin(t * 3.6), y, Math.sin(a0) * kink * Math.sin(t * 4.4 + 0.4) - kink * 0.39 * Math.sin(a0)); };
  const ys = lod ? [-0.2, H * 0.5, H] : [-0.2, H * 0.12, H * 0.3, H * 0.5, H * 0.75, H]; m.tube(ys.map((y) => at(y, v3())), ys.map((y) => 0.02 * H * (1 - Math.max(0, y) / H) ** 0.8 + 0.006), lod ? 3 : 6, BARK, { reps: 0.5, at: (i) => ({ ao: 0.6, bend: Math.max(0, ys[i]!) / 28 }) });
  const rows = [8, 6, 9][v]!; let y = H * (v === 2 ? 0.22 : 0.07), n = 0;
  for (let k = 0; k < rows; k++) {
    const f = y / H, c = 3 + ((r() * 3) | 0), turn = r() * 6.28, fat = 0.75 + r() * 0.5;
    for (let j = 0; j < c; j++) {
      const len = (H * W * (1 - f) ** 0.75 * fat + 0.1) * (0.6 + r() * 0.6), az = turn + j * 6.283 / c + (r() - 0.5) * 0.9, yy = Math.min(H * 0.98, y + (r() - 0.5) * H * (v === 2 ? 0.16 : 0.09)), drop = mix(v === 2 ? 0.75 : 0.5, -0.65, f) + (r() - 0.5) * 0.55, wd = 1.2 + r() * 0.4; at(yy, P);
      if (!lod || n % 2 === 0) bough(m, r, P, az, len, drop, 28, 1, lod ? wd * 1.5 : wd); n++;
    }
    y += (H * 0.96 - y) * (0.17 + r() * 0.1);
  }
  at(H * 0.93, P); bough(m, r, P, a0, H * 0.12, -1.6, 28, 1, 0.9); return m;
}

// ---------- подлесок ----------
export function fern(v: number): Mesh3 {
  const m = new Mesh3(), r = rng(120 + v), lite = v === 2, n = [9, 7, 6][v]!;
  for (let i = 0; i < n; i++) {
    const a = i * (6.283 / n) + (r() - 0.5) * 0.6, L = [0.92, 0.68, 0.98][v]! * (0.75 + r() * 0.4), e = 1.12 - r() * 0.35, ca = Math.cos(a), sa = Math.sin(a), rows: Vector3[] = [], seg = lite ? 2 : 4, w = L * (lite ? 0.17 : 0.13) + 0.012; let x = 0.02, y = -0.02, q = e;
    for (let k = 0; k <= seg; k++) { rows.unshift(v3(ca * x, y, sa * x)); x += Math.cos(q) * L / seg; y += Math.sin(q) * L / seg; q -= (0.42 + r() * 0.12) * (0.6 + k * 0.28) * (lite ? 2.2 : 1); }
    const tw = (r() - 0.5) * 0.7, ph = r();
    m.strip(rows, v3(-sa * w, tw * w, ca * w), UNDER, FROND[(r() * 4) | 0]!, (p, o) => o.set(p.x * 0.55, 0.8, p.z * 0.55).normalize(), (k, p) => ({ ao: mix(1, 0.35, (k / seg) ** 1.4), flutter: 0.35 * (1 - k / seg), phase: ph, bend: p.y * 0.08, push: clamp(p.y * 1.6) }));
  }
  return m;
}
const star = (rc: (i: number) => Rect, n: number, w: number, h: number, lean: number, seed: number, dark = 0.3): Mesh3 => {
  const m = new Mesh3(), r = rng(seed);
  for (let i = 0; i < n; i++) { const a = (i / n) * 3.1416 + r() * 0.5, ox = (r() - 0.5) * w * 0.5, oz = (r() - 0.5) * w * 0.5, l = (r() - 0.5) * lean, k = 0.8 + r() * 0.35, ph = r(); m.strip([v3(ox - Math.sin(a) * l, h * k, oz + Math.cos(a) * l), v3(ox, -0.03, oz)], v3(Math.cos(a) * w / 2, (r() - 0.5) * w * 0.3, Math.sin(a) * w / 2), UNDER, rc(i), (p, o) => o.set(p.x, h * 1.3, p.z).normalize(), (q) => ({ ao: q ? dark : 1, flutter: q ? 0 : 0.3, phase: ph, bend: q ? 0 : 0.03, push: q ? 0 : 0.8 })); }
  return m;
};
export const bilberry = () => star(() => BILB, 6, 0.6, 0.3, 0.3, 130, 0.55);
export const grass = () => star((i) => GRASS[i % 2]!, 3, 0.5, 0.38, 0.2, 131, 0.25);
export const tuft = () => star(() => TUFT, 4, 0.4, 0.12, 0.1, 132, 0.45);
export function flat(v: number): Mesh3 {
  const m = new Mesh3(), s = v ? 0.2 : 0.3; m.strip([v3(0, 0.035, -s), v3(0, 0.035, s)], v3(s, 0, 0), UNDER, v ? SORREL : LITTER, (_, o) => o.copy(UP), () => ({ ao: 0.8, flutter: v ? 0.04 : 0, push: v ? 0.2 : 0 }));
  if (v) m.strip([v3(0.1, 0.07, -s * 0.8), v3(0.08, 0.05, s * 0.8)], v3(s * 0.8, 0.02, s * 0.3), UNDER, SORREL, (_, o) => o.copy(UP), () => ({ ao: 1, flutter: 0.06, push: 0.3 }));
  return m;
}

// ---------- камни, бревно, пень ----------
export function rock(v: number): Mesh3 {
  const m = new Mesh3(), parts = ([
    [[0, 0.42, 0, 1.0, 0.78, 0.82, 1], [0.85, 0.12, 0.45, 0.42, 0.34, 0.36, 2]], [[0, 0.62, 0, 0.8, 1.0, 0.72, 3], [-0.62, 0.2, 0.42, 0.52, 0.42, 0.44, 4]],
    [[0, 0.3, 0, 1.2, 0.56, 0.86, 5]], [[0, 0.36, 0, 0.72, 0.62, 0.66, 6], [0.72, 0.22, -0.2, 0.56, 0.44, 0.5, 7]],
  ] as [number, number, number, number, number, number, number][][])[v]!;
  for (const [ox, oy, oz, rx, ry, rz, seed] of parts) {
    const g = new IcosahedronGeometry(1, rx > 0.6 ? 5 : 3), p = g.getAttribute('position'), map = new Map<string, Vector3>(), nr = new Map<string, Vector3>(), key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    // валун: сфера, срезанная плоскостями и помятая шумом
    const rr = rng(seed * 91), cuts = Array.from({ length: 11 }, () => ({ n: v3(rr() - 0.5, rr() - 0.4, rr() - 0.5).normalize(), d: 0.58 + rr() * 0.3 }));
    const shape = (q: Vector3) => { for (const c of cuts) { const e = q.dot(c.n) - c.d; if (e > 0) q.addScaledVector(c.n, -e * 0.9); } const b = 1 + (fbm(q.x * 2 + 9, q.y * 2 + q.z * 1.5 + 9, 64, 64, 4, seed) - 0.5) * 0.4; q.multiplyScalar(b); return q.set(ox + q.x * rx, oy + q.y * ry, oz + q.z * rz); };
    for (let i = 0; i < p.count; i++) { const k = key(i); if (!map.has(k)) { map.set(k, shape(v3(p.getX(i), p.getY(i), p.getZ(i)))); nr.set(k, v3()); } }
    const a = v3(), b = v3();
    for (let i = 0; i < p.count; i += 3) { const A = map.get(key(i))!, B = map.get(key(i + 1))!, C = map.get(key(i + 2))!; a.subVectors(B, A); b.subVectors(C, A).crossVectors(a, b); for (let c = 0; c < 3; c++) nr.get(key(i + c))!.add(b); }
    const seen = new Map<string, number>();
    for (let i = 0; i < p.count; i += 3) {
      const f = v3(); for (let c = 0; c < 3; c++) f.add(nr.get(key(i + c))!); const ax = Math.abs(f.y) > Math.max(Math.abs(f.x), Math.abs(f.z)) * 0.9 ? 1 : Math.abs(f.x) > Math.abs(f.z) ? 0 : 2, id: number[] = [];
      for (let c = 0; c < 3; c++) {
        const k = key(i + c), kk = k + ax, P = map.get(k)!; let j = seen.get(kk);
        if (j === undefined) { const n = nr.get(k)!.clone().normalize(), u = ax === 0 ? P.z : P.x, w = ax === 1 ? P.z : -P.y; j = m.v(P.x, P.y, P.z, n.x, n.y, n.z, u * 0.55 + seed * 0.3, w * 0.55 + ax * 0.31, ROCK, { ao: clamp(0.4 + P.y * 1.1, 0.32, 1), mark: 0.85 }); seen.set(kk, j); }
        id.push(j);
      }
      if (map.get(key(i))!.y > -0.22 || map.get(key(i + 1))!.y > -0.22) m.idx.push(id[0]!, id[1]!, id[2]!);
    }
    g.dispose();
  }
  return m;
}
/** Торец: срез древесины из середины слоя moss нельзя — берём кору с меткой среза (flag 2), кольца рисует шейдер. */
function cap(m: Mesh3, c: Vector3, n: Vector3, u: Vector3, w: Vector3, r: number, sides: number, old = false) {
  const o: V = { flag: 2, mark: old ? 1 : 0.3 }, k = m.v(c.x, c.y, c.z, n.x, n.y, n.z, 0, 0, BARK, o), p = v3();
  for (let i = 0; i <= sides; i++) { const a = (i / sides) * 6.2832, x = Math.cos(a), y = Math.sin(a); p.copy(c).addScaledVector(u, x * r).addScaledVector(w, y * r); m.v(p.x, p.y, p.z, n.x, n.y, n.z, x, y, BARK, o); if (i) m.idx.push(k, k + i, k + i + 1); }
}
/** Щепа у пня: гуще к +Z, где стоял рубящий. Начало — на земле в центре ствола. Каждая щепка — скошенная пластинка с приподнятым краем и торцом, часть лежит корой вверх. */
export function chips(): Mesh3 {
  const m = new Mesh3(), r = rng(733), up = v3(), e = v3(), f = v3(), k = v3();
  const face = (q: readonly Vector3[], bark: boolean, u: number, w: number, ao: number) => {
    k.crossVectors(e.subVectors(q[1]!, q[0]!), f.subVectors(q[3]!, q[0]!)).normalize(); const flip = k.y < 0; if (flip) k.negate();
    // срез красится по кругу колец: берём кусочек между сердцевиной и корой, волокно вдоль щепки
    const o: V = bark ? { ao, mark: 0.12 } : { ao, flag: 2 }, uv = bark ? [[0, 0], [0.12, 0], [0.1, 0.09], [0.02, 0.09]] : [[u, w], [u + 0.07, w], [u + 0.05, w + 0.03], [u + 0.01, w + 0.03]];
    const id = q.map((p, i) => m.v(p.x, p.y, p.z, k.x, k.y, k.z, uv[i]![0]!, uv[i]![1]!, BARK, o)); if (flip) id.reverse(); m.quad(id[0]!, id[1]!, id[2]!, id[3]!);
  };
  for (let i = 0; i < 36; i++) {
    const big = i < 7, a = (r() + r() + r() - 1.5) * (i % 4 ? 1.5 : 4.2), R = 0.36 + (big ? 0.35 : 1.04) * r() ** 1.5, L = big ? 0.12 + 0.06 * r() : 0.045 + 0.06 * r(), W = L * (0.3 + 0.25 * r()), y = r() * 6.283, lift = W * (0.15 + 0.75 * r() * r()), t = 0.005 + (big ? 0.009 : 0.004) * r();
    const c = v3(Math.sin(a) * R, 0.012, Math.cos(a) * R), X = v3(Math.cos(y), 0, -Math.sin(y)), Z = v3(Math.sin(y), 0, Math.cos(y)), at = (x: number, z: number, h: number) => c.clone().addScaledVector(X, x * L).addScaledVector(Z, z * W).addScaledVector(UP, h);
    const s = (r() - 0.5) * 0.3, top = [at(-0.5, -0.5, t), at(0.5, -0.32, t), at(0.36 + s, 0.5, t + lift), at(-0.4 + s, 0.42, t + lift)], g = 0.25 + 0.3 * r(), h = r() * 6.283;
    face(top, i % 5 === 3, g * Math.cos(h), g * Math.sin(h), 0.95);
    up.set(0, -t, 0); face([top[3]!, top[2]!, top[2]!.clone().add(up).addScaledVector(Z, W * 0.05), top[3]!.clone().add(up).addScaledVector(Z, W * 0.05)], false, g * Math.cos(h), g * Math.sin(h), 0.6);
  }
  return m;
}
/** Поленья у пня: пять чурок вразброс, срезы светлые. */
export function billets(): Mesh3 {
  const m = new Mesh3(), r = rng(611), X = v3(), Z = v3(), n = v3();
  for (const [x, z, a, R, L, y] of [[0, 0, 0.3, 0.12, 0.52, 0], [0.31, 0.12, 0.05, 0.1, 0.5, 0], [-0.3, -0.1, 0.75, 0.115, 0.46, 0], [0.13, 0.03, -0.5, 0.095, 0.5, 0.18], [0.62, -0.42, 1.9, 0.105, 0.48, 0]] as const) {
    n.set(Math.sin(a), y ? 0.12 : 0, Math.cos(a)).normalize(); X.crossVectors(UP, n).normalize(); Z.crossVectors(n, X); const c = v3(x, R * 0.86 + y, z), p = c.clone().addScaledVector(n, -L / 2), q = c.clone().addScaledVector(n, L / 2), v0 = r();
    m.tube([p, c, q], [R, R * 0.97, R * 0.99], 9, BARK, { reps: 1, vLen: 1.15, v0, at: () => ({ ao: 0.9, mark: 0.12 }), bump: (_, b) => 1 + 0.05 * Math.sin(b * 3 + v0 * 9) });
    cap(m, p, n.clone().negate(), Z, X, R * 0.98, 9); cap(m, q, n.clone(), X, Z, R * 0.98, 9);
  }
  return m;
}
/** Лежат вдоль +Z, комлем назад. 0 — старый замшелый ствол, 1 — свежее бревно после рубки, 2 — ель, рухнувшая поперёк пути. */
export function log(v: number): Mesh3 {
  const m = new Mesh3(), r = rng(900 + v), pts: Vector3[] = [], rad: number[] = [], L = [6.4, 3.6, 16][v]!, n = [12, 6, 16][v]!, R = [0.31, 0.24, 0.32][v]!, y0 = v === 2 ? 0.42 : R * 0.72, X = v3(1, 0, 0), Z = v3(0, 0, 1);
  for (let i = 0; i < n; i++) { const f = i / (n - 1); pts.push(v3(0.13 * Math.sin(f * 3.4) * (v === 1 ? 0.3 : 1), y0 - (v ? 0 : 0.1 * f) + 0.04 * Math.sin(f * 7), (f - 0.5) * L)); rad.push(mix(R, R * (v === 2 ? 0.42 : 0.7), f)); }
  m.tube(pts, rad, 12, v ? BARK : MOSS, { reps: 2, vLen: 1.15, at: () => ({ ao: 0.9, mark: v ? 0.12 : 1 }), bump: (i, a) => 1 + (v ? 0.03 : 0.08) * Math.sin(a * 3 + i * 1.7) });
  cap(m, pts[0]!, v3(0, 0, -1), UP, X, rad[0]! * 0.99, 12, !v); cap(m, pts[n - 1]!, Z, X, UP, rad[n - 1]! * 0.99, 12, !v);
  for (let i = 0; i < [9, 3, 34][v]!; i++) { const p = pts[1 + ((r() * (n - 2)) | 0)]!.clone(), a = (r() - 0.5) * (v === 2 ? 4.4 : 2.6), l = 0.25 + r() * [0.7, 0.25, 1.3][v]!, b = p.clone().add(v3(Math.sin(a) * l, Math.cos(a) * l, l * 0.4)); m.tube([p, p.clone().lerp(b, 0.5).add(v3((r() - 0.5) * 0.1, 0.05, 0)), b], [0.035, 0.022, 0.008], 4, BARK, { reps: 0.3, at: () => ({ ao: 0.8, mark: 0.3 }) }); }
  if (v === 2) for (let i = 0; i < 16; i++) { const f = 0.42 + 0.56 * (i + r() * 0.5) / 16, s = i & 1 ? 1 : -1, z = (f - 0.5) * L; bough(m, r, v3(0, y0 + 0.1, z), (s > 0 ? 0 : Math.PI) + s * (0.55 + r() * 0.5), 1.5 + r() * 1.2 * (1.2 - f), 0.05 + r() * 0.3, 60, 1, 1.4); }
  return m;
}
export const STUMP = 0.29;
export function stump(v: number): Mesh3 {
  const m = new Mesh3(), R = v ? 0.36 : 0.29, ys = [-0.4, 0, 0.12, 0.26, STUMP_H], old = v === 1;
  m.tube(ys.map((y) => v3(0, y, 0)), ys.map(() => R), 16, BARK, { reps: 2, vLen: 1.15, at: (i) => ({ ao: mix(0.42, 1, smooth(-0.1, 0.4, ys[i]!)), mark: old ? 1 : 0.8 - 0.6 * smooth(0, 0.4, ys[i]!) }), bump: (i, a) => 1 + Math.exp(-Math.max(0, ys[i]!) / 0.22) * (0.35 + 0.5 * Math.max(0, Math.sin(a * 5)) ** 1.5) + (old && i === 4 ? 0.12 * Math.sin(a * 4) : 0) - (old || i < 4 ? 0 : 0.12) });
  cap(m, v3(0, STUMP_H, 0), UP, v3(0, 0, 1), v3(1, 0, 0), R * 1.03, 16, old); return m;
}
export function stick(): Mesh3 {
  const m = new Mesh3(), t = (p: Vector3[], r: number[]) => m.tube(p, r, 5, BARK, { reps: 0.3, at: () => ({ ao: 0.95, mark: 0.2 }) });
  t([v3(-0.6, 0.05, 0), v3(-0.1, 0.08, 0.06), v3(0.65, 0.05, -0.05)], [0.036, 0.032, 0.014]); t([v3(-0.05, 0.08, 0.06), v3(0.3, 0.14, 0.3)], [0.021, 0.008]); t([v3(-0.35, 0.06, 0.02), v3(-0.14, 0.12, -0.24)], [0.018, 0.007]); return m;
}
