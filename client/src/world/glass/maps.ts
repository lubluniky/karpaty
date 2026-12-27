/** Картинки стекла считаются один раз на загрузке: файлов и чужих лицензий нет. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, RGFormat } from 'three';

function dice(seed: number): () => number { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }

/** 256², без шва. R — крупные разводы, G — царапины, B — средний шум, A — мелкий. */
export function tile(n = 256): DataTexture {
  const rnd = dice(41), d = new Uint8Array(n * n * 4), f = new Float32Array(n * n), scratch = new Float32Array(n * n);
  const noise = (k: number, octaves: [number, number][], hard: number): void => {
    f.fill(0); let sum = 0;
    for (const [cells, w] of octaves) {
      const g = Float32Array.from({ length: cells * cells }, rnd); sum += w;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = x / n * cells, fy = y / n * cells, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
        const i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        f[y * n + x]! += w * ((g[j * cells + i]! * (1 - u) + g[j * cells + i1]! * u) * (1 - v) + (g[j1 * cells + i]! * (1 - u) + g[j1 * cells + i1]! * u) * v);
      }
    }
    for (let i = 0; i < f.length; i++) d[i * 4 + k] = 255 * Math.min(1, Math.max(0, (f[i]! / sum - 0.5) * hard + 0.5));
  };
  noise(0, [[4, 1], [8, 0.6], [16, 0.4], [32, 0.25], [64, 0.15]], 2);
  noise(2, [[12, 1], [24, 0.7], [48, 0.5], [96, 0.3]], 1.9);
  noise(3, [[32, 1], [64, 0.8], [128, 0.5]], 1.7);
  // Царапины: длинные слабые от тряпки, редкие короткие и яркие.
  for (let s = 0; s < 46; s++) {
    const deep = s % 7 === 0, a = (deep ? rnd() * 6.28 : 0.5 + rnd() * 0.9), len = n * (deep ? 0.05 + rnd() * 0.12 : 0.15 + rnd() * 0.5), turn = (rnd() - 0.5) * 0.006, w = deep ? 0.9 : 0.16 + rnd() * 0.3;
    let x = rnd() * n, y = rnd() * n, t = a;
    for (let i = 0; i < len; i++) { x += Math.cos(t); y += Math.sin(t); t += turn; const e = Math.sin(Math.PI * i / len) * w, k = (((y | 0) % n + n) % n) * n + (((x | 0) % n + n) % n); scratch[k] = Math.max(scratch[k]!, e); }
  }
  for (let i = 0; i < scratch.length; i++) d[i * 4 + 1] = scratch[i]! * 255;
  const t = new DataTexture(d, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Трещина от удара: R — расстояние до ближайшей линии (0–2 см при ширине 0,9 м), G — номер осколка. */
export function crack(n = 1024): DataTexture {
  const rnd = dice(1933), rays = 13, rings = [0.045, 0.13, 0.27], steps = 11, segs: number[] = [];
  const angle: number[][] = Array.from({ length: rays }, (_, i) => { let a = (i + 0.7 * rnd()) / rays * Math.PI * 2; return Array.from({ length: steps + 1 }, () => (a += (rnd() - 0.5) * 0.17)); });
  const at = (i: number, r: number) => { const k = Math.min(steps - 1e-4, r / 0.72 * steps), j = Math.floor(k), a = angle[i]!; return a[j]! + (a[j + 1]! - a[j]!) * (k - j); };
  const reach = Array.from({ length: rays }, (_, i) => (i % 3 === 1 ? 0.14 + rnd() * 0.2 : 0.72));
  for (let i = 0; i < rays; i++) for (let j = 0; j < steps; j++) { const r0 = j / steps * 0.72, r1 = Math.min(reach[i]!, (j + 1) / steps * 0.72); if (r1 > r0) segs.push(Math.cos(at(i, r0)) * r0, Math.sin(at(i, r0)) * r0, Math.cos(at(i, r1)) * r1, Math.sin(at(i, r1)) * r1); }
  rings.forEach((r) => { let last = r; for (let i = 0; i < rays; i++) { const next = i === rays - 1 ? r : r * (0.6 + rnd() * 0.8), a = at(i, last), b = at((i + 1) % rays, next); if (r < 0.1 || rnd() < 0.45) segs.push(Math.cos(a) * last, Math.sin(a) * last, Math.cos(b) * next, Math.sin(b) * next); last = next; } });
  const d = new Uint8Array(n * n * 2), R = 0.02 / 0.9, near = new Float32Array(n * n).fill(R), S = 256, id = new Uint8Array(S * S), T = Math.PI * 2, c = (a: number) => Math.min(n - 1, Math.max(0, Math.floor((a + 0.5) * n)));
  // Каждая линия трогает только свою полоску.
  for (let s = 0; s < segs.length; s += 4) {
    const ax = segs[s]!, ay = segs[s + 1]!, bx = segs[s + 2]!, by = segs[s + 3]!, ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey + 1e-9;
    for (let y = c(Math.min(ay, by) - R), y1 = c(Math.max(ay, by) + R); y <= y1; y++) for (let x = c(Math.min(ax, bx) - R), x1 = c(Math.max(ax, bx) + R); x <= x1; x++) {
      const px = (x + 0.5) / n - 0.5 - ax, py = (y + 0.5) / n - 0.5 - ay, t = Math.min(1, Math.max(0, (px * ex + py * ey) / l)), q = Math.hypot(px - ex * t, py - ey * t), i = y * n + x; if (q < near[i]!) near[i] = q;
    }
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const px = (x + 0.5) / S - 0.5, py = (y + 0.5) / S - 0.5, r = Math.hypot(px, py), a = Math.atan2(py, px); let best = 9, sector = 0;
    for (let i = 0; i < rays; i++) { const g = (((a - at(i, r)) % T) + T) % T; if (g < best) { best = g; sector = i; } }
    id[y * S + x] = ((sector * 7) % 24) / 24 * 255;
  }
  for (let y = 0, q = n / S; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; d[i * 2] = near[i]! / R * 255; d[i * 2 + 1] = id[Math.floor(y / q) * S + Math.floor(x / q)]!; }
  const t = new DataTexture(d, n, n, RGFormat); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
