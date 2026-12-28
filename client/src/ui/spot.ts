/** Пятно фонаря рисуем сами: у CSS-градиента на почти чёрном видны кольца, а здесь переход гладкий и с зерном. */
const N = 384, gauss = (r: number, at: number, w: number) => Math.exp(-(((r - at) / w) ** 2));
const soft = (r: number, from: number) => { const k = Math.min(1, Math.max(0, (1 - r) / (1 - from))); return k * k * (3 - 2 * k); };
/** Прозрачность окна в освещённый кадр и сияния над ним, r — от середины к краю, 0…1. */
export const windowAt = (r: number): number => soft(r, 0.22);
export const glowAt = (r: number): number => (0.13 * gauss(r, 0, 0.36) + 0.05 + 0.014 * gauss(r, 0.7, 0.16)) * soft(r, 0.35);
/** Готовая картинка: цвет ровный, пятно в прозрачности. grain — разброс зерна в долях от 255. */
export function spot(at: (r: number) => number, [R, G, B]: readonly [number, number, number], grain: number): Promise<string> {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); if (!g) return Promise.resolve('');
  const im = g.createImageData(N, N), d = im.data;
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { const a = at(Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2)) * 255; d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = a <= 0 ? 0 : a + (Math.random() + Math.random() - 1) * Math.min(grain, a); }
  g.putImageData(im, 0, 0); return new Promise((ok) => c.toBlob((b) => ok(b ? URL.createObjectURL(b) : '')));
}
