/**
 * Поверхности земли и пути из сканов CC0 → assets/world/ground-<имя>.webp, полоса 1024×4096: цвет, высота, наклон по x, наклон по z.
 *   node tools/worldgen/ground.ts [имя…]     нужны curl, magick, cwebp; сканы кэшируются в $TMPDIR
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** bright, sat, hue — проценты для -modulate; gamma сводит слои к одной ночной яркости. */
const SETS: Record<string, { from: 'polyhaven' | 'ambientcg'; id: string; tone: [number, number, number]; gamma: number; level?: string }> = {
  moss: { from: 'polyhaven', id: 'forrest_ground_01', tone: [84, 88, 103], gamma: 0.95 },
  needles: { from: 'polyhaven', id: 'forest_leaves_04', tone: [80, 62, 99], gamma: 0.86 },
  mud: { from: 'polyhaven', id: 'forrest_sand_01', tone: [58, 92, 98], gamma: 0.9 },
  gravel: { from: 'polyhaven', id: 'gray_rocks', tone: [66, 45, 100], gamma: 0.8 },
  wood: { from: 'polyhaven', id: 'rough_wood', tone: [66, 80, 98], gamma: 0.95 },
  rust: { from: 'polyhaven', id: 'rust_coarse_01', tone: [72, 70, 99], gamma: 0.8 },
  cliff: { from: 'polyhaven', id: 'cliff_side', tone: [70, 26, 100], gamma: 0.72 },
};
const S = 1024, root = new URL('../../', import.meta.url).pathname, cache = join(tmpdir(), 'karpaty-scans'); mkdirSync(cache, { recursive: true });
const run = (c: string, a: string[]) => execFileSync(c, a, { maxBuffer: 1 << 28 });
const load = (url: string, file: string) => { if (!existsSync(file)) run('curl', ['-sfL', '-A', 'asset-fetch/1.0', url, '-o', file]); return file; };

function scan(from: string, id: string): { color: string; normal: string; height: string; ao: string } {
  const at = (n: string) => join(cache, `${id}-${n}`);
  if (from === 'polyhaven') {
    type Map1 = Record<string, { jpg: { url: string } }>;
    const f = JSON.parse(run('curl', ['-sfL', '-A', 'asset-fetch/1.0', `https://api.polyhaven.com/files/${id}`]).toString()) as Record<string, Map1>;
    const get = (k: string, n: string) => load(f[k]!['1k']!.jpg.url, at(n));
    return { color: get('Diffuse', 'c.jpg'), normal: get('nor_gl', 'n.jpg'), height: get('Displacement', 'h.jpg'), ao: get('AO', 'a.jpg') };
  }
  const zip = load(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, at('.zip')), dir = at('dir'); mkdirSync(dir, { recursive: true });
  run('unzip', ['-qoj', zip, '*.jpg', '-d', dir]); const f = (n: string) => join(dir, `${id}_1K-JPG_${n}.jpg`);
  return { color: f('Color'), normal: f('NormalGL'), height: f('Displacement'), ao: existsSync(f('AmbientOcclusion')) ? f('AmbientOcclusion') : f('Displacement') };
}

for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SETS)) {
  const q = SETS[name]!, m = scan(q.from, q.id), at = (n: string) => join(cache, `${name}-${n}.png`), size = `${S}x${S}!`;
  // Затенение в щелях кладём прямо в цвет: своей карты под него нет.
  run('magick', [m.color, '-resize', size, '(', m.ao, '-resize', size, '-colorspace', 'gray', '-level', '10%,95%', '-colorspace', 'sRGB', ')', '-compose', 'multiply', '-composite', '-modulate', q.tone.join(','), '-gamma', String(q.gamma), at('c')]);
  run('magick', [m.height, '-resize', size, '-colorspace', 'gray', '-contrast-stretch', '1%x1%', at('h')]);
  // OpenGL: зелёный смотрит вверх по картинке, а v у нас растёт по +Z, поэтому z = −g.
  run('magick', [m.normal, '-resize', size, '-channel', 'R', '-separate', at('x')]);
  run('magick', [m.normal, '-resize', size, '-channel', 'G', '-separate', '-negate', at('z')]);
  run('magick', [at('c'), at('h'), at('x'), at('z'), '-append', at('all')]);
  run('cwebp', ['-quiet', '-q', '80', '-m', '6', '-sharp_yuv', at('all'), '-o', join(root, `assets/world/ground-${name}.webp`)]);
  console.log(name, 'готово');
}
