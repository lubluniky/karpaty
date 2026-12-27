/** Атлас леса: массив слоёв из сканов. Картинки печёт tools/flora/atlas.py, сжимает и строит мипы tools/tex/pack.mjs flora: крона вдали не редеет. */
import type { Texture, WebGLRenderer } from 'three';
import { textures } from '../../engine/textures.ts';

/** Порядок слоёв — номера в геометрии и в наборе flora из tools/tex/sets.mjs. Первые SOLIDS твёрдые: в альфе высота, у листвы вырез. */
export const LAYER = { bark: 0, rock: 1, moss: 2, bough: 3, under: 4 } as const;
export const SOLIDS = 3;

/** Приехавший атлас. После потери контекста albedo.value и normal.value меняются, поэтому брать их через follow. */
export async function loadAtlas(r: WebGLRenderer, albedo: { value: Texture | null }, normal: { value: Texture | null }): Promise<void> {
  const tx = textures(r), o = { owner: 'лес', layers: Object.keys(LAYER).length };
  const c = tx.load('flora/color', { ...o, priority: 80, flat: ['#3a3027', '#4a4a44', '#2c3418', [30, 38, 20, 0], [34, 44, 20, 0]] }), n = tx.load('flora/normal', { ...o, priority: 70, flat: [[128, 128, 255, 255]] });
  c.follow(albedo as { value: Texture }); n.follow(normal as { value: Texture }); if ((await Promise.all([c.ready, n.ready])).includes(false)) throw new Error('лес: атлас не приехал');
}
