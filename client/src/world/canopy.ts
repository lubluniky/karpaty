/**
 * Кроны над землёй: сколько луны и неба доходит до каждого метра. Теней от луны в движке нет, без этого лес стоял бы как на стадионе.
 * Считается один раз из стволов главы и направления луны; луна заметно сдвинулась — пересчитываем.
 */
import { DataArrayTexture, LinearFilter, NoColorSpace, RGFormat, UnsignedByteType, Vector3 } from 'three';
import { shared } from '../engine/shared.ts';
import { EDGE, TILE, type WorldData } from './data.ts';

/** Ель: высота, с какой высоты живые ветви, размах кроны; всё в метрах при scale = 1. */
const H = 22, LIVE = 7.5, SPREAD = 2.9, STEPS = 8, SKY = 6;

export interface Canopy {
  readonly tex: DataArrayTexture;
  /** r — луна, g — небо, 0–255; по EDGE² на плитку. */
  readonly data: Uint8Array;
  /** Доля луны в точке, 0–1. */
  moon(x: number, z: number): number;
  /** Пересчитать, если луна ушла. */
  sync(): void;
}

export function createCanopy(d: WorldData): Canopy {
  const data = new Uint8Array(d.tiles * EDGE * EDGE * 2), tex = new DataArrayTexture(data, EDGE, EDGE, d.tiles), was = new Vector3(), now = new Vector3(), spruce = d.types.map((t) => t === 'spruce');
  tex.format = RGFormat; tex.type = UnsignedByteType; tex.colorSpace = NoColorSpace; tex.magFilter = tex.minFilter = LinearFilter; tex.unpackAlignment = 1;
  const CELLS = TILE * TILE, cell = (x: number, z: number) => {
    const r = Math.floor(z / TILE) - d.z0; if (r < 0 || r >= d.rows) return -1; const c = Math.floor(x / TILE) - d.x0[r]!; if (c < 0 || c >= d.nx[r]!) return -1;
    return (d.first[r]! + c) * CELLS + (z - (r + d.z0) * TILE) * TILE + x - (c + d.x0[r]!) * TILE;
  };
  const blob = (to: Float32Array, x: number, z: number, r: number, k: number) => {
    for (let j = Math.ceil(z - r), je = Math.floor(z + r); j <= je; j++) for (let i = Math.ceil(x - r), ie = Math.floor(x + r); i <= ie; i++) {
      const q = 1 - ((i - x) ** 2 + (j - z) ** 2) / (r * r); if (q <= 0) continue; const c = cell(i, j); if (c >= 0) to[c]! += k * q;
    }
  };
  // Пересчёт стоит полтораста миллисекунд. Первый идёт разом, на загрузке, остальные по кусочку за кадр: солнце встаёт без рывка.
  const FRAMES = 60; let work: Generator<void> | null = null;
  function* bake(): Generator<void> {
    const pack = Math.ceil(d.count / (FRAMES * 0.6)), row = Math.ceil(d.tiles / (FRAMES * 0.4));
    const moon = new Float32Array(d.tiles * CELLS), sky = new Float32Array(d.tiles * CELLS), low = Math.max(0.12, now.y), dx = -now.x / low, dz = -now.z / low;
    for (let i = 0; i < d.count; i++) {
      if (i % pack === pack - 1) yield;
      if (!spruce[d.type[i]!]) continue; const s = d.scale[i]!, x = d.x[i]!, z = d.z[i]!;
      blob(sky, x, z, SKY, 0.34);
      for (let k = 0; k < STEPS; k++) { const f = (k + 0.5) / STEPS, h = (LIVE + (H - LIVE) * f) * s; blob(moon, x + dx * h, z + dz * h, Math.max(0.9, SPREAD * s * (1 - f) ** 0.72), 0.5); }
    }
    const out = new Uint8Array(data.length);
    for (let t = 0; t < d.tiles; t++) { if (t % row === row - 1) yield; for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
      // Последний ряд и столбец — это начало соседа, иначе на стыке плиток шов.
      const c = i < TILE && j < TILE ? t * CELLS + j * TILE + i : cell(d.tileX[t]! + i, d.tileZ[t]! + j), o = ((t * EDGE + j) * EDGE + i) * 2;
      out[o] = c < 0 ? 40 : Math.round(255 * Math.exp(-moon[c]!)); out[o + 1] = c < 0 ? 128 : Math.round(255 * (0.42 + 0.58 * Math.exp(-sky[c]!)));
    } }
    data.set(out); tex.needsUpdate = true;
  }
  return {
    tex, data,
    moon(x, z) { const r = Math.floor(z / TILE) - d.z0; if (r < 0 || r >= d.rows) return 0; const c = Math.floor(x / TILE) - d.x0[r]!; if (c < 0 || c >= d.nx[r]!) return 0; const t = d.first[r]! + c; return data[((t * EDGE + Math.round(z - d.tileZ[t]!)) * EDGE + Math.round(x - d.tileX[t]!)) * 2]! / 255; },
    sync() { const m = shared.uMoon.value; now.set(m.x, m.y, m.z).normalize(); if (now.dot(was) <= 0.998) { const first = was.lengthSq() === 0; was.copy(now); work = bake(); if (first) while (!work.next().done); } if (work?.next().done) work = null; },
  };
}

/** Луна доходит не вся: k — выражение GLSL от 0 до 1. Вставляет движковый кусок света с этой поправкой. */
export function moonlit(chunk: string, k: string): string {
  const from = 'directLight.color *= 1.0 - zRoom.a;';
  if (!chunk.includes(from)) throw new Error('движок изменился: не нашёл, где гаснет луна');
  return chunk.replace(from, `directLight.color *= ( 1.0 - zRoom.a ) * ( ${k} );`);
}
