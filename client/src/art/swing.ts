/** Сколько идёт дверь, с, и сколько из этого ручка поворачивается до того, как полотно тронется. */
export const SWING = 0.58, GRIP = 0.12;
/** Дверь через t секунд после толчка: leaf — доля пути полотна, grip — поворот ручки. Открытие мягко гасится в конце, закрытие набирает ход до самой рамы. */
export function swing(t: number, shut: boolean): { leaf: number; grip: number } {
  const x = Math.min(1, Math.max(0, shut ? t / (SWING - GRIP) : (t - GRIP) / (SWING - GRIP))), y = shut ? x * x * (1.6 - 0.6 * x) : 1 - (1 - x) ** 2 * (1 + 2 * x);
  const up = (a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a))), grip = shut ? up(SWING - GRIP * 2, SWING - GRIP) - up(SWING - GRIP, SWING) : up(0, GRIP) - up(GRIP * 2, GRIP * 3.4);
  return { leaf: y, grip: Math.max(0, grip) };
}
