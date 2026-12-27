/** Глава 3, «Тунель». Лес → гора со станцией и галереей → снег. Тоннель, зал, петля и караулка лежат в data/biomes/ch3.json: здесь гора над ними и точки. */
import type { Builder, Design } from './build.ts';
import { fbm, mix, noise, smooth } from './lib.ts';

const band = (a: number, b: number, soft: number, s: number) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
const IN = 240, OUT = 1760;
export const ch3: Design = {
  chapter: 3, seed: 303, length: 2000,
  // У станции прямо: из окна у стола видно зеркало и оба входа в галерею.
  curves: [[110, 200, -1 / 260], [330, 470, 1 / 240], [560, 700, -1 / 230], [760, 880, 1 / 260], [1130, 1270, -1 / 240], [1360, 1500, 1 / 230], [1580, 1690, -1 / 250], [1800, 1880, 1 / 280]],
  grade: [[0, 0], [200, 2], [600, 7], [930, 9], [1060, 9], [1500, 15], [1800, 20], [2000, 22]],
  ground(s, d0, x, z) {
    const d = Math.max(-70, Math.min(70, d0)), l = Math.abs(d), hills = (fbm(x * 0.022, z * 0.022, 4, 5) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 3, 6) - 0.5) * 2.4 + (noise(x * 0.37, z * 0.37, 7) - 0.5) * 0.5;
    const ridge = band(IN - 6, OUT + 6, 26, s), pass = smooth(OUT, OUT + 40, s);
    let h = -0.7 + hills * smooth(4, 30, l) + d * mix(0.16, 0.3, pass) * (1 - ridge);
    h += ridge * (26 + (fbm(x * 0.03, z * 0.03, 3, 15) - 0.5) * 14);
    return h + Math.max(0, l - 50) * 0.38;
  },
  bank: (s) => mix(0.9, 3.2, band(IN - 4, OUT + 4, 14, s)),
  creeks: [], bridges: [], paths: [],
  // Натекло со свода у дальнего конца платформы: здесь набирают воду.
  ponds: [{ s: 1028, d: -6.2, rs: 2.6, rd: 1.9, drop: 1, depth: 0.45 }],
  glades: [{ s: 60, d: 7, r: 5 }, { s: 1940, d: -8, r: 8 }],
  forest: (s, d) => ({ dense: mix(1.1, 0.5 * smooth(5, 16, Math.abs(d)), smooth(OUT, OUT + 40, s)), dead: 0.07, young: 0.2 }),
  types: [['spruce', 0.27], ['deadwood', 0.16], ['stump', 0.3], ['logpile', 0.9], ['crate', 0.45], ['suitcase', 0], ['coalheap', 0.8], ['sapling', 0.12], ['fern', 0], ['rock', 0.72], ['log', 0.3], ['pole', 0.16]],
  points: {
    start: { s: 60, r: 2 }, portal: { s: 60, r: 4 }, station: { s: 1000, r: 4 }, snow: { s: 1940, r: 4 },
    stop1: { s: 60, r: 4 }, stop2: { s: 1000, r: 4 }, stop3: { s: 1940, r: 4 },
    mirror: { s: 981, d: -8.75, yaw: Math.PI / 2, r: 0.5 },
    lamp: { s: 994.2, d: -32, r: 0.8 }, guard_log: { s: 995.5, d: -30, yaw: -Math.PI / 2, r: 0.8 }, guard_keys: { s: 992.9, d: -30, yaw: Math.PI / 2, r: 0.8 },
    place3: { s: 1005, d: -8.4, yaw: Math.PI / 2, r: 0.8 },
    // Они выходят с дальнего конца петли. Ближний свободен, вернуться можно любым.
    guest_1: { s: 1010, d: -24.4, r: 1 }, guest_2: { s: 1020.5, d: -17, r: 1 },
  },
  places: [],
  things(b: Builder) {
    for (let s = 14; s < 2000; s += 42) if (s < IN - 6 || s > OUT + 6) b.add('pole', s, 5.7, 0, 1, s & 3);
    b.add('crate', 992.8, -31.9, 0.3); b.add('crate', 1000, -8.2, 0.2, 1, 1); b.add('crate', 1001.3, -8.1, 0.5, 0.9, 2);
    b.add('logpile', 1010, -7.8, Math.PI / 2, 0.8); b.add('coalheap', 962, -7.6, 0.4, 0.8);
    for (const [i, s] of [1761, 1764, 1767].entries()) b.add('suitcase', s + 8, 4.8, Math.PI / 2, 1, i);
  },
};
