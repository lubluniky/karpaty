/** Одна бесшовная 3D-текстура шума на все эффекты: огонь, угли, дым, кора, камень. 32³, 128 КБ. */
import { Data3DTexture, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

const N = 32;
let tex: Data3DTexture | undefined;

/** Градиентный шум с периодом, ячеек cells на ребро. */
function perlin(cells: number, seed: number): Float32Array {
  const g = new Float32Array(cells ** 3 * 3);
  let s = seed;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < g.length; i += 3) {
    const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    g[i] = r * Math.cos(a); g[i + 1] = r * Math.sin(a); g[i + 2] = z;
  }
  const out = new Float32Array(N ** 3), f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = (x / N) * cells, py = (y / N) * cells, pz = (z / N) * cells;
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz), fx = px - ix, fy = py - iy, fz = pz - iz;
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const cx = c & 1, cy = (c >> 1) & 1, cz = c >> 2;
      const k = (((iz + cz) % cells) * cells * cells + ((iy + cy) % cells) * cells + ((ix + cx) % cells)) * 3;
      const w = (cx ? f(fx) : 1 - f(fx)) * (cy ? f(fy) : 1 - f(fy)) * (cz ? f(fz) : 1 - f(fz));
      v += w * (g[k]! * (fx - cx) + g[k + 1]! * (fy - cy) + g[k + 2]! * (fz - cz));
    }
    out[o++] = v;
  }
  return out;
}

/** r, g — крупный шум (два независимых поля), b — средний, a — мелкий гребнистый. Все около 0.5. */
export function noise3(): Data3DTexture {
  if (tex) return tex;
  const a = perlin(4, 11), b = perlin(4, 77), c = perlin(8, 5), d = perlin(8, 131), e = perlin(16, 9);
  const px = new Uint8Array(N ** 3 * 4), q = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  for (let i = 0; i < N ** 3; i++) {
    px[i * 4] = q(a[i]! * 1.5 + c[i]! * 0.35);
    px[i * 4 + 1] = q(b[i]! * 1.5 + d[i]! * 0.35);
    px[i * 4 + 2] = q(c[i]! * 1.5 + e[i]! * 0.4);
    px[i * 4 + 3] = q(1 - Math.min(1, Math.abs(d[i]! * 2.6 + e[i]! * 0.7)) * 2);
  }
  tex = new Data3DTexture(px, N, N, N);
  tex.format = RGBAFormat; tex.type = UnsignedByteType;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}
