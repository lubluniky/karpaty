/** Шестеро попутчиков: ключи строк по номеру who из протокола. 0 — ещё не выбран. */
export const HEROES = ['', 'stoker', 'ranger', 'medic', 'signal', 'attendant', 'traveller'] as const;
/** Номер пары 1–15 (1+2, 1+3 … 5+6), 0 — пары нет. */
export function pairOf(a: number, b: number): number {
  const x = Math.min(a, b), y = Math.max(a, b);
  return x < 1 || y > 6 || x === y ? 0 : (x - 1) * (12 - x) / 2 + y - x;
}

/** Кадр выбора: assets/ui/choose/choose.json, всё в долях кадра [x, y, ширина, высота]. */
export type Box = [number, number, number, number];
export interface Frame { size: [number, number]; people: Record<string, { rect: Box; face: Box; zone: Box; item?: [number, number] }> }
export type Shape = 'wide' | 'tall';
/** Между телефоном и айпадом лучше срезать низ и верх у высокого кадра, чем лица по краям у широкого. */
export const shapeOf = (w: number, h: number): Shape => (w / h >= 1.9 ? 'wide' : 'tall');
/** Кадр на весь экран, лишнее уходит поровну с двух сторон. */
export function cover(w: number, h: number, [fw, fh]: [number, number]): { x: number; y: number; w: number; h: number } {
  const k = Math.max(w / fw, h / fh); return { x: (w - fw * k) / 2, y: (h - fh * k) / 2, w: fw * k, h: fh * k };
}
/** Кого нашёл палец, 0 — никого. */
export function whoAt(f: Frame, x: number, y: number): number {
  for (const k in f.people) { const [a, b, w, h] = f.people[k]!.zone; if (x >= a && x < a + w && y >= b && y < b + h) return Number(k); }
  return 0;
}
/** Слева направо, как сидят: так ходят стрелки. */
export const seatedOrder = (f: Frame): number[] => Object.keys(f.people).map(Number).sort((a, b) => f.people[a]!.zone[0] - f.people[b]!.zone[0]);
/** Что сделает кнопка под тем, на кого светят. */
export const deed = (eye: number, mine: number, theirs: number): '' | 'take' | 'free' | 'busy' => (!eye ? '' : eye === mine ? 'free' : eye === theirs ? 'busy' : 'take');
/** Кого взять без вопросов: просили — его, иначе по месту (0 — Марта, 1 — Назар), иначе первый свободный. */
export function anyFree(want: number, hero: number, theirs: number, no: ReadonlySet<number>): number {
  for (const w of [want, hero ? 2 : 3, 1, 2, 3, 4, 5, 6]) if (w >= 1 && w <= 6 && w !== theirs && !no.has(w)) return w;
  return 0;
}
