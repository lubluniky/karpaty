/** Пятно фонаря рисуем сами: у CSS-градиента на почти чёрном видны кольца, а здесь переход гладкий и с зерном. */
const N = 384, gauss = (r: number, at: number, w: number) => Math.exp(-(((r - at) / w) ** 2));
const soft = (r: number, from: number) => { const k = Math.min(1, Math.max(0, (1 - r) / (1 - from))); return k * k * (3 - 2 * k); };
/** Прозрачность окна в освещённый кадр и сияния над ним, r — от середины к краю, 0…1. */
export const windowAt = (r: number): number => soft(r, 0.22);
export const glowAt = (r: number): number => (0.13 * gauss(r, 0, 0.36) + 0.05 + 0.014 * gauss(r, 0.7, 0.16)) * soft(r, 0.35);
/** Свет фонаря в воздухе: u — от фонаря к человеку 0…1, v — поперёк −1…1. Сам фонарь за краем кадра; там, где луч входит в кадр, около 13 %, у лица почти ничего. */
export const coneAt = (u: number, v: number): number => { const half = 0.05 + 0.95 * u, k = Math.abs(v) / half; return k >= 1 ? 0 : 0.17 * Math.max(0, 1 - u / 0.96) * soft(k, 0.45); };
/** Готовая картинка: цвет ровный, пятно в прозрачности. grain — разброс зерна в долях от 255. */
export const spot = (at: (r: number) => number, rgb: readonly [number, number, number], grain: number): Promise<string> => draw((x, y) => at(Math.hypot(x * 2 - 1, y * 2 - 1)), N, N, rgb, grain);
export const cone = (rgb: readonly [number, number, number], power = 1): Promise<string> => draw((x, y) => coneAt(x, y * 2 - 1) * power, 512, 256, rgb, 3);
function draw(at: (x: number, y: number) => number, W: number, H: number, [R, G, B]: readonly [number, number, number], grain: number): Promise<string> {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); if (!g) return Promise.resolve('');
  const im = g.createImageData(W, H), d = im.data;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const a = at((x + 0.5) / W, (y + 0.5) / H) * 255; d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = a <= 0 ? 0 : a + (Math.random() + Math.random() - 1) * Math.min(grain, a); }
  g.putImageData(im, 0, 0); return new Promise((ok) => c.toBlob((b) => ok(b ? URL.createObjectURL(b) : '')));
}
