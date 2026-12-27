/**
 * Глава 5, «Кінцева». Место по docs/story/ch5.md: s — метры пути, d — вбок, +d слева по ходу.
 * До s = 300 путь прямой и ровный: у двора d = x, s = z. Поезд стоит головой на 200, хвост на 170.
 * Те же числа, где кто стоит, лежат в data/chapters/ch5.json (cast): сервер ставит людей сам.
 */
import type { Builder, Design } from './build.ts';
import { fbm, mix, noise, smooth } from './lib.ts';

const band = (a: number, b: number, soft: number, s: number) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
/** Диспетчерская. Вход с торца s0, коридор со стеной билетов, комната; окно к поезду, дверь на перрон (d0). Проёмы по 2 м. */
export const HOUSE = { s0: 144.5, s1: 161.5, d0: 6.5, d1: 15.5, inner: { s: 152.5, d: 10.5 }, entry: [8, 10], exit: [157, 159], glass: [9.5, 14.5], sill: 0.9, lintel: 2.2, h: 3 } as const;
const FLOOR = -0.95, T = 0.12, r3 = (v: number) => Math.round(v * 1000) / 1000;

export const ch5: Design = {
  chapter: 5, seed: 337, length: 2600,
  curves: [[330, 470, -1 / 260], [560, 690, 1 / 240], [830, 980, 1 / 280], [1180, 1330, -1 / 300], [1560, 1720, 1 / 340], [1960, 2120, -1 / 340]],
  grade: [[0, 0], [300, 0], [600, 5], [900, 14], [1200, 22], [1500, 26], [2000, 27], [2400, 24], [2600, 24]],
  ground(s, d0, x, z) {
    const d = Math.max(-84, Math.min(84, d0)), l = Math.abs(d), hills = (fbm(x * 0.022, z * 0.022, 4, 25) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 3, 26) - 0.5) * 2 + (noise(x * 0.37, z * 0.37, 27) - 0.5) * 0.4;
    const yard = band(112, 224, 14, s) * (1 - smooth(30, 46, l)), open = smooth(900, 1250, s);
    let h = -0.7 + hills * smooth(4, 30, l) * mix(1, 0.35, open) + Math.sin(s * 0.0051 + 1.3) * d * 0.2 * (1 - open);
    h += (Math.max(0, l - 46) * 0.42 + Math.max(0, l - 60) * 0.5) * (1 - open);   // лес закрывает край, пока не вышли на хребет
    h -= open * smooth(8, 70, -d) * 24; h += open * smooth(10, 70, d) * 7;         // справа долина уходит вниз, слева пологий луг
    return mix(h, -0.95 + (noise(x * 0.2, z * 0.2, 28) - 0.5) * 0.08 * smooth(4, 8, l), yard);
  },
  bank: () => 0.75,
  creeks: [], ponds: [], bridges: [],
  paths: [
    [[172, 4.2], [160, 4.4], [146, 4.6], [142, 6], [143, 9]],   // вдоль очереди ко входу
    [[158, 5.4], [166, 5.4], [167, 14]], [[172, 6.6], [190, 9], [215, 14], [245, 19]], // кто стоит отдельно; куда уходят
  ],
  glades: [{ s: 153, d: 11, r: 15 }, { s: 168, d: 13, r: 7 }, { s: 185, d: 9, r: 8 }, { s: 134, d: 8, r: 9 }],
  forest(s, d) {
    const l = Math.abs(d), open = smooth(900, 1230, s), yard = band(126, 212, 6, s) * smooth(2, 5, d) * (1 - smooth(26, 34, d));
    return { dense: 1.15 * (1 - yard) * (1 - open * 0.93), dead: 0.12 * (1 - open), young: 0.15 + 0.2 * smooth(12, 5, l) };
  },
  types: [['spruce', 0.27], ['deadwood', 0.16], ['stump', 0.3], ['suitcase', 0], ['sapling', 0.12], ['fern', 0], ['rock', 0.72], ['log', 0.3], ['pole', 0.16]],
  points: {
    start: { s: 185.5, r: 2 }, terminal: { s: 200, r: 4 }, svitanok: { s: 2540, r: 4 }, stop1: { s: 200, r: 4 }, stop2: { s: 2540, r: 4 },
    entry5: { s: 143.5, d: 9, r: 1 }, exit5: { s: 158, d: 5, r: 1 }, room5: { s: 157, d: 10, r: 3 }, glass5: { s: 163, d: 12, r: 1 }, apart5: { s: 167, d: 14, r: 1 },
    wall5: { s: 148.5, d: 9.9, r: 1, yaw: -Math.PI / 2 }, empty5: { s: 151, d: 9.9, r: 1, yaw: -Math.PI / 2 },
    search5: { s: 152, d: 7.1, r: 1, yaw: Math.PI / 2 }, cup5: { s: 160.2, d: 9.5, r: 1 }, chair5: { s: 159.6, d: 13.4, r: 1 }, edges5: { s: 159.4, d: 10.6, r: 1 }, place5: { s: 154.5, d: 14.9, r: 1, yaw: -Math.PI / 2 }, handset5: { s: 160.24, d: 12.78, r: 1 },
  },
  places: [{ id: 'office', s: 153, d: 0 }],
  things(b: Builder) {
    // Точки в доме стоят на полу, а не на земле под ним: сервер ставит вещи от высоты точки.
    for (const [name, q] of Object.entries(ch5.points)) if (q.d !== undefined && q.s > HOUSE.s0 && q.s < HOUSE.s1 && q.d > HOUSE.d0 && q.d < HOUSE.d1) { const p = b.at(q.s, q.d); b.points[name] = { x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw + (q.yaw ?? 0)), r: q.r ?? 2, y: FLOOR }; }
    const H = HOUSE, wall = (d0: number, s0: number, d1: number, s1: number, y0: number, y1: number) => { if (d1 - d0 > 0.01 && s1 - s0 > 0.01) { const p = b.at((s0 + s1) / 2, (d0 + d1) / 2); b.walls.push({ x: p.x, z: p.z, hx: (d1 - d0) / 2, hz: (s1 - s0) / 2, yaw: 0, y0: FLOOR + y0, y1: FLOOR + y1 }); } };
    const along = (d0: number, d1: number, s: number, y0 = -0.3, y1: number = H.h) => wall(d0, s - T, d1, s + T, y0, y1), across = (s0: number, s1: number, d: number, y0 = -0.3, y1: number = H.h) => wall(d - T, s0, d + T, s1, y0, y1);
    along(H.d0, H.entry[0], H.s0); along(H.entry[1], H.d1, H.s0); along(H.entry[0], H.entry[1], H.s0, H.lintel);
    along(H.d0, H.glass[0], H.s1); along(H.glass[1], H.d1, H.s1); along(H.glass[0], H.glass[1], H.s1, -0.3, H.sill); along(H.glass[0], H.glass[1], H.s1, H.lintel);
    across(H.s0, H.exit[0], H.d0); across(H.exit[1], H.s1, H.d0); across(H.exit[0], H.exit[1], H.d0, H.lintel); across(H.s0, H.s1, H.d1);
    wall(H.inner.d, H.s0, H.d1, H.inner.s, -0.3, H.h);             // архив за стеной билетов: туда не войти
    wall(10, 159.95, 14, 160.75, -0.3, 0.78);                      // пульт под окном
    // Чемоданы: те, что оставили у входа.
    [[141, 3.2, 0.3], [139.8, 7.4, 1.2], [138.6, 9.6, 2.4], [163.2, 7.6, 0.8]].forEach(([s, d, y], i) => b.add('suitcase', s!, d!, y, 0.9 + (i % 3) * 0.12, i & 3));
    for (let s = 14; s < 2600; s += 42) if (s < 136 || s > 176) b.add('pole', s, 5.7 + (b.rnd() - 0.5) * 0.3, 0, 0.95 + b.rnd() * 0.12, b.rnd() * 4 | 0);
  },
};
