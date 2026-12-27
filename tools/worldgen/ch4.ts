/** Глава 4, «Перевал»: из тоннеля к стрелке, будка, виадук с подъёмом, спуск к диспетчерской. s — метры пути, d — вбок (+ это +x, слева по ходу). */
import type { Builder, Design } from './build.ts';
import { ch5 } from './ch5.ts';
import { fbm, mix, noise, smooth } from './lib.ts';
import { through } from '../../client/src/world/track/siding.ts';

const band = (a: number, b: number, soft: number, s: number) => smooth(a - soft, a + soft, s) * (1 - smooth(b - soft, b + soft, s));
/** Стрелка, тупик за ней, будка, мост: те же метры стоят в data/chapters/ch4.json. */
const AT = 800, BOOTH = 1010, SPAN: [number, number] = [1150, 2350];
/** Диспетчерская та же, что в начале главы 5: там голова поезда стоит на 200, здесь на 3700. Конец пути прямой и ровный, как двор там. */
const YARD = 3700 - 200;
export const ch4: Design = {
  chapter: 4, seed: 404, length: 3760,
  // От 520 до моста прямо: красный фонарь у стрелки видно за 240 м и дальше.
  curves: [[230, 330, 1 / 260], [380, 500, -1 / 240], [1240, 1420, -1 / 420], [1560, 1760, 1 / 420], [1960, 2180, -1 / 460], [2420, 2580, 1 / 260], [2720, 2880, -1 / 250], [3040, 3200, 1 / 260], [3340, 3470, -1 / 280]],
  grade: [[0, 0], [250, 0], [520, 3], [1400, 3], [1520, 4.5], [2300, 25.5], [2400, 27], [2500, 26], [3420, 6], [3560, 5], [3760, 5]],
  ground(s, d0, x, z) {
    const d = Math.max(-84, Math.min(84, d0)), l = Math.abs(d);
    const hills = (fbm(x * 0.02, z * 0.02, 4, 5) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 3, 6) - 0.5) * 1.6 + (noise(x * 0.37, z * 0.37, 7) - 0.5) * 0.3;
    // Склон: слева гора, справа обрыв; у стрелки и будки площадка.
    const calm = Math.max(band(690, 1090, 30, s), smooth(YARD + 60, YARD + 120, s)), span = band(SPAN[0] + 14, SPAN[1] - 14, 14, s);
    let h = -0.7 + hills * smooth(4, 30, l) * mix(1, 0.3, calm) + d * mix(0.34, 0.04, calm) * (1 - span);
    h += Math.max(0, d - 40) * 0.6 * (1 - span) + Math.max(0, l - 60) * 0.4 * calm;
    h += (1 - smooth(118, 160, s)) * smooth(4, 15, l) * 24;                    // гора над тоннелем
    h -= span * (30 + 6 * noise(x * 0.02, z * 0.02, 9) - Math.max(0, l - 52) * 0.5); // долина под мостом
    const yard = band(YARD + 112, YARD + 224, 14, s) * (1 - smooth(30, 46, l));
    return mix(h, -0.95 + (noise(x * 0.2, z * 0.2, 28) - 0.5) * 0.08 * smooth(4, 8, l), yard);
  },
  bank: (s) => mix(0.9, 4, Math.max(1 - smooth(140, 170, s), band(SPAN[0], SPAN[1], 20, s))),
  creeks: [], ponds: [],
  // Тупик у стрелки: те же точки, что stub1, stub2 и buffer ниже; рельсы по ним кладёт client/src/world/track.
  sidings: [{ s: AT, side: 1, len: 46, way: through([[0, 0], [14, 1.2], [28, 4.6], [46, 10.5, 0.331]]) }],
  bridges: [], // виадук — spans в data/biomes/ch4.json
  paths: [
    [[756, -4.8], [775, -5.4], [792, -5], [804, -4.6]],                      // от поезда к рычагу
    [[804, -4.6], [840, -6.5], [880, -6], [930, -6], [975, -6.5], [996, -8]], // тропа к будке
    [[996, -8], [1003, -12], [1006, -14]], [[996, -8], [985, -13], [980, -16]],
    ...ch5.paths.slice(0, 2).map((q) => q.map(([s, d]) => [s + YARD, d] as [number, number])), // двор диспетчерской
  ],
  glades: [{ s: 804, d: -6, r: 8 }, { s: 826, d: 8, r: 12 }, { s: 850, d: 11, r: 9 }, { s: 1004, d: -14, r: 10 }, { s: 984, d: -14, r: 8 }, { s: 752, d: -11, r: 7 }, ...ch5.glades.map((g) => ({ ...g, s: g.s + YARD }))],
  forest(s, d) {
    const l = Math.abs(d), span = band(SPAN[0] - 10, SPAN[1] + 10, 14, s), high = band(1900, 2700, 160, s), open = band(1040, 1160, 20, s), yard = band(YARD + 126, YARD + 212, 6, s) * smooth(2, 5, d) * (1 - smooth(26, 34, d));
    return { dense: 0.8 * (1 - span * 0.75) * (1 - high * 0.5) * (1 - open * 0.7) * (1 - yard) * (s < 150 ? smooth(150, 100, s) : 1), dead: 0.12 + high * 0.5, young: 0.14 + 0.1 * smooth(12, 5, l) };
  },
  types: [['spruce', 0.27], ['deadwood', 0.16], ['stump', 0.3], ['logpile', 0.9], ['crate', 0.45], ['coalheap', 0.8], ['sapling', 0.12], ['fern', 0], ['rock', 0.72], ['log', 0.3], ['pole', 0.16], ['suitcase', 0]],
  points: {
    start: { s: 165.5, r: 2 }, tunnel: { s: 180, r: 4 }, signal: { s: 760, r: 4 }, booth: { s: BOOTH, r: 4 }, dispatch: { s: 3700, r: 4 },
    stop1: { s: 180, r: 4 }, stop2: { s: 760, r: 4 }, stop3: { s: BOOTH, r: 4 },
    points: { s: AT, r: 3, rail: true }, semaphore1: { s: BOOTH + 8, r: 2 },
    lever: { s: AT + 4, d: -4.4, r: 1, yaw: Math.PI / 2 }, switchman: { s: AT + 7, d: 2.9, r: 1, yaw: Math.PI }, switchman_off: { s: AT + 14, d: 14, r: 1 },
    // Тупик: ветвь уходит влево от стрелки и кончается упором через 46 м.
    stub1: { s: AT + 14, d: 1.2, r: 1 }, stub2: { s: AT + 28, d: 4.6, r: 1 }, buffer: { s: AT + 46, d: 10.5, r: 2, yaw: 0.32 + Math.PI },
    column: { s: BOOTH - 5, d: -3.4, r: 1, yaw: Math.PI / 2 },
    coal: { s: 984, d: -14, r: 4 },
  },
  places: [{ id: 'hut', s: 1006, d: -15, yaw: Math.PI / 2 }, { id: 'office', s: YARD + 153, d: 0 }],
  things(b: Builder) {
    // У сигнала немного дров: застрять тут нельзя.
    b.add('logpile', 750, -11.5, 0.3); b.add('logpile', 744, -9.5, 1.1, 0.9, 1); b.add('coalheap', 735, 7, 0.4, 0.9);
    // У будки уголь: его хватает на подъём с запасом.
    for (const [s, d, k] of [[978, -13, 0], [983, -17.5, 1], [989, -12.5, 2], [975, -18.5, 3], [992, -18, 0]] as const) b.add('coalheap', s, d, s, 1 + k * 0.08, k);
    b.add('logpile', 998, -20, 0.2); b.add('logpile', 1013, -19, 1.4, 0.95, 2); b.add('crate', 999.5, -10.5, 0.4); b.add('crate', 1012, -12, 1.1, 0.9, 1);
    // Те, кто остался держать: по чемодану у рычага, ряд ровный.
    for (let i = 0; i < 7; i++) b.add('suitcase', AT + 9 + i * 1.1, -6.6 + b.rnd() * 0.2, Math.PI / 2 + (b.rnd() - 0.5) * 0.2, 0.9 + b.rnd() * 0.2, i & 3);
    for (let s = 176; s < 3740; s += 42) if (!b.onBridge(s, 6) && (s < 780 || s > 870) && (s < YARD + 136 || s > YARD + 176)) b.add('pole', s, 5.7 + (b.rnd() - 0.5) * 0.3, 0, 0.95 + b.rnd() * 0.12, b.rnd() * 4 | 0);
    // Стены дома и чемоданы у входа берём у главы 5: в её осях двор стоит прямо (d = x, s = z), здесь поворачиваем его по пути.
    const there = { rnd: () => 0.5, walls: [] as Builder['walls'], at: (s: number, d: number) => ({ x: d, z: s }), add: (t: string, s: number, d: number, ...more: number[]) => { if (t === 'suitcase') b.add(t, s + YARD, d, ...more); } };
    ch5.things(there as unknown as Builder);
    for (const w of there.walls) { const p = b.at(w.z + YARD, w.x); b.walls.push({ ...w, x: p.x, z: p.z, yaw: w.yaw + p.yaw, y0: w.y0 + p.y, y1: w.y1 + p.y }); }
  },
};
