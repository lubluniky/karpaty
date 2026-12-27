import { execFileSync } from 'node:child_process';
// Наборы текстур. Слой: src — 'ph:имя' (Poly Haven), 'acg:имя' (ambientCG) или 'file:путь'; metres — сколько метров накрывает плитка.
//   ao: [от, до]  затенение щелей прямо в цвет;  mod: [яркость, насыщенность, тон] в процентах, как magick -modulate;  gamma — к общей ночной яркости.
//   files: { c, n }  готовые картинки соседа вместо скана;  rough / metal — число или 'map';  alpha: 'n.b' — альфу цвета взять из канала файла n;  leaf: true — в альфе вырез, доля закрашенного одна на всех мипах.
// Карта: ch — что в каналах r, g, b, a: r g b a | h высота | ao | rough | metal | nx ny nz | -ny | n.r n.g n.b n.a сырой канал файла n | число 0–1.
//   keep: [имена] у набора — в файл идут только эти слои, остальные никто не читает. Номера в вершинах моделей и порядок в scans.py прежние: json несёт slots, номер в вершине → место в файле. Понадобился ещё слой — допиши имя и собери набор заново.
//   kit: { tone, rough, metal, m }  правка как в assets/models/src/kit/scans.py: слои montage берутся прямо оттуда, второго списка нет.
//   code — чем жмём. Выбор и числа: docs/textures.md.
const code = (codec, o) => ({ codec, ...o });
/** Проверенные настройки по роду карты. */
export const CODE = {
  color: code('xuastc', { block: '6x6' }),
  leaf: code('xuastc', { block: '5x5' }),
  normal: code('xuastc', { block: '6x6' }),
  mask: code('xuastc', { block: '6x6' }),
  smooth: code('xuastc', { block: '8x8' }), // ровные поверхности: кожа, лак, крашеный металл. Для камней и хвои мыльно
};
export const SETS = {
  // Земля и путь. Тон слоёв подобрал forge-2-land. Нормаль в r и g: при 6×6 не хуже раскладки rgb + альфа, а файл легче.
  ground: {
    size: 1024, scene: 'старт', owner: 'земля',
    layers: [
      { name: 'moss', src: 'ph:forrest_ground_01', mod: [84, 88, 103], gamma: 0.95 }, { name: 'needles', src: 'ph:forest_leaves_04', mod: [80, 62, 99], gamma: 0.86 },
      { name: 'mud', src: 'ph:forrest_sand_01', mod: [58, 92, 98], gamma: 0.9 }, { name: 'gravel', src: 'ph:gray_rocks', mod: [66, 45, 100], gamma: 0.8 },
      { name: 'wood', src: 'ph:rough_wood', mod: [66, 80, 98], gamma: 0.95 }, { name: 'rust', src: 'ph:rust_coarse_01', mod: [72, 70, 99], gamma: 0.8 },
      { name: 'cliff', src: 'ph:cliff_side', mod: [70, 26, 100], gamma: 0.72 },
    ].map((l) => ({ ao: [0.1, 0.95], stretch: true, ...l })),
    maps: { color: { srgb: true, ch: ['r', 'g', 'b', 'h'], code: CODE.color }, normal: { ch: ['nx', '-ny', 0, 1], code: CODE.normal } },
  },
  // Лес. Картинки печёт tools/flora/atlas.py, здесь только сжатие и мипы. Слои по порядку LAYER из flora/textures.ts.
  flora: {
    size: 1024, scene: 'старт', owner: 'лес',
    layers: [['bark', 'pine_bark'], ['rock', 'mossy_rock'], ['moss', 'moss_01'], ['bough', 'fir_tree_01', true], ['under', 'fern_02', true]].map(([name, id, leaf]) => ({ name, files: { c: `assets/textures/flora/${name}_c.webp`, n: `assets/textures/flora/${name}_n.webp` }, alpha: 'n.b', leaf, url: `https://polyhaven.com/a/${id}`, author: 'Poly Haven' })),
    maps: { color: { srgb: true, ch: ['r', 'g', 'b', 'a'], code: CODE.leaf }, normal: { size: 512, ch: ['nx', 'ny', 0, 1], code: CODE.normal } },
  },
  // Поезд и постройки. Слои и их правка — в assets/models/src/kit/scans.py, хозяин montage. nx и ny, шероховатость и металл в одной карте, как ждёт client/src/art/surface.ts. nrm в 512²: montage-neon сверил на кабине, SSIM 0,998.
  'surf-train': kit('train', 'поезд'),
  'surf-world': kit('world', 'станции', ['gravel', 'brick', 'concrete', 'slate', 'moss', 'peeled']),
  // Главы 3–5. Воду и наледь дорисовывает scans.py (wet, ice), поэтому слои берём готовыми: сперва `scans.py ready deep out/surf-deep`, потом pack.mjs.
  'surf-deep': {
    size: 1024, scene: 'глава 3–5', owner: 'станция', flat: true, keep: ['tunnel', 'tile', 'stucco'],
    get layers() { const { L, SETS } = scans(); return SETS.deep.map((n) => { const [k, id] = L[n].src.split(':'), at = (f) => `out/surf-deep/${n}/${f}.jpg`; return { name: n, src: L[n].src, metres: L[n].m, author: DEEP[n], url: (k === 'ph' ? 'https://polyhaven.com/a/' : 'https://ambientcg.com/a/') + id + (L[n].ice ? `, лёд https://ambientcg.com/a/${L[n].ice[0].slice(4)}` : ''), files: { c: at('color'), n: at('normal'), rough: at('rough'), metal: at('metal') } }; }); },
    maps: { color: { srgb: true, ch: ['r', 'g', 'b', 1], code: CODE.color }, nrm: { size: 512, ch: ['nx', 'ny', 'rough', 'metal'], code: CODE.leaf } },
  },
};
function kit(name, owner, keep) {
  return { size: 1024, scene: 'старт', owner, flat: true, keep, get layers() { const { L, SETS } = scans(); return SETS[name].map((n) => ({ name: n, src: L[n].src, metres: L[n].m, kit: L[n] })); }, maps: { color: { srgb: true, ch: ['r', 'g', 'b', 1], code: CODE.smooth }, nrm: { size: 512, ch: ['nx', 'ny', 'rough', 'metal'], code: CODE.leaf } } };
}
const DEEP = { tunnel: 'Amal Kumar', soot: 'Rob Tuytel', rock: 'Dario Barresi, Rico Cilliers', ice: 'Dario Barresi, Rico Cilliers; ambientCG (Lennart Demes)', snow: 'ambientCG (Lennart Demes)', packed: 'Rob Tuytel', tile: 'Rob Tuytel', stucco: 'ambientCG (Lennart Demes)' };
let read;
/** Таблицы L и SETS из scans.py: питон разбирает файл, не исполняя его целиком. */
function scans() {
  return (read ??= JSON.parse(execFileSync('python3', ['-I', '-c', 'import ast,json,sys\nt=ast.parse(open(sys.argv[1]).read());o={}\nfor n in t.body:\n  if isinstance(n,ast.Assign) and getattr(n.targets[0],"id","") in ("L","SETS"): o[n.targets[0].id]=eval(compile(ast.Expression(n.value),"scans","eval"),{"__builtins__":{},"dict":dict})\nprint(json.dumps(o))', new URL('../../assets/models/src/kit/scans.py', import.meta.url).pathname], { encoding: 'utf8' })));
}
