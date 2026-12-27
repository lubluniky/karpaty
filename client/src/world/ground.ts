/** Поверхности земли и пути: один массив текстур на рельеф и рельсы. Набор ground в tools/tex/sets.mjs, жмёт tools/tex/pack.mjs. */
import { DataArrayTexture, type Texture, type WebGLRenderer } from 'three';
import { textures } from '../engine/textures.ts';

export const LAYERS = ['moss', 'needles', 'mud', 'gravel', 'wood', 'rust', 'cliff'] as const;
/** Сколько раз слой повторяется на 64 м: целое число, чтобы сдвиг начала координат по плиткам не сдвигал рисунок. */
export const REPEAT = [30, 42, 32, 36, 64, 32, 15];
/** color: rgb и высота в альфе. normal: наклон по x в красном, по z в зелёном, в шейдере .xy * 2. - 1.004. */
export interface Ground { color: { value: Texture }; normal: { value: Texture }; load(aniso: number, r?: WebGLRenderer): Promise<void> }
const FLAT = ['#343828', '#3a2c20', '#463c30', '#545454', '#36322e', '#462a1c', '#423e3a'], N = LAYERS.length;

let one: Ground | null = null;
export function ground(): Ground {
  if (one) return one;
  const empty = () => { const t = new DataArrayTexture(new Uint8Array(4 * N).fill(128), 1, 1, N); t.needsUpdate = true; return t; }; let job: Promise<void> | null = null;
  const g: Ground = { color: { value: empty() }, normal: { value: empty() }, load: (aniso, r) => (r ? (job ??= load(aniso, r)) : job ?? Promise.resolve()) }; // без рисовальщика не грузим: это сделает сосед, у которого он есть
  async function load(anisotropy: number, r: WebGLRenderer) {
    const tx = textures(r), o = { owner: 'земля', layers: N, anisotropy };
    const c = tx.load('ground/color', { ...o, priority: 100, flat: FLAT }), n = tx.load('ground/normal', { ...o, priority: 90, flat: [[128, 128, 128, 128]] });
    c.follow(g.color); n.follow(g.normal); await Promise.all([c.ready, n.ready]);
  }
  return one = g;
}
