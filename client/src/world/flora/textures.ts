/** Атлас леса: массив слоёв 1024² из сканов (tools/flora/atlas.py), мипы свои — крона вдали не редеет. */
import { CompressedArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture } from 'three';

/** Порядок слоёв — номера в геометрии. Первые SOLIDS твёрдые: в альфе высота, у листвы вырез. */
export const LAYER = { bark: 0, rock: 1, moss: 2, bough: 3, under: 4 } as const;
export const SOLIDS = 3;
const NAMES = Object.keys(LAYER), S = 1024;
interface Mip { data: Uint8Array; width: number; height: number }
export interface Atlas { albedo: Texture; normal: Texture; bytes: number }

const chain = (size: number, depth: number): Mip[] => Array.from({ length: Math.log2(size) + 1 }, (_, l) => { const s = size >> l; return { data: new Uint8Array(s * s * 4 * depth), width: s, height: s }; });
async function pixels(name: string, size: number): Promise<Uint8ClampedArray> {
  const r = await fetch(`/assets/textures/flora/${name}.webp`); if (!r.ok) throw new Error(`нет текстуры ${name}`);
  const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, size, size); b.close(); const d = g.getImageData(0, 0, size, size).data; c.width = c.height = 0; return d;
}

export async function loadAtlas(): Promise<Atlas> {
  const D = NAMES.length, M = chain(S, D), N = chain(S / 2, D);
  await Promise.all(NAMES.map(async (name, k) => {
    const [c, n, nh] = await Promise.all([pixels(`${name}_c`, S), pixels(`${name}_n`, S), pixels(`${name}_n`, S / 2)]), leaf = k >= SOLIDS;
    const a = M[0]!.data.subarray(k * S * S * 4, (k + 1) * S * S * 4); a.set(c); for (let i = 3; i < a.length; i += 4) a[i] = n[i - 1]!;
    N[0]!.data.set(nh, k * S * S);
    for (let l = 1; l < M.length; l++) half(M[l - 1]!, M[l]!, k, leaf);
    for (let l = 1; l < N.length; l++) half(N[l - 1]!, N[l]!, k, false);
    if (leaf) keepCover(M, k);
  }));
  const tex = (m: Mip[], srgb: boolean) => {
    const t = new CompressedArrayTexture(m as never, m[0]!.width, m[0]!.width, D, RGBAFormat as never, UnsignedByteType);
    t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
  };
  return { albedo: tex(M, true), normal: tex(N, false), bytes: [...M, ...N].reduce((q, m) => q + m.data.length, 0) };
}
/** Мип вдвое меньше. У листвы цвет взвешен вырезом, иначе вокруг неё появляется кайма. */
function half(a: Mip, b: Mip, k: number, leaf: boolean) {
  const n = a.width, s = b.width, A = a.data.subarray(k * n * n * 4), B = b.data.subarray(k * s * s * 4), w4 = n * 4;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const p = (y * 2 * n + x * 2) * 4, q = p + 4, u = p + w4, v = u + 4, o = (y * s + x) * 4;
    const wp = leaf ? A[p + 3]! + 1 : 1, wq = leaf ? A[q + 3]! + 1 : 1, wu = leaf ? A[u + 3]! + 1 : 1, wv = leaf ? A[v + 3]! + 1 : 1, w = wp + wq + wu + wv;
    for (let c = 0; c < 3; c++) B[o + c] = (A[p + c]! * wp + A[q + c]! * wq + A[u + c]! * wu + A[v + c]! * wv) / w;
    const avg = (A[p + 3]! + A[q + 3]! + A[u + 3]! + A[v + 3]!) / 4; B[o + 3] = leaf ? avg * 0.6 + 0.4 * Math.max(A[p + 3]!, A[q + 3]!, A[u + 3]!, A[v + 3]!) : avg; // тонкие веточки не рвутся вдали
  }
}
/** Доля закрашенного после порога одна на всех мипах. */
function keepCover(m: Mip[], k: number) {
  const hist = new Uint32Array(256), at = (d: Uint8Array, q: number) => { const t = Math.ceil(128 / q); let c = 0; for (let i = t; i < 256; i++) c += hist[i]!; return c / (d.length / 4); };
  let want = 0;
  for (let l = 0; l < m.length - 2; l++) {
    const s = m[l]!.width, d = m[l]!.data.subarray(k * s * s * 4, (k + 1) * s * s * 4); hist.fill(0); for (let i = 3; i < d.length; i += 4) hist[d[i]!]!++;
    if (!l) { want = at(d, 1); continue; }
    let lo = 0.4, hi = 6; for (let i = 0; i < 9; i++) { const q = (lo + hi) / 2; if (at(d, q) < want) lo = q; else hi = q; }
    for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, d[i]! * lo);
  }
}
