/** Проба мест, не глава: лес → тоннель → снежный перевал с виадуком, 900 м. На ней проверяются data/biomes и client/src/world/biome. Сюжета здесь нет. */
import type { Design } from './build.ts';
import { fbm, mix, noise, smooth } from './lib.ts';

const band = (a: number, b: number, soft: number, s: number) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
const TUNNEL = [170, 410] as const, GORGE = [560, 686] as const;
export const probe: Design = {
  chapter: 90, seed: 90, length: 900,
  curves: [[80, 130, -1 / 260], [230, 350, 1 / 230], [470, 540, -1 / 240], [610, 720, -1 / 300], [760, 840, 1 / 260]],
  grade: [[0, 0], [150, 1], [420, 6], [560, 9], [700, 10], [900, 14]],
  ground(s, d0, x, z) {
    const d = Math.max(-62, Math.min(62, d0)), l = Math.abs(d), hills = (fbm(x * 0.022, z * 0.022, 4, 5) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 3, 6) - 0.5) * 2.4 + (noise(x * 0.37, z * 0.37, 7) - 0.5) * 0.5;
    const ridge = band(TUNNEL[0] - 6, TUNNEL[1] + 6, 26, s), pass = smooth(TUNNEL[1], TUNNEL[1] + 40, s);
    let h = -0.7 + hills * smooth(4, 30, l) + d * 0.18 * (1 - ridge);
    h += ridge * (24 + (fbm(x * 0.03, z * 0.03, 3, 15) - 0.5) * 16);                                   // гора над тоннелем
    h += pass * mix(d * 0.55, 0, band(GORGE[0], GORGE[1], 30, s)) * smooth(6, 26, l);                    // перевал: слева обрыв, справа стена
    const g = band(GORGE[0] + 8, GORGE[1] - 8, 16, s); h -= g * (34 + (noise(x * 0.03, z * 0.03, 19) - 0.5) * 10) ; // пропасть под виадуком
    return h + Math.max(0, l - 52) * 0.35 * (1 - g);
  },
  bank: (s) => mix(0.9, 3.2, Math.max(band(TUNNEL[0] - 4, TUNNEL[1] + 4, 14, s), band(GORGE[0], GORGE[1], 12, s))),
  creeks: [], ponds: [], bridges: [], paths: [], glades: [],
  forest: (s, d) => ({ dense: mix(1.1, 0.55 * smooth(5, 14, Math.abs(d)), smooth(TUNNEL[1], TUNNEL[1] + 30, s)) * (1 - band(GORGE[0], GORGE[1], 10, s) * 0.75), dead: 0.06, young: 0.2 }),
  types: [['spruce', 0.27], ['deadwood', 0.16], ['stump', 0.3], ['sapling', 0.12], ['fern', 0], ['rock', 0.72], ['log', 0.3], ['pole', 0.16]],
  points: { start: { s: 60, r: 2 }, stop1: { s: 60, r: 4 } },
  places: [],
  things(b) { for (let s = 14; s < 900; s += 42) if (s < TUNNEL[0] - 4 || s > TUNNEL[1] + 4 && (s < GORGE[0] - 4 || s > GORGE[1] + 4)) b.add('pole', s, 5.7, 0, 1, s & 3); },
};
