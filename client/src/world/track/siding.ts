/**
 * Боковой путь у стрелки: насколько ось отходит от главного пути (o, м) на расстоянии u от стрелки. Без three: эту же кривую берёт
 * tools/worldgen, чтобы положить землю под ветвь.
 */
export type Knot = [u: number, o: number, slope?: number];
/** Гладкая кривая через узлы; у первого узла наклон 0, у последнего — свой или по последнему отрезку. */
export function through(k: readonly Knot[]): (u: number) => number {
  const n = k.length - 1, d = k.slice(1).map((b, i) => (b[1] - k[i]![1]) / (b[0] - k[i]![0]));
  const m = k.map((q, i) => { if (q[2] !== undefined) return q[2]; if (!i) return 0; if (i === n) return d[n - 1]!; const a = q[0] - k[i - 1]![0], b = k[i + 1]![0] - q[0]; return (d[i - 1]! * b + d[i]! * a) / (a + b); });
  return (u) => {
    if (u <= k[0]![0]) return 0; const e = k[n]!; if (u >= e[0]) return e[1] + (u - e[0]) * m[n]!;
    let i = 0; while (u > k[i + 1]![0]) i++; const a = k[i]!, b = k[i + 1]!, h = b[0] - a[0], t = (u - a[0]) / h, t2 = t * t, t3 = t2 * t;
    return a[1] * (2 * t3 - 3 * t2 + 1) + h * m[i]! * (t3 - 2 * t2 + t) + b[1] * (3 * t2 - 2 * t3) + h * m[i + 1]! * (t3 - t2);
  };
}
/** State вещи switch (data/STATE.md, глава 4) → положение остряков: 1 в тупик, 0 прямо. Рукоять, старший байт, ведёт их обратно на прямой. */
export const lever = (state: number): number => (state & 255) === 1 ? 1 - Math.min(100, state >> 8) / 100 : 0;
/** Обычный тупик рядом с главным путём: радиус 55 м, уклон ухода 0,17, дальше параллельно в 3,6 м. */
export const SIDING = 64, APART = 3.6;
const SLOPE = 0.17, CURVE = 55;
export function away(u: number): number {
  if (u <= 0) return 0; const a = CURVE * SLOPE, h = a * SLOPE / 2, m = (APART - h * 2) / SLOPE;
  return u < a ? u * u / (2 * CURVE) : u < a + m ? h + (u - a) * SLOPE : u < a * 2 + m ? APART - (a * 2 + m - u) ** 2 / (2 * CURVE) : APART;
}
