/**
 * Глава 2, «Лісова». Место по docs/story/ch2-design.md: s — метры пути, d — вбок, +d слева по ходу.
 * До s = 300 путь прямой и ровный, поэтому у двора d = x, s = z и стены стоят ровно по клеткам мира.
 * Стена — невидимые круги `wall` по полметра в серединах клеток: их одинаково понимают клиент и сервер.
 */
import type { Builder, Design } from './build.ts';
import { fbm, mix, noise, smooth } from './lib.ts';

const band = (a: number, b: number, soft: number, s: number) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
/** Прямоугольники в клетках: x0, z0, x1, z1, конец не входит. */
type Box = [number, number, number, number];
export const BOX: Record<string, Box> = {
  canteen: [10, 150, 18, 168], shed: [10, 182, 20, 190], booth: [9, 193, 14, 198],
  stack_a1: [26, 184, 31, 187], stack_a2: [34, 184, 39, 187], stack_b: [26, 192, 39, 195],
  house1: [-28, 92, -20, 98], house2: [-44, 112, -36, 118], house3: [-27, 134, -19, 140], house4: [-46, 150, -38, 156], house5: [-30, 172, -22, 178], house6: [26, 118, 34, 124],
};
/** Проёмы: клетки стены, где пусто. */
const DOORS = new Set(['13,150', '14,150', '13,167', '14,167', '10,185', '10,186', '19,185', '19,186', '9,195', '9,196']);

export const ch2: Design = {
  chapter: 2, seed: 334, length: 2600,
  curves: [[330, 470, 1 / 250], [560, 700, -1 / 230], [840, 960, -1 / 260], [1080, 1230, 1 / 240], [1400, 1520, -1 / 250], [1640, 1780, 1 / 230], [1930, 2060, 1 / 270], [2170, 2300, -1 / 260]],
  grade: [[0, 0], [300, 0], [620, 6], [900, 9], [1200, 4], [1500, 8], [1850, 14], [2200, 18], [2480, 20], [2600, 20]],
  ground(s, d0, x, z) {
    const d = Math.max(-84, Math.min(84, d0)), l = Math.abs(d), hills = (fbm(x * 0.022, z * 0.022, 4, 15) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 3, 16) - 0.5) * 2.2 + (noise(x * 0.37, z * 0.37, 17) - 0.5) * 0.5;
    const flat = band(80, 214, 12, s) * (1 - smooth(50, 60, l)), side = Math.sin(s * 0.0047 + 2.1) * 0.85;
    let h = -0.7 + hills * smooth(4, 30, l) + side * d * 0.22;
    h += Math.max(0, l - 46) * 0.42 + Math.max(0, l - 60) * 0.5;
    h += smooth(2380, 2560, s) * 16 * smooth(4, 16, l);                      // гора, в которую уходит путь
    h -= band(1010, 1130, 24, s) * 6 * (1 - smooth(34, 54, l));              // насыпь над низиной
    return mix(h, -0.95 + (noise(x * 0.2, z * 0.2, 18) - 0.5) * 0.12 * smooth(4, 8, l), flat);
  },
  bank: (s) => mix(0.75, 2.4, smooth(2400, 2500, s)),
  creeks: [{ pts: [[1060, 78], [1072, 44], [1066, 20], [1070, 0], [1080, -24], [1072, -50], [1084, -78]], width: 2.6, depth: 0.7, drop: 5.2, fall: 0.02 }],
  ponds: [], bridges: [{ s: 1070, r: 10 }],
  paths: [
    [[126, 4.6], [140, 6], [148, 14]],                                         // от вагонов к столовой
    [[148, 14], [158, 21], [170, 21], [176, 21], [184, 23]],                   // вокруг столовой
    [[168.5, 14], [176, 17], [186, 8], [197, 6]],                              // к сараю и воротам
    [[186, 22], [189.5, 26], [189.5, 46], [184, 46], [180, 34], [174, 22]],    // меж штабелей, в тупик и назад калиткой
    [[128, -5], [130, -16], [120, -30]], [[130, -16], [150, -33], [170, -26]], // улица посёлка
  ],
  glades: [{ s: 176, d: 28, r: 34 }, { s: 158, d: 16, r: 18 }, { s: 128, d: 14, r: 16 }, { s: 108, d: -28, r: 18 }, { s: 140, d: -30, r: 20 }, { s: 172, d: -26, r: 12 }],
  forest(s, d) {
    const l = Math.abs(d), yard = band(140, 206, 6, s) * smooth(2, 5, d) * (1 - smooth(52, 58, d)), street = band(84, 184, 8, s) * (1 - smooth(48, 56, l));
    return { dense: 1.1 * (1 - yard) * (1 - street * 0.93), dead: 0.07 + band(1300, 1500, 40, s) * 0.5, young: 0.14 + 0.2 * smooth(12, 5, l) };
  },
  types: [['spruce', 0.27], ['deadwood', 0.16], ['stump', 0.3], ['logpile', 0.9], ['crate', 0.45], ['suitcase', 0], ['coalheap', 0.8], ['sapling', 0.12], ['fern', 0], ['rock', 0.72], ['log', 0.3], ['pole', 0.16], ['wall', 0.5], ['fence', 0.5], ['table', 0.5], ['scrap', 0.45], ['locker', 0.4]],
  points: {
    start: { s: 135.5, r: 2 }, lisova: { s: 150, r: 4 }, tunnel: { s: 2540, r: 4 }, stop1: { s: 150, r: 4 }, stop2: { s: 2540, r: 4 },
    // Ворота и лебёдка. Рукоять-обломок лежит под лебёдкой.
    gate: { s: 200.5, d: 0, r: 3, rail: true }, winch: { s: 199, d: 4.5, r: 1, yaw: Math.PI }, stub: { s: 198, d: 5.6, r: 1 }, lift_scheme: { s: 169, d: 12.2, r: 1 },
    canteen_in: { s: 148.5, d: 14, r: 1 }, canteen_out: { s: 168.5, d: 14, r: 1 }, around: { s: 160, d: 21, r: 1 }, sink: { s: 165.5, d: 12, r: 1 }, plate1: { s: 153.9, d: 13.2, r: 1 }, plate2: { s: 157.9, d: 14.8, r: 1 }, place2: { s: 161.5, d: 13.2, r: 1 },
    shed_in: { s: 186, d: 8.5, r: 1 }, shed_out: { s: 186, d: 21.5, r: 1 }, iron: { s: 186, d: 15, r: 3 },
    // Мавка. glimpse: первый показ; lure: зовёт меж штабелей; niche: спиной к стене будки.
    glimpse1: { s: 173, d: 20.5, r: 1 }, glimpse2: { s: 179.83, d: 22, r: 1, yaw: Math.atan2(12, 17) }, glimpse3: { s: 182, d: 32.5, r: 1 }, glimpse4: { s: 188.5, d: 32.5, r: 1 },
    lure1: { s: 188, d: 23.5, r: 1 }, lure2: { s: 189.5, d: 29.5, r: 1, yaw: -Math.PI / 2 }, lure3: { s: 189.5, d: 38, r: 1 }, lure4: { s: 189.5, d: 46.5, r: 1, yaw: Math.PI / 2 },
    niche: { s: 195.3, d: 12.3, r: 1, yaw: -Math.PI / 2 },
    // Откуда видна спина и что видно сквозь неё.
    peek0: { s: 168.5, d: 14, r: 1 }, peek1: { s: 185.5, d: 33, r: 1 }, peek2: { s: 193.3, d: 16.3, r: 1 },
    number1: { s: 185.5, d: 26, r: 2 }, number2: { s: 192, d: 27.31, r: 2 }, number3: { s: 189.5, d: 50, r: 3 },
    side_gate: { s: 185, d: 46, r: 1 }, back_lane: { s: 178, d: 34, r: 2 }, train_view: { s: 172, d: 22, r: 2 },
    ...Object.fromEntries([[100, -40], [118, -48], [136, -42], [160, -34], [184, -40], [96, 30], [110, 44], [134, 42], [146, 34], [168, 44]].map(([s, d], i) => [`spawn_passenger_${i + 1}`, { s: s!, d: d!, r: 3 }])),
  },
  places: [],
  things(b: Builder) {
    const wall = (x: number, z: number, type = 'wall') => b.add(type, z + 0.5, x + 0.5);
    for (const [k, [x0, z0, x1, z1]] of Object.entries(BOX)) {
      for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) if ((x === x0 || z === z0 || x === x1 - 1 || z === z1 - 1 || k.startsWith('stack')) && !DOORS.has(`${x},${z}`)) wall(x, z);
      b.points[`box_${k}`] = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, yaw: 0, r: Math.max(x1 - x0, z1 - z0) / 2 };
    }
    // Забор: тупик меж штабелей с боковой калиткой, дальше вдоль двора и до ворот.
    for (let z = 186; z < 193; z++) wall(50, z, 'fence');
    for (let x = 39; x < 50; x++) { if (x !== 45 && x !== 46) wall(x, 186, 'fence'); wall(x, 192, 'fence'); }
    for (let x = 3; x < 40; x++) wall(x, 200, 'fence');
    for (let z = 195; z < 200; z++) wall(39, z, 'fence');
    for (let x = -14; x < -3; x++) wall(x, 200, 'fence');
    for (const [x, z] of [[12, 153], [15, 157], [12, 161]] as const) { wall(x, z, 'table'); }
    // Лом: у обеих дверей сарая.
    for (const [x, z] of [[12.5, 183.8], [12.4, 188.2], [15, 183.7], [17.6, 183.8], [17.5, 188.2]] as const) b.add('scrap', z, x, x + z, 1, Math.floor(x) & 3);
    b.add('locker', 188.3, 15, 0); b.add('locker', 161.5, 16.4, -Math.PI / 2, 1, 1);
    // Топливо: уголь у платформы, дрова во дворе.
    b.add('coalheap', 139, 7.5, 0.4); b.add('coalheap', 133, 8, 1.7, 0.9, 1); b.add('logpile', 146, 6.6, 0.1); b.add('logpile', 176, 8, 0.9, 1, 1); b.add('logpile', 142, -8, 0.3, 0.9, 2);
    for (const [s, d] of [[172, 29], [175.5, 40], [180, 24], [136, 20], [150, -12]] as const) b.add('log', s, d, s, 1, Math.round(d) & 3);
    b.add('crate', 128, 7, 0.3); b.add('crate', 171, 9.5, 1.1, 0.9, 1);
    for (let s = 14; s < 2600; s += 42) if (!b.onBridge(s, 3) && (s < 180 || s > 214)) b.add('pole', s, 5.7 + (b.rnd() - 0.5) * 0.3, 0, 0.95 + b.rnd() * 0.12, b.rnd() * 4 | 0);
  },
};
