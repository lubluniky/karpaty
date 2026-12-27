/**
 * Как звучит место: своды, мост, виадук и второй ритм колёс за хвостом.
 * Доли места даёт мир (data/biomes/chN.json), метры до Порожняка — сервер. Здесь только вызовы, звук живёт в audio.
 */
import type { World } from '../world/types.ts';
import type { Audio } from './art.ts';
import type { Beings } from './beings.ts';

/** Глава, где мост — это виадук над пропастью: внизу пусто, под колёсами гудит. */
const HIGH = 4;

export function hearPlace(audio: Audio, world: World | null, beings: Beings, chapter: number): void {
  const b = world?.biome, over = b?.sound.bridge ?? 0;
  audio.scene('tunnel', b?.shelter ?? 0); audio.scene('bridge', over); audio.scene('viaduct', chapter === HIGH ? over : 0);
  if (!audio.chase) return; const l = beings.list;
  for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.name === 'deadtrain') { audio.chase(v, v.e.value); return; } }
  audio.chase(null);
}
