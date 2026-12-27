/** Лента вокруг рельсов: из описания главы — плитки, путь, предметы. Координаты места: s вдоль пути, d поперёк, +d = местный +x = (cos yaw, −sin yaw). */
import { EDGE, NAV, nearestS, railAt, railLength, RAIL_STEP, TILE, type Point, type RailPose, type WorldFile } from '../../client/src/world/data.ts';
import { bareAt, build as dress, carve, occupied, spanAt, walkableAt, type Shape } from '../../client/src/world/biome/shape.ts';
import { clamp, fbm, mix, noise, random, smooth, type Rnd } from './lib.ts';

export interface Place {
  anchor?: 'rail' | 'ground';
  flat?: { x0: number; z0: number; x1: number; z1: number; y: number; soft: number }[]; clear?: { x: number; z: number; r: number }[];
  floors?: { x0: number; z0: number; x1: number; z1: number; y: number; y1?: number; axis?: 'x' | 'z' }[];
  walls?: { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }[];
  items?: { id: string; x: number; y: number; z: number; yaw: number }[]; stands?: { x: number; z: number; yaw: number; kind: string }[];
}
/** Ручей поперёк пути: через точки [s, d], у рельсов уровень воды ниже головки на drop. */
export interface Creek { pts: [number, number][]; width: number; depth: number; drop: number; fall: number }
export interface Pond { s: number; d: number; rs: number; rd: number; drop: number; depth: number }
export interface Design {
  chapter: number; seed: number; length: number;
  /** [с, по, 1/R]: плюс — yaw растёт */ curves: [number, number, number][]; /** [s, y] */ grade: [number, number][];
  /** высота местности относительно рельса в (s, d) без насыпи */ ground(s: number, d: number, wx: number, wz: number): number;
  /** насколько крутым может быть откос у пути */ bank(s: number): number;
  /** где брёвна не разбрасывать: рядом лежит то, что нельзя спутать */ noLogs?: { s: number; r: number }[];
  /** тупики: стрелка в s, путь отходит на 3,6 м вбок (side: +1 — в сторону +d) и тянется len метров; полотно под ним ровное. way(u) — свой отход вбок на u метрах от стрелки, готовые в client/src/world/track/siding.ts */ sidings?: { s: number; side: 1 | -1; len: number; way?: (u: number) => number }[];
  creeks: Creek[]; ponds: Pond[]; bridges: { s: number; r: number }[];
  /** тропы: [s, d][] */ paths: [number, number][][]; /** проезжие дороги с колеёй, тоже [s, d][]; деревья в стороне */ roads?: [number, number][][]; /** поляны */ glades: { s: number; d: number; r: number }[];
  /** густота леса 0–1 и чем растёт */ forest(s: number, d: number): { dense: number; dead: number; young: number };
  types: [name: string, r: number][];
  points: Record<string, { s: number; d?: number; yaw?: number; r?: number; rail?: boolean }>;
  things(b: Builder): void;
  /** flat — своё ровное пятно вместо того, что в файле места: например, под двор с забором. */
  places: { id: string; s: number; d: number; yaw?: number; flat?: Place['flat'] }[];
  /** тоннели и виадуки из data/biomes/chN.json: кладёт main.ts */ biome?: Shape;
}
export interface Thing { type: string; variant: number; x: number; z: number; yaw: number; scale: number }

export class Builder {
  rail: Float32Array; len: number; rnd: Rnd; things: Thing[] = []; points: Record<string, Point> = {};
  walls: { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }[] = []; floors: object[] = []; placed: object[] = [];
  private p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; private creekPts: { x: number; z: number; lv: number; c: Creek }[] = []; private pathPts: { x: number; z: number }[] = []; private roadPts: { x: number; z: number }[] = []; roads: number[][] = []; private grid = new Map<number, Thing[]>(); private flats: { x: number; z: number; c: number; n: number; y: number; f: NonNullable<Place['flat']>[number] }[] = []; clears: { x: number; z: number; r: number }[] = [];
  readonly d: Design;
  constructor(d: Design, places: Record<string, Place>) {
    this.d = d; this.rnd = random(d.seed * 7919 + d.chapter); this.rail = this.bendRail(); this.len = railLength(this.rail);
    for (const c of d.creeks) this.eachStep(c.pts, 0.5, (x, z, _s, q) => this.creekPts.push({ x, z, lv: railAt(this.rail, c.pts[0]![0], this.p).y - c.drop - q * c.fall, c }));
    for (const c of d.creeks) { // уровень считаем от места, где ручей проходит под путём
      const own = this.creekPts.filter((q) => q.c === c); let best = own[0]!, bd = 1e9; for (const q of own) { const s = nearestS(this.rail, q.x, q.z), r = railAt(this.rail, s, this.p), l = Math.hypot(q.x - r.x, q.z - r.z); if (l < bd) { bd = l; best = q; } }
      const s = nearestS(this.rail, best.x, best.z), k = railAt(this.rail, s, this.p).y - c.drop - best.lv; for (const q of own) q.lv += k;
    }
    for (const q of d.paths) this.eachStep(q, 0.5, (x, z) => this.pathPts.push({ x, z }));
    for (const q of d.roads ?? []) { const line: number[] = []; let last = -9; this.eachStep(q, 0.5, (x, z, _, run) => { this.pathPts.push({ x, z }); this.roadPts.push({ x, z }); if (run - last >= 1.5) { line.push(r3(x), r3(z)); last = run; } }); this.roads.push(line); }
    for (const g of d.glades) { const q = this.at(g.s, g.d); this.clears.push({ x: q.x, z: q.z, r: g.r }); }
    for (const q of d.places) {
      const f = places[q.id]; if (!f) { console.log(`место ${q.id}: файла ещё нет, пропускаю`); continue; }
      const o = this.at(q.s, q.d), yaw = o.yaw + (q.yaw ?? 0), y = f.anchor === 'ground' ? this.raw(o.x, o.z) : o.y, c = Math.cos(yaw), n = Math.sin(yaw), W = (x: number, z: number) => ({ x: o.x + x * c + z * n, z: o.z + z * c - x * n });
      this.placed.push({ id: q.id, x: r3(o.x), y: r3(y), z: r3(o.z), yaw: r3(yaw) });
      for (const e of q.flat ?? f.flat ?? []) this.flats.push({ x: o.x, z: o.z, c, n, y: y + e.y, f: e });
      for (const e of f.clear ?? []) this.clears.push({ ...W(e.x, e.z), r: e.r });
      for (const e of f.walls ?? []) { const w = W(e.x, e.z); this.walls.push({ x: r3(w.x), z: r3(w.z), hx: e.hx, hz: e.hz, yaw: r3(e.yaw + yaw), y0: r3(y + e.y0), y1: r3(y + e.y1) }); }
      for (const e of f.floors ?? []) { const w = W((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2); this.floors.push({ x: r3(w.x), z: r3(w.z), hx: r3((e.x1 - e.x0) / 2), hz: r3((e.z1 - e.z0) / 2), yaw: r3(yaw), y: r3(y + e.y), ...(e.y1 === undefined ? {} : { y1: r3(y + e.y1), axis: e.axis ?? 'z' }) }); }
      for (const e of f.items ?? []) { const w = W(e.x, e.z); this.points[this.points[e.id] ? `${q.id}_${e.id}` : e.id] = { x: r3(w.x), z: r3(w.z), yaw: r3(e.yaw + yaw), r: 0.5, y: r3(y + e.y) } as Point; }
      f.stands?.forEach((e, i) => { const w = W(e.x, e.z); this.points[`stand_${e.kind}_${q.id}_${i + 1}`] = { x: r3(w.x), z: r3(w.z), yaw: r3(e.yaw + yaw), r: 0.5 }; });
    }
  }
  private bendRail(): Float32Array {
    const { curves, grade, length } = this.d, n = Math.round(length / RAIL_STEP), out = new Float32Array((n + 1) * 3), F = 8, ds = RAIL_STEP / F, N = n * F + 1, k = new Float64Array(N), y = new Float64Array(N);
    const at = (s: number) => { let i = 0; while (i < grade.length - 2 && grade[i + 1]![0] < s) i++; const a = grade[i]!, b = grade[i + 1]!; return mix(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]))); };
    for (let i = 0; i < N; i++) { const s = i * ds; for (const [a, b, c] of curves) k[i]! += c * smooth(a - 14, a + 14, s) * (1 - smooth(b - 14, b + 14, s)); let v = 0; for (let j = -8; j <= 8; j++) v += at(s + j * 7); y[i] = v / 17; }
    let x = 0, z = 0, w = 0;
    for (let i = 0; i < N; i++) { if (i % F === 0) out.set([x, y[i]!, z], i / F * 3); const m = w + k[i]! * ds / 2, g = Math.cos(Math.atan(((y[i + 1] ?? y[i]!) - y[i]!) / ds)); x += Math.sin(m) * ds * g; z += Math.cos(m) * ds * g; w += k[i]! * ds; if (Math.abs(w) > 0.98) throw new Error(`путь развернулся у s=${i * ds}: ${w}`); }
    return out;
  }
  at(s: number, d: number): { x: number; y: number; z: number; yaw: number } { const p = railAt(this.rail, s, this.p); return { x: p.x + Math.cos(p.yaw) * d, y: p.y, z: p.z - Math.sin(p.yaw) * d, yaw: p.yaw }; }
  sd(x: number, z: number): { s: number; d: number; y: number } { const s = nearestS(this.rail, x, z), p = railAt(this.rail, s, this.p); return { s, d: (x - p.x) * Math.cos(p.yaw) - (z - p.z) * Math.sin(p.yaw), y: p.y }; }
  private eachStep(pts: [number, number][], step: number, f: (x: number, z: number, i: number, run: number) => void) {
    const w = pts.map(([s, d]) => this.at(s, d)); let run = 0;
    for (let i = 0; i < w.length - 1; i++) { const p = [w[Math.max(0, i - 1)]!, w[i]!, w[i + 1]!, w[Math.min(w.length - 1, i + 2)]!], n = Math.max(1, Math.ceil(Math.hypot(p[2]!.x - p[1]!.x, p[2]!.z - p[1]!.z) / step)), c = (a: number, b: number, e: number, g: number, t: number) => b + t * ((e - a) / 2 + t * ((2 * a - 5 * b + 4 * e - g) / 2 + t * (3 * b - a - 3 * e + g) / 2));
      for (let j = 0; j < n; j++) { f(c(p[0]!.x, p[1]!.x, p[2]!.x, p[3]!.x, j / n), c(p[0]!.z, p[1]!.z, p[2]!.z, p[3]!.z, j / n), i, run); run += step; } }
  }
  near(a: { x: number; z: number }[], x: number, z: number, max: number): number { let b = max * max; for (const q of a) { const dx = q.x - x, dz = q.z - z, l = dx * dx + dz * dz; if (l < b) b = l; } return Math.sqrt(b); }
  onBridge(s: number, more = 0) { return this.d.bridges.some((b) => Math.abs(s - b.s) < b.r + more) || !!this.d.biome && !!spanAt(this.d.biome, s, more); }
  /** До ближайшей оси пути, своего или тупика. */
  private toRail(s: number, d: number): number {
    let a = Math.abs(d);
    for (const q of this.d.sidings ?? []) { const u = s - q.s; if (u > 0 && u < q.len + 6) {
      // Ветвь уходит под углом: до её оси ближе, чем вбок до точки напротив.
      const w = q.way, off = w ? w(u) : 3.6 * smooth(0, 28, u), lean = w ? Math.cos(Math.atan(w(u + 0.5) - w(Math.max(0, u - 0.5)))) : 1;
      a = mix(Math.min(a, Math.abs(d - q.side * off) * lean), a, smooth(q.len, q.len + 6, u));
    } }
    return a;
  }
  private raw(x: number, z: number): number {
    const { s, d, y } = this.sd(x, z), a = this.toRail(s, d), D = this.d; let g = y + D.ground(s, d, x, z);
    // Насыпь: щебень рисует путь, земля под ним ниже; потом канава и откос не круче bank(s).
    const over = this.onBridge(s) ? 1 : 0;
    if (!over && a < 30) {
      const pr = a < 1.1 ? -0.45 : a < 2.3 ? mix(-0.45, -0.95, (a - 1.1) / 1.2) : a < 3.3 ? mix(-0.95, -1.28, (a - 2.3)) : a < 4.6 ? mix(-1.28, -0.95, smooth(3.4, 4.6, a)) : -0.95;
      if (a < 4.6) g = y + pr; else { const lim = D.bank(s) * (a - 4.6) + 0.02, e = y - 0.95 + (noise(x * 0.4, z * 0.4, 3) - 0.5) * 0.25 * clamp((a - 4.6) / 3); g = e + clamp(g - e, -lim, lim); }
    }
    return D.biome ? carve(D.biome, s, d, y, g) : g;
  }
  water = -1e9;
  height(x: number, z: number): number {
    let h = this.raw(x, z); this.water = -1e9;
    let b = 26 * 26, q: (typeof this.creekPts)[number] | null = null; for (const c of this.creekPts) { const dx = c.x - x, dz = c.z - z, l = dx * dx + dz * dz; if (l < b) { b = l; q = c; } }
    if (q) {
      const l = Math.sqrt(b), w = q.c.width * (0.8 + 0.5 * noise(x * 0.11, z * 0.11, 41)), bed = l < w ? q.lv - q.c.depth * (1 - (l / w) ** 2) - 0.05 : q.lv + 0.03 + (l - w) * mix(0.32, 0.75, noise(x * 0.07, z * 0.07, 42)) + Math.max(0, l - w - 3) ** 2 * 0.06;
      h = Math.min(h, bed); h = Math.max(h, l < w ? bed : q.lv + Math.min(0.5, (l - w) * 0.25)); if (l < w + 1.5) this.water = q.lv;
    }
    for (const p of this.d.ponds) { const o = this.sd(x, z), k = Math.hypot((o.s - p.s) / p.rs, (o.d - p.d) / p.rd) + (noise(x * 0.09, z * 0.09, 44) - 0.5) * 0.3, lv = this.at(p.s, 0).y - p.drop; if (k > 1.5) continue; h = mix(h, lv + 0.15 + (k - 1) * 2, 1 - smooth(1.05, 1.5, k)); if (k < 1) h = lv + 0.05 - p.depth * smooth(1, 0.55, k); if (k < 1.12) this.water = lv; }
    for (const e of this.flats) { const dx = x - e.x, dz = z - e.z, u = dx * e.c - dz * e.n, v = dx * e.n + dz * e.c, o = Math.hypot(Math.max(e.f.x0 - u, 0, u - e.f.x1), Math.max(e.f.z0 - v, 0, v - e.f.z1)); if (o < e.f.soft) h = mix(e.y, h, smooth(0, e.f.soft, o)); }
    return h;
  }
  add(type: string, s: number, d: number, yaw = 0, scale = 1, variant = 0) { const p = this.at(s, d); return this.put({ type, variant, x: p.x, z: p.z, yaw: p.yaw + yaw, scale }); }
  put(t: Thing): Thing { this.things.push(t); const k = Math.floor(t.x / 8) * 4096 + Math.floor(t.z / 8); let g = this.grid.get(k); if (!g) this.grid.set(k, g = []); g.push(t); return t; }
  free(x: number, z: number, r: number): boolean { const a = Math.floor(x / 8), b = Math.floor(z / 8); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const t of this.grid.get(i * 4096 + j) ?? []) if (Math.hypot(t.x - x, t.z - z) < r) return false; return true; }

  build() {
    const D = this.d, HALF = 78, set = new Map<number, [number, number]>();
    // Плитки: полоса ±HALF от пути, с заходом за оба конца.
    for (let s = -60; s <= this.len + 60; s += 4) for (const w of [-HALF, -40, 0, 40, HALF]) { const p = this.at(s, w), r = Math.floor(p.z / TILE), c = Math.floor(p.x / TILE), q = set.get(r); if (q) { q[0] = Math.min(q[0], c); q[1] = Math.max(q[1], c); } else set.set(r, [c, c]); }
    const keys = [...set.keys()].sort((a, b) => a - b), z0 = keys[0]!, rows = keys.map((k, i) => { if (k !== z0 + i) throw new Error('дыра в рядах'); const [a, b] = set.get(k)!; return [a, b - a + 1] as [number, number]; });
    const first: number[] = [0]; for (const [, n] of rows) first.push(first[first.length - 1]! + n); const tiles = first[rows.length]!, E2 = EDGE * EDGE, T2 = TILE * TILE;
    const H = new Float32Array(tiles * E2), WL = new Float32Array(tiles * E2), MIN = -60, STEP = 0.0025, SD = new Float32Array(tiles * E2 * 2);
    rows.forEach(([a, n], r) => { for (let c = 0; c < n; c++) { const t = first[r]! + c, X = (a + c) * TILE, Z = (z0 + r) * TILE; for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) { const k = t * E2 + j * EDGE + i; H[k] = MIN + STEP * Math.round((this.height(X + i, Z + j) - MIN) / STEP); WL[k] = this.water; const q = this.sd(X + i, Z + j); SD[k * 2] = q.s; SD[k * 2 + 1] = q.d; } } });
    const look = (x: number, z: number, A: Float32Array) => { const r = Math.floor(z / TILE) - z0; if (r < 0 || r >= rows.length) return NaN; const c = Math.floor(x / TILE) - rows[r]![0]; if (c < 0 || c >= rows[r]![1]) return NaN; const u = x - (rows[r]![0] + c) * TILE, v = z - (z0 + r) * TILE, i = Math.min(TILE - 1, Math.floor(u)), j = Math.min(TILE - 1, Math.floor(v)), f = u - i, g = v - j, k = (first[r]! + c) * E2 + j * EDGE + i; return mix(mix(A[k]!, A[k + 1]!, f), mix(A[k + EDGE]!, A[k + EDGE + 1]!, f), g); };
    const hAt = (x: number, z: number) => look(x, z, H), slope = (x: number, z: number) => Math.hypot(hAt(x + 0.7, z) - hAt(x - 0.7, z), hAt(x, z + 0.7) - hAt(x, z - 0.7)) / 1.4;
    const wet = (x: number, z: number) => { const w = this.waterAt(x, z); return w > -1e8 && w > hAt(x, z); };

    D.things(this); const own = new Set(this.things); // поставленное руками остаётся и под горой, лес и камни — нет
    // Лес: сетка с дрожанием, прореженная густотой; кромка у пути плотная.
    const G = 3.1, R = random(D.seed + 101);
    rows.forEach(([a, n], r) => { for (let gz = 0; gz < TILE / G; gz++) for (let gx = 0; gx < n * TILE / G; gx++) {
      const x = a * TILE + (gx + R()) * G, z = (z0 + r) * TILE + (gz + R()) * G, u = R(), v = R(), w = R(), e = R(), q = this.sd(x, z), l = this.toRail(q.s, q.d);
      if (z >= (z0 + r + 1) * TILE || x >= (a + n) * TILE || q.s < -58 && l < 3) continue;
      const f = D.forest(q.s, q.d), h = hAt(x, z); if (!(h === h) || slope(x, z) > 1.5 || wet(x, z)) continue;
      let near = 1; for (const c of this.clears) { const o = Math.hypot(x - c.x, z - c.z); if (o < c.r + 3) near = Math.min(near, smooth(c.r - 0.5, c.r + 3, o)); }
      const path = this.near(this.pathPts, x, z, 3), clump = 0.45 + 0.9 * fbm(x * 0.06, z * 0.06, 2, 61), far = l > 48 ? 0.62 : 1;
      if (l < 4.7 + noise(x * 0.12, z * 0.12, 9) * 1.4 || u > f.dense * clump * far * near || path < 1.3 || path < 2.6 && this.near(this.roadPts, x, z, 3) < 2.4) continue;
      const kind = v < f.dead ? (w < 0.75 ? 'deadwood' : 'stump') : v < f.dead + f.young ? 'sapling' : 'spruce', big = kind === 'spruce' ? 0.72 + 0.6 * e * e + 0.15 * w : 0.7 + 0.6 * e;
      if (!this.free(x, z, kind === 'sapling' ? 1.3 : 2)) continue;
      this.put({ type: kind, variant: Math.floor(w * 251) & 3, x, z, yaw: e * 6.283, scale: big });
    } });
    // Подлесок и камни: папоротник гуще в сырых низинах, валуны кучками.
    const U = random(D.seed + 202);
    rows.forEach(([a, n], r) => { for (let i = 0; i < n * T2 / 26; i++) {
      const x = (a + U() * n) * TILE, z = (z0 + r + U()) * TILE, u = U(), v = U(), e = U(), w = U(), q = this.sd(x, z), l = this.toRail(q.s, q.d); if (l > 62 || l < 3.7 || wet(x, z) || slope(x, z) > 1.1 || this.near(this.pathPts, x, z, 2) < 1.2) continue;
      const damp = fbm(x * 0.05, z * 0.05, 3, 71), stones = fbm(x * 0.045, z * 0.045, 2, 73), type = u < smooth(0.42, 0.66, damp) * 0.85 ? 'fern' : v < smooth(0.6, 0.74, stones) * 0.35 + (slope(x, z) > 0.8 ? 0.12 : 0) ? 'rock' : v > 0.975 && !D.noLogs?.some((c) => Math.hypot(q.s - c.s, q.d) < c.r) ? 'log' : ''; if (!type) continue;
      if (this.clears.some((c) => Math.hypot(x - c.x, z - c.z) < c.r * (type === 'fern' ? 0.6 : 1)) || !this.free(x, z, type === 'fern' ? 0.7 : 1.8) || type !== 'fern' && l < 5.5) continue;
      this.put({ type, variant: Math.floor(w * 4) & 3, x, z, yaw: e * 6.283, scale: type === 'rock' ? 0.35 + 1.1 * w * w : 0.65 + 0.6 * w });
    } });

    const nav = new Uint8Array(tiles * T2), depth = new Uint8Array(tiles * T2), splat = new Uint16Array(tiles * E2); let anyWater = false;
    rows.forEach(([a, n], r) => { for (let c = 0; c < n; c++) { const t = first[r]! + c, X = (a + c) * TILE, Z = (z0 + r) * TILE;
      for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
        const k = t * T2 + j * TILE + i, m = t * E2 + j * EDGE + i, x = X + i + 0.5, z = Z + j + 0.5, h = (H[m]! + H[m + 1]! + H[m + EDGE]! + H[m + EDGE + 1]!) / 4, lv = Math.max(WL[m]!, WL[m + 1]!, WL[m + EDGE]!, WL[m + EDGE + 1]!), w = Math.max(0, lv - h), s = SD[m * 2]!, l = this.toRail(s, SD[m * 2 + 1]!);
        const st = Math.max(Math.abs(H[m]! - H[m + EDGE + 1]!), Math.abs(H[m + 1]! - H[m + EDGE]!)) / 1.414, v = Math.min(255, Math.round(w * 20)); depth[k] = v; if (v) anyWater = true;
        const bridge = this.onBridge(s) && l < 1.6, inside = s > -20 && s < this.len + 8 && l < 62;
        nav[k] = (bridge || inside && st < 1.05 && w < 0.9 ? NAV.walk : 0) | (v ? NAV.water : 0) | (w >= 0.9 ? NAV.deep : 0) | (this.near(this.pathPts, x, z, 3) < 1 ? NAV.path : 0) | (l < 3 || v || st > 0.6 ? NAV.noBuild : 0) | (l < 1.7 ? NAV.track : 0);
        const own = D.biome && walkableAt(D.biome, s, SD[m * 2 + 1]!); if (own !== undefined) nav[k] = nav[k]! & ~NAV.walk | (own ? NAV.walk : 0) | NAV.noBuild;
      }
      for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
        const k = t * E2 + j * EDGE + i, x = X + i, z = Z + j, l = this.toRail(SD[k * 2]!, SD[k * 2 + 1]!), sl = slope(clamp(x, X + 0.8, X + 63.2), clamp(z, Z + 0.8, Z + 63.2)) || 0, n1 = noise(x * 0.5, z * 0.5, 81), lv = WL[k]!, dry = lv > -1e8 ? H[k]! - lv : 9;
        const bridge = this.onBridge(SD[k * 2]!), gravel = clamp(Math.max(bridge ? 0 : 1 - smooth(1.7, 3 + n1 * 1.1, l), smooth(0.85, 1.25, sl), dry < 9 ? (1 - smooth(-0.1, 0.5, dry)) * (0.35 + 0.65 * n1) : 0));
        const ditch = bridge ? 0 : smooth(2.4, 3.2, l) * (1 - smooth(4, 5.4 + n1, l)), path = 1 - smooth(0.6, 1.7 + n1 * 0.6, this.near(this.pathPts, x, z, 3)), bog = smooth(0.6, 0.74, fbm(x * 0.05, z * 0.05, 3, 71)) * (1 - smooth(0.1, 0.35, sl));
        let glade = 0; for (const c of this.clears) glade = Math.max(glade, 1 - smooth(c.r * 0.5, c.r + 1, Math.hypot(x - c.x, z - c.z)));
        const mud = clamp(Math.max(ditch * 0.75, path, bog * 0.7, glade * n1 * 0.7, dry < 1 ? 0.7 : 0)), moss = smooth(0.42, 0.62, fbm(x * 0.075 + 40, z * 0.075, 3, 83)) * (0.75 + 0.25 * n1);
        const q = [moss * (1 - mud), (1 - moss) * (1 - mud), mud].map((v) => v * (1 - gravel)); q.push(gravel); const bare = D.biome && bareAt(D.biome, SD[k * 2]!, SD[k * 2 + 1]!); if (bare) bare.forEach((v, c) => { q[c] = c === 3 ? Math.max(v, gravel) : v * (1 - gravel); }); const sum = q.reduce((a, b) => a + b, 0) || 1; let bits = 0; q.forEach((v, c) => { bits |= Math.round(v / sum * 15) << (c * 4); }); splat[k] = bits;
      } } });

    for (const [name, p] of Object.entries(D.points)) { if (this.points[name]) continue; const q = this.at(p.s, p.d ?? 0); this.points[name] = { x: r3(q.x), z: r3(q.z), yaw: r3(q.yaw + (p.yaw ?? 0)), r: p.r ?? 2, ...(p.d === undefined || p.rail ? { s: p.s } : {}) }; }
    for (const [i, b] of D.bridges.entries()) { const q = this.at(b.s, 0); this.points[`bridge${i + 1}`] = { x: r3(q.x), z: r3(q.z), yaw: r3(q.yaw), r: b.r, s: b.s }; }

    if (D.biome) { const o = dress(D.biome, (s, d) => this.at(s, d)); this.walls.push(...o.walls); this.floors.push(...o.floors); Object.assign(this.points, o.points); }
    const names = D.types.map((t) => t[0]), row = (t: Thing) => Math.floor(t.z / TILE) - z0;
    const list = this.things.filter((t) => { if (D.biome && !own.has(t)) { const o = this.sd(t.x, t.z); if (occupied(D.biome, o.s, o.d)) return false; } const r = row(t); if (r < 0 || r >= rows.length) return false; const c = Math.floor(t.x / TILE) - rows[r]![0]; return c >= 0 && c < rows[r]![1]; }).map((t, i) => ({ t, i })).sort((a, b) => row(a.t) - row(b.t) || a.i - b.i).map((q) => q.t);
    const objects = new DataView(new ArrayBuffer(list.length * 12));
    list.forEach((t, i) => { const k = names.indexOf(t.type); if (k < 0) throw new Error(`нет типа ${t.type}`); const o = i * 12, yw = ((t.yaw / (Math.PI * 2)) % 1 + 1) % 1; objects.setUint8(o, k); objects.setUint8(o + 1, t.variant); objects.setUint8(o + 2, Math.round(yw * 256) & 255); objects.setUint8(o + 3, clamp(Math.round(t.scale * 64), 1, 255)); objects.setFloat32(o + 4, t.x, true); objects.setFloat32(o + 8, t.z, true); });
    const h16 = new Uint16Array(H.length); for (let i = 0; i < H.length; i++) { const v = Math.round((H[i]! - MIN) / STEP); if (v < 0 || v > 65535) throw new Error(`высота ${H[i]} не влезает`); h16[i] = v; }
    const parts: [string, ArrayBufferView, object?][] = [['height', h16, { min: MIN, step: STEP }], ['splat', splat], ['nav', nav], ...(anyWater ? [['depth', depth] as [string, ArrayBufferView]] : []), ['rail', this.rail], ['objects', objects]];
    const sections: WorldFile['sections'] = {}, chunks: Buffer[] = []; let off = 0;
    for (const [k, v, more] of parts) { const b = Buffer.from(v.buffer, v.byteOffset, v.byteLength); sections[k] = { off, len: b.length, ...more }; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } }
    const json = { version: 2, chapter: D.chapter, seed: D.seed, z0, rows, objectTypes: names, objectR: D.types.map((t) => t[1]), points: this.points, places: this.placed, walls: this.walls, floors: this.floors, ...(this.roads.length ? { roads: this.roads } : {}), sections } as WorldFile;
    return { json, bin: Buffer.concat(chunks), list };
  }
  private waterAt(x: number, z: number) { this.height(x, z); return this.water; }
}
const r3 = (v: number) => Math.round(v * 1000) / 1000;
