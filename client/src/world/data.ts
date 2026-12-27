/**
 * Разобранный мир: одни и те же массивы читают земля, лес, путь и игра. Формат файлов — docs/world.md.
 * Мир — лента квадратных плиток 64×64 м в обычных мировых x, z вокруг рельсов. Путь идёт в сторону +Z и не разворачивается (|yaw| < 1).
 */
export const TILE = 64, EDGE = TILE + 1;
/** биты nav */
export const NAV = { walk: 1, water: 2, deep: 4, path: 8, noBuild: 16, track: 32 } as const;

export interface Point { x: number; z: number; yaw: number; r: number; /** высота, если точка не на земле */ y?: number; /** место на пути, если точка на рельсах */ s?: number }
/** Стена или низкий предмет: повёрнутая коробка, hx и hz — полуразмеры вдоль своих осей, y0…y1 в мире. */
export interface Wall { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }
/** Пол выше земли. С y1 — ступени или пандус: от y к y1 вдоль своей оси axis, от меньшей координаты к большей. */
export interface Floor { x: number; z: number; hx: number; hz: number; yaw: number; y: number; y1?: number; axis?: 'x' | 'z' }
/** Постройка: геометрию по id грузит client/src/world/places. */
export interface PlaceRef { id: string; x: number; y: number; z: number; yaw: number }
export interface WorldData {
  chapter: number; seed: number;
  /** Ряд r — это z от (z0+r)·64; в нём плитки со столбца x0[r] по x0[r]+nx[r]−1, их номера с first[r]. */
  z0: number; rows: number; x0: Int32Array; nx: Int32Array; first: Int32Array; tiles: number;
  /** угол плитки, м */
  tileX: Int32Array; tileZ: Int32Array;
  /** плитки × 65×65, метры, индекс t·65² + j·65 + i; общий край записан в обеих плитках */
  heights: Float32Array;
  /** плитки × 65×65 × 4, вес земли: 0 мох и трава, 1 лесная подстилка, 2 тропа и грязь, 3 щебень и камень */
  splat: Uint8Array;
  /** плитки × 64×64 */
  nav: Uint8Array;
  /** плитки × 64×64, глубина воды в 1/20 м; null — воды нет */
  depth: Uint8Array | null;
  /** Ось пути, точки через 4 м по длине: x, y (верх головки рельса), z. Между ними Кэтмелл–Ром, см. railAt. */
  rail: Float32Array;
  types: string[]; /** радиус ствола по типу, 0 — сквозь него ходят */ radius: number[];
  /** Предметы лежат по рядам: в ряду r — с objFirst[r] до objFirst[r+1]. */
  count: number; objFirst: Int32Array;
  type: Uint8Array; variant: Uint8Array;
  x: Float32Array; y: Float32Array; z: Float32Array; yaw: Float32Array; scale: Float32Array; hp: Uint32Array;
  points: Record<string, Point>;
  walls: Wall[]; floors: Floor[]; places: PlaceRef[];
}

/** Номер плитки или −1. */
export function tileAt(d: WorldData, x: number, z: number): number {
  const r = Math.floor(z / TILE) - d.z0; if (r < 0 || r >= d.rows) return -1;
  const c = Math.floor(x / TILE) - d.x0[r]!; return c < 0 || c >= d.nx[r]! ? -1 : d.first[r]! + c;
}
/** За краем ленты — высота ближайшей плитки ряда. */
export function heightAt(d: WorldData, x: number, z: number): number {
  let r = Math.floor(z / TILE) - d.z0; r = r < 0 ? 0 : r >= d.rows ? d.rows - 1 : r;
  let c = Math.floor(x / TILE) - d.x0[r]!; c = c < 0 ? 0 : c >= d.nx[r]! ? d.nx[r]! - 1 : c;
  const t = d.first[r]! + c, u = x - d.tileX[t]!, v = z - d.tileZ[t]!, uu = u < 0 ? 0 : u > 63.999 ? 63.999 : u, vv = v < 0 ? 0 : v > 63.999 ? 63.999 : v;
  const i = uu | 0, j = vv | 0, a = uu - i, b = vv - j, k = t * EDGE * EDGE + j * EDGE + i, H = d.heights;
  return (H[k]! * (1 - a) + H[k + 1]! * a) * (1 - b) + (H[k + EDGE]! * (1 - a) + H[k + EDGE + 1]! * a) * b;
}
/** Клетка nav (или depth) под точкой; за краем — 0. */
export function cellAt(d: WorldData, a: Uint8Array | null, x: number, z: number): number {
  const t = a ? tileAt(d, x, z) : -1; if (t < 0) return 0;
  return a![t * TILE * TILE + Math.floor(z - d.tileZ[t]!) * TILE + Math.floor(x - d.tileX[t]!)]!;
}

export const RAIL_STEP = 4;
export const railLength = (rail: ArrayLike<number>) => (rail.length / 3 - 1) * RAIL_STEP;
export interface RailPose { x: number; y: number; z: number; /** по ходу */ yaw: number; /** уклон, dy/ds */ grade: number }
/** Место на рельсах в s метрах от начала; за концами путь продолжается по прямой. То же самое считает сервер. */
export function railAt(rail: ArrayLike<number>, s: number, out: RailPose): RailPose {
  const n = rail.length / 3 - 1, L = n * RAIL_STEP, q = s < 0 ? 0 : s > L ? L : s, i = Math.min(n - 1, Math.floor(q / RAIL_STEP)), t = q / RAIL_STEP - i;
  const b = i * 3, c = b + 3, a = i ? b - 3 : -1, e = i < n - 1 ? c + 3 : -1, over = s - q;
  let dx = 0, dy = 0, dz = 0;
  for (let k = 0; k < 3; k++) {
    const p1 = rail[b + k]!, p2 = rail[c + k]!, p0 = a < 0 ? 2 * p1 - p2 : rail[a + k]!, p3 = e < 0 ? 2 * p2 - p1 : rail[e + k]!;
    const m = (p2 - p0) / 2, w = 2 * p0 - 5 * p1 + 4 * p2 - p3, u = 3 * p1 - p0 - 3 * p2 + p3;
    const v = p1 + t * (m + t * (w + t * u) / 2), g = (m + t * (w + 1.5 * t * u)) / RAIL_STEP;
    if (k === 0) { out.x = v; dx = g; } else if (k === 1) { out.y = v; dy = g; } else { out.z = v; dz = g; }
  }
  const l = Math.hypot(dx, dz) || 1; out.x += dx * over; out.y += dy * over; out.z += dz * over;
  out.yaw = Math.atan2(dx, dz); out.grade = dy / l; return out;
}
const pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
/** Ближайшее место на пути. z вдоль пути только растёт, поэтому хватает деления пополам и нескольких уточнений. */
export function nearestS(rail: ArrayLike<number>, x: number, z: number): number {
  const n = rail.length / 3 - 1, L = n * RAIL_STEP; let a = 0, b = n;
  while (b - a > 1) { const m = (a + b) >> 1; if (rail[m * 3 + 2]! <= z) a = m; else b = m; }
  let s = a * RAIL_STEP;
  for (let i = 0; i < 8; i++) {
    railAt(rail, s, pose); const ds = (x - pose.x) * Math.sin(pose.yaw) + (z - pose.z) * Math.cos(pose.yaw), next = Math.min(L, Math.max(0, s + ds));
    if (Math.abs(next - s) < 0.005) return next; s = next;
  }
  return s;
}

type Section = { off: number; len: number; min?: number; step?: number };
export interface WorldFile {
  version: number; chapter: number; seed: number; z0: number; /** [x0, nx] по рядам */ rows: [number, number][];
  objectTypes: string[]; objectR: number[]; points: Record<string, Point>; walls?: Wall[]; floors?: Floor[]; places?: PlaceRef[]; sections: Record<string, Section | undefined>;
}
/** chN.json + chN.bin → массивы. hp берётся из data/objects.json. */
export function parseWorld(f: WorldFile, bin: ArrayBuffer, objects: Record<string, { hp?: number }> = {}): WorldData {
  if (f.version !== 2) throw new Error(`мир версии ${f.version}, а умею 2`);
  const rows = f.rows.length, x0 = new Int32Array(rows), nx = new Int32Array(rows), first = new Int32Array(rows + 1);
  f.rows.forEach(([a, n], r) => { x0[r] = a; nx[r] = n; first[r + 1] = first[r]! + n; });
  const tiles = first[rows]!, E2 = EDGE * EDGE, part = (k: string, len: number) => {
    const q = f.sections[k]; if (!q) throw new Error(`в файле мира нет ${k}`);
    if ((len >= 0 && q.len !== len) || q.off % 4 || q.off + q.len > bin.byteLength) throw new Error(`часть ${k}: длина ${q.len} вместо ${len} или мимо файла`);
    return q;
  };
  const hq = part('height', tiles * E2 * 2), raw = new Uint16Array(bin, hq.off, tiles * E2), heights = new Float32Array(tiles * E2);
  for (let i = 0; i < raw.length; i++) heights[i] = hq.min! + hq.step! * raw[i]!;
  const sp = new Uint16Array(bin, part('splat', tiles * E2 * 2).off, tiles * E2), splat = new Uint8Array(tiles * E2 * 4);
  for (let i = 0; i < sp.length; i++) for (let c = 0; c < 4; c++) splat[i * 4 + c] = ((sp[i]! >> (c * 4)) & 15) * 17;
  const tq = part('rail', -1), oq = part('objects', -1), count = oq.len / 12;
  if (count % 1 || tq.len % 12) throw new Error('objects или rail: длина не кратна записи');
  const d: WorldData = {
    chapter: f.chapter, seed: f.seed, z0: f.z0, rows, x0, nx, first, tiles, tileX: new Int32Array(tiles), tileZ: new Int32Array(tiles), heights, splat,
    nav: new Uint8Array(bin, part('nav', tiles * TILE * TILE).off, tiles * TILE * TILE), depth: f.sections.depth ? new Uint8Array(bin, part('depth', tiles * TILE * TILE).off, tiles * TILE * TILE) : null,
    rail: new Float32Array(bin, tq.off, tq.len / 4), types: f.objectTypes, radius: f.objectR, count, objFirst: new Int32Array(rows + 1),
    type: new Uint8Array(count), variant: new Uint8Array(count), x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count),
    yaw: new Float32Array(count), scale: new Float32Array(count), hp: new Uint32Array(count), points: f.points, walls: f.walls ?? [], floors: f.floors ?? [], places: f.places ?? [],
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < nx[r]!; c++) { d.tileX[first[r]! + c] = (x0[r]! + c) * TILE; d.tileZ[first[r]! + c] = (f.z0 + r) * TILE; }
  const v = new DataView(bin, oq.off, oq.len);
  for (let i = 0, last = 0; i < count; i++) {
    const o = i * 12, t = v.getUint8(o), x = v.getFloat32(o + 4, true), z = v.getFloat32(o + 8, true), r = Math.floor(z / TILE) - f.z0;
    if (r < last || r >= rows) throw new Error(`предмет ${i} не в своём ряду`); while (last < r) d.objFirst[++last] = i;
    d.type[i] = t; d.variant[i] = v.getUint8(o + 1); d.yaw[i] = v.getUint8(o + 2) / 256 * Math.PI * 2; d.scale[i] = v.getUint8(o + 3) / 64;
    d.x[i] = x; d.z[i] = z; d.hp[i] = objects[f.objectTypes[t]!]?.hp ?? 0; d.y[i] = heightAt(d, x, z);
    if (i === count - 1) while (last < rows) d.objFirst[++last] = count;
  }
  return d;
}

/** Заглушка для песочниц: прямой путь 384 м по z от −64, насыпь, ели по сторонам, поляна справа у s = 180. Настоящий мир — tools/worldgen. */
export function fakeWorld(seed = 1): WorldData {
  let q = Math.imul(seed, 2654435761) >>> 0;
  const rnd = () => { q = (q + 0x6d2b79f5) >>> 0; let t = q; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rows = 6, z0 = -1, nx = 4, tiles = rows * nx, E2 = EDGE * EDGE, ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const f = (x: number, z: number) => { const l = Math.abs(x), wild = 0.9 * Math.sin(x * 0.09 + z * 0.021) + 0.7 * Math.sin(z * 0.06 + 1.3) + 0.25 * Math.sin(x * 0.41) * Math.cos(z * 0.37) + 9 * ss(30, 110, l); return -0.55 * ss(1.7, 2.9, l) - 0.7 * ss(3, 6, l) + 0.35 * ss(6, 9, l) + wild * ss(6, 26, l); };
  const list: number[][] = [], clear = (x: number, z: number) => Math.hypot(x - 22, z - 116) < 13;
  for (let r = 0; r < rows; r++) for (let j = 0; j < 14; j++) for (let i = 0; i < 56; i++) {
    const x = -128 + i * 4.57 + rnd() * 4, z = (z0 + r) * 64 + j * 4.57 + rnd() * 4, a = rnd(), b = rnd(), c = rnd(), e = rnd();
    if (Math.abs(x) < 7 || clear(x, z) || a > 0.8) continue; list.push([a < 0.62 ? 0 : a < 0.68 ? 1 : a < 0.72 ? 2 : a < 0.76 ? 3 : 4, b * 4 | 0, x, z, c * 6.283, 0.75 + e * 0.6]);
  }
  list.sort((a, b) => Math.floor(a[3]! / 64) - Math.floor(b[3]! / 64));
  const count = list.length, d: WorldData = {
    chapter: 1, seed, z0, rows, x0: new Int32Array(rows).fill(-2), nx: new Int32Array(rows).fill(nx), first: Int32Array.from({ length: rows + 1 }, (_, r) => r * nx), tiles,
    tileX: Int32Array.from({ length: tiles }, (_, t) => (t % nx - 2) * 64), tileZ: Int32Array.from({ length: tiles }, (_, t) => (((t / nx) | 0) + z0) * 64),
    heights: new Float32Array(tiles * E2), splat: new Uint8Array(tiles * E2 * 4), nav: new Uint8Array(tiles * TILE * TILE), depth: null,
    rail: Float32Array.from({ length: 97 * 3 }, (_, k) => [0, 0.35, Math.floor(k / 3) * 4 - 64][k % 3]!), types: ['spruce', 'deadspruce', 'rock', 'log', 'fern'], radius: [0.3, 0.2, 0.8, 0.4, 0], count,
    objFirst: Int32Array.from({ length: rows + 1 }, (_, r) => list.filter((o) => o[3]! < (z0 + r) * 64).length), type: new Uint8Array(count), variant: new Uint8Array(count),
    x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count), yaw: new Float32Array(count), scale: new Float32Array(count), hp: new Uint32Array(count).fill(4), walls: [], floors: [], places: [],
    points: { start: { x: 4.5, z: 110, yaw: Math.PI / 2, r: 2 }, stop1: { x: 0, z: 116, yaw: 0, r: 4, s: 180 }, clearing: { x: 22, z: 116, yaw: 0, r: 12 } },
  };
  for (let t = 0; t < tiles; t++) for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
    const x = d.tileX[t]! + i, z = d.tileZ[t]! + j, k = t * E2 + j * EDGE + i, l = Math.abs(x); d.heights[k] = f(x, z);
    const stone = 1 - ss(1.9, 3, l), path = Math.max(clear(x, z) ? 0.5 : 0, 1 - ss(0.6, 1.8, Math.abs(l - 6.5))) * (1 - stone), moss = ss(-0.2, 0.7, Math.sin(x * 0.13) * Math.cos(z * 0.11)) * (1 - stone) * (1 - path);
    [moss, 1 - stone - path - moss, path, stone].forEach((w, c) => { d.splat[k * 4 + c] = Math.max(0, w) * 255; });
    if (i < TILE && j < TILE) d.nav[t * TILE * TILE + j * TILE + i] = Math.abs(x) < 100 ? NAV.walk | (l < 3 ? NAV.track | NAV.noBuild : 0) : 0;
  }
  list.forEach((o, i) => { d.type[i] = o[0]!; d.variant[i] = o[1]!; d.x[i] = o[2]!; d.z[i] = o[3]!; d.y[i] = heightAt(d, o[2]!, o[3]!); d.yaw[i] = o[4]!; d.scale[i] = o[5]!; });
  return d;
}
