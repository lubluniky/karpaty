/** Разобранный файл мира: одни и те же массивы читают земля, растения, вода и игра. */
export interface WorldData {
  chapter: number; seed: number;
  /** сторона карты, м; центр в нуле */
  size: number;
  /** (size+1)², метры, индекс (z+size/2)*(size+1) + (x+size/2) */
  heights: Float32Array;
  /** size², биты: 0 можно идти, 1 вода, 2 глубоко, 3 тропа, 4 нельзя строить */
  nav: Uint8Array;
  /** size², глубина воды в 1/20 м; уровень воды = height + depth/20 */
  depth: Uint8Array | null;
  /** size²·4, вес земли: 0 трава, 1 лесная подстилка, 2 тропа и голая земля, 3 песок или камень */
  splat: Uint8Array;
  types: string[];
  count: number;
  type: Uint8Array; variant: Uint8Array;
  x: Float32Array; y: Float32Array; z: Float32Array;
  yaw: Float32Array; scale: Float32Array; hp: Uint32Array;
  /** радиус ствола по типу, 0 — сквозь него ходят */
  radius: number[];
  points: Record<string, { x: number; z: number; yaw: number; r: number }>;
}

export function heightAt(d: WorldData, x: number, z: number): number {
  const n = d.size + 1, h = d.size / 2;
  const u = Math.min(d.size - 0.001, Math.max(0, x + h)), v = Math.min(d.size - 0.001, Math.max(0, z + h));
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i, H = d.heights;
  return (H[k]! * (1 - a) + H[k + 1]! * a) * (1 - b) + (H[k + n]! * (1 - a) + H[k + n + 1]! * a) * b;
}

/** Заглушка для песочниц: берег на юге (z > 40), поляна с костром в нуле, вокруг берёзы. Настоящий мир делает tools/worldgen. */
export function fakeWorld(seed = 1, size = 256): WorldData {
  let s = seed * 2654435761 >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash = (i: number, j: number) => { let t = Math.imul(i, 374761393) + Math.imul(j, 668265263) + seed | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const noise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const shore = (x: number) => 40 + 9 * Math.sin(x * 0.045) + 5 * noise(x * 0.09, 7);
  const f = (x: number, z: number) => {
    const r = Math.hypot(x, z), hill = 9 * noise(x * 0.018 + 5, z * 0.018) + 2.2 * noise(x * 0.07, z * 0.07) + 0.35 * noise(x * 0.35, z * 0.35) - 2;
    const land = 1.6 + (hill - 1.6 + 1) * ss(9, 34, r), d = z - shore(x);
    return land * (1 - ss(-14, 4, d)) + (0.35 - 0.16 * Math.max(0, d + 4)) * ss(-14, 4, d);
  };
  const n = size + 1, h = size / 2, heights = new Float32Array(n * n), nav = new Uint8Array(size * size), depth = new Uint8Array(size * size), splat = new Uint8Array(size * size * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = Math.max(-6, f(i - h, j - h));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i - h + 0.5, z = j - h + 0.5, k = j * size + i, y = f(x, z), w = Math.max(0, -y), r = Math.hypot(x, z);
    const path = 1 - ss(0.8, 2.4, Math.abs(x - 6 * Math.sin(z * 0.06))) , sand = ss(-9, -1, z - shore(x)), bare = Math.max(1 - ss(1.6, 4.5, r + noise(x * 0.8, z * 0.8)), z < 0 ? path : 0), litter = ss(0.42, 0.62, noise(x * 0.06 + 9, z * 0.06)) * ss(7, 16, r);
    const q = [Math.max(0, 1 - bare - sand - litter), litter * (1 - bare) * (1 - sand), bare * (1 - sand), sand], sum = q[0]! + q[1]! + q[2]! + q[3]! || 1;
    for (let c = 0; c < 4; c++) splat[k * 4 + c] = Math.round(q[c]! / sum * 255);
    depth[k] = Math.min(255, w * 20); nav[k] = (w < 1.1 ? 1 : 0) | (w > 0 ? 2 : 0) | (w >= 1.1 ? 4 : 0) | (bare > 0.5 ? 8 : 0);
  }
  const types = ['birch', 'pine', 'rock', 'bush', 'log'], radius = [0.3, 0.4, 0.9, 0, 0.5], list: number[][] = [];
  for (let gz = -h + 4; gz < h - 4; gz += 4.2) for (let gx = -h + 4; gx < h - 4; gx += 4.2) {
    const x = gx + (rnd() - 0.5) * 3.6, z = gz + (rnd() - 0.5) * 3.6, r = Math.hypot(x, z), a = rnd(), b = rnd(), c = rnd(), e = rnd();
    if (r < 8.5 || z > shore(x) - 9 || (z < 0 && Math.abs(x - 6 * Math.sin(z * 0.06)) < 2.2)) continue;
    const dense = noise(x * 0.04 + 3, z * 0.04), t = a < 0.62 * (0.45 + dense) ? 0 : a < 0.72 ? (r > 26 ? 1 : 3) : a < 0.77 ? 2 : a < 0.84 ? 3 : a < 0.86 ? 4 : -1;
    if (t >= 0) list.push([t, b * 4 | 0, x, z, c * Math.PI * 2, 0.8 + e * 0.5]);
  }
  const count = list.length, d: WorldData = {
    chapter: 1, seed, size, heights, nav, depth, splat, types, count, radius,
    type: new Uint8Array(count), variant: new Uint8Array(count), x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count),
    yaw: new Float32Array(count), scale: new Float32Array(count), hp: new Uint32Array(count).fill(4),
    points: { start: { x: 3, z: 30, yaw: Math.PI, r: 3 }, camp1: { x: 0, z: 0, yaw: 0, r: 8 }, beacon: { x: 0, z: -110, yaw: 0, r: 6 }, spawn_whisper_1: { x: -30, z: -30, yaw: 0, r: 6 } },
  };
  list.forEach((o, i) => { d.type[i] = o[0]!; d.variant[i] = o[1]!; d.x[i] = o[2]!; d.z[i] = o[3]!; d.y[i] = heightAt(d, o[2]!, o[3]!); d.yaw[i] = o[4]!; d.scale[i] = o[5]!; });
  return d;
}
