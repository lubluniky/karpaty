/** Поверхности земли и пути: один массив текстур на рельеф и рельсы. Печёт tools/worldgen/ground.ts. */
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, RGFormat, SRGBColorSpace, UnsignedByteType } from 'three';

export const LAYERS = ['moss', 'needles', 'mud', 'gravel', 'wood', 'rust', 'cliff'] as const;
/** Сколько раз слой повторяется на 64 м: целое число, чтобы сдвиг начала координат по плиткам не сдвигал рисунок. */
export const REPEAT = [30, 42, 32, 36, 64, 32, 15];
export interface Ground { color: { value: DataArrayTexture }; normal: { value: DataArrayTexture }; load(aniso: number): Promise<void> }
const S = 1024, N = LAYERS.length, FLAT = [[52, 56, 40], [58, 44, 32], [70, 60, 48], [84, 84, 84], [54, 50, 46], [70, 42, 28], [66, 62, 58]];

function make(rgb: Uint8Array<ArrayBuffer>, nrm: Uint8Array<ArrayBuffer>, s: number, aniso: number): [DataArrayTexture, DataArrayTexture] {
  const a = new DataArrayTexture(rgb, s, s, N), b = new DataArrayTexture(nrm, s, s, N);
  a.format = RGBAFormat; a.colorSpace = SRGBColorSpace; b.format = RGFormat; b.colorSpace = NoColorSpace;
  for (const t of [a, b]) {
    t.type = UnsignedByteType; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true;
  }
  return [a, b];
}

let one: Ground | null = null;
export function ground(): Ground {
  if (one) return one;
  const a = new Uint8Array(4 * 4 * 4 * N), b = new Uint8Array(4 * 4 * 2 * N).fill(128);
  for (let i = 0; i < 16 * N; i++) { const q = FLAT[i >> 4]!; a[i * 4] = q[0]!; a[i * 4 + 1] = q[1]!; a[i * 4 + 2] = q[2]!; a[i * 4 + 3] = 128; }
  const [c, n] = make(a, b, 4, 1); let job: Promise<void> | null = null;
  const g: Ground = { color: { value: c }, normal: { value: n }, load: (aniso) => job ??= load(aniso) };
  async function load(aniso: number) {
    const rgb = new Uint8Array(S * S * 4 * N), nrm = new Uint8Array(S * S * 2 * N), cv = document.createElement('canvas'); cv.width = S; cv.height = S * 4;
    const x = cv.getContext('2d', { willReadFrequently: true })!, blobs = LAYERS.map((l) => fetch(`/assets/world/ground-${l}.webp`).then((r) => { if (!r.ok) throw new Error(`ground-${l}: ${r.status}`); return r.blob(); }));
    // По одному: четыре мегапикселя за раз, телефону хватает памяти.
    for (let l = 0; l < N; l++) {
      const bmp = await createImageBitmap(await blobs[l]!, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); x.drawImage(bmp, 0, 0); bmp.close();
      const p = x.getImageData(0, 0, S, S * 4).data, Q = S * S, o = l * Q;
      for (let k = 0; k < Q; k++) {
        const i = (o + k) * 4, j = k * 4; rgb[i] = p[j]!; rgb[i + 1] = p[j + 1]!; rgb[i + 2] = p[j + 2]!; rgb[i + 3] = p[j + Q * 4 + 1]!;
        nrm[(o + k) * 2] = p[j + Q * 8 + 1]!; nrm[(o + k) * 2 + 1] = p[j + Q * 12 + 1]!;
      }
    }
    cv.width = cv.height = 0; const old = [g.color.value, g.normal.value]; [g.color.value, g.normal.value] = make(rgb, nrm, S, aniso); for (const t of old) t.dispose();
  }
  return one = g;
}
