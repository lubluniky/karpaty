/** Что делает кнопка у верстака и у лебёдки. Без three и без сети: проверяется отдельно. */
export type Bench = 'mend' | 'nailgun' | 'plank' | 'none';
interface Need { chapter?: number; needs: Record<string, number> }
export interface Bag { /** Сколько такого в сумке. */ count(item: string): number; chapter: number; /** Рукоять просит задание: железо для неё уже отложено. */ mend: boolean; nailgun: Need }

/** Верстак: сперва обломок рукояти, потом гвоздомёт, иначе доски, как всегда. */
export function bench(b: Bag): Bench {
  if (b.count('crank_broken') > 0 && (b.mend || b.count('wood') < 1)) return 'mend';
  if (b.chapter >= (b.nailgun.chapter ?? 1) && b.count('nailgun') < 1 && enough(b)) return 'nailgun';
  return b.count('wood') > 0 && b.count('plank') < 2 ? 'plank' : 'none'; // двух досок уже на щит
}
function enough(b: Bag): boolean { for (const k in b.nailgun.needs) if (b.count(k) < b.nailgun.needs[k]!) return false; return true; }

/** State лебёдки: бит 1 — рукоять стоит, старший байт — проценты. */
export const turned = (state: number): number => state >> 8;
/** Лебёдка: крутить (или сперва поставить рукоять), без рукояти — осмотреть, поднята — ничего. */
export function winch(state: number, cranks: number): 'crank' | 'use' | 'none' { return turned(state) >= 100 ? 'none' : (state & 1) !== 0 || cranks > 0 ? 'crank' : 'use'; }
