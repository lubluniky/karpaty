/** Шестеро попутчиков: ключи строк по номеру who из протокола. 0 — ещё не выбран. */
export const HEROES = ['', 'stoker', 'ranger', 'medic', 'signal', 'attendant', 'traveller'] as const;
/** Номер пары 1–15 (1+2, 1+3 … 5+6), 0 — пары нет. */
export function pairOf(a: number, b: number): number {
  const x = Math.min(a, b), y = Math.max(a, b);
  return x < 1 || y > 6 || x === y ? 0 : (x - 1) * (12 - x) / 2 + y - x;
}
