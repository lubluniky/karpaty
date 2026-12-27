// Наборы текстур. Слой: src — 'ph:имя' (Poly Haven), 'acg:имя' (ambientCG) или 'file:путь'; metres — сколько метров накрывает плитка.
//   ao: [от, до]  затенение щелей прямо в цвет;  mod: [яркость, насыщенность, тон] в процентах, как magick -modulate;  gamma — к общей ночной яркости.
//   files: { c, n }  готовые картинки соседа вместо скана;  rough / metal — число или 'map';  alpha: 'n.b' — альфу цвета взять из канала файла n;  leaf: true — в альфе вырез, доля закрашенного одна на всех мипах.
// Карта: ch — что в каналах r, g, b, a: r g b a | h высота | ao | rough | metal | nx ny nz | -ny | n.r n.g n.b n.a сырой канал файла n | число 0–1.
//   code — чем жмём. Выбор и числа: docs/textures.md.
const code = (codec, o) => ({ codec, ...o });
/** Проверенные настройки по роду карты. */
export const CODE = {
  color: code('xuastc', { block: '6x6', q: 80, effort: 5 }),
  leaf: code('xuastc', { block: '5x5', q: 85, effort: 5 }),
  normal: code('xuastc', { block: '6x6', q: 80, effort: 5 }),
  mask: code('xuastc', { block: '6x6', q: 75, effort: 5 }),
};
export const SETS = {
  // Земля и путь. Тон слоёв подобрал forge-2-land. Нормаль: x в rgb, y в альфе — у ASTC для них отдельные плоскости.
  ground: {
    size: 1024, scene: 'старт', owner: 'земля',
    layers: [
      { name: 'moss', src: 'ph:forrest_ground_01', mod: [84, 88, 103], gamma: 0.95 }, { name: 'needles', src: 'ph:forest_leaves_04', mod: [80, 62, 99], gamma: 0.86 },
      { name: 'mud', src: 'ph:brown_mud_03', mod: [96, 85, 98], gamma: 0.95 }, { name: 'gravel', src: 'ph:gray_rocks', mod: [66, 45, 100], gamma: 0.8 },
      { name: 'wood', src: 'ph:rough_wood', mod: [66, 80, 98], gamma: 0.95 }, { name: 'rust', src: 'ph:rust_coarse_01', mod: [72, 70, 99], gamma: 0.8 },
      { name: 'cliff', src: 'ph:cliff_side', mod: [70, 26, 100], gamma: 0.72 },
    ].map((l) => ({ ao: [0.1, 0.95], stretch: true, ...l })),
    maps: { color: { srgb: true, ch: ['r', 'g', 'b', 'h'], code: CODE.color }, normal: { ch: ['nx', 'nx', 'nx', '-ny'], code: CODE.normal } },
  },
  // Лес. Картинки печёт tools/flora/atlas.py, здесь только сжатие и мипы. Слои по порядку LAYER из flora/textures.ts.
  flora: {
    size: 1024, scene: 'старт', owner: 'лес',
    layers: [['bark', 'pine_bark'], ['rock', 'mossy_rock'], ['moss', 'moss_01'], ['bough', 'fir_tree_01', true], ['under', 'fern_02', true]].map(([name, id, leaf]) => ({ name, files: { c: `assets/textures/flora/${name}_c.webp`, n: `assets/textures/flora/${name}_n.webp` }, alpha: 'n.b', leaf, url: `https://polyhaven.com/a/${id}`, author: 'Poly Haven' })),
    maps: { color: { srgb: true, ch: ['r', 'g', 'b', 'a'], code: CODE.leaf }, normal: { size: 512, ch: ['nx', 'nx', 'nx', 'ny'], code: CODE.normal } },
  },
};
