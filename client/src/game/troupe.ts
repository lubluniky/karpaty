/** Кто и что выходит на сцену в главе. В data у вещи и чудища записана первая глава, а некоторые возвращаются позже: они здесь.
 *  Забыли кого-то — игра не сломается, но первый его выход остановит кадр. За вещами следит troupe.test.ts. */
const AGAIN: Record<number, readonly string[]> = { 2: ['look'], 3: ['note', 'look'], 4: ['note', 'switch', 'watertower', 'speaker'], 5: ['note', 'look', 'controller'] };
/** Безбилетники бывают в каждой главе. */
const ALWAYS = 'passenger';

export const troupe = (d: Record<string, { chapter?: number }>, n: number): string[] => Object.keys(d).filter((k) => k === ALWAYS || (d[k]!.chapter ?? 1) === n || !!AGAIN[n]?.includes(k));
