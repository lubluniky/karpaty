/** Как вещи попутчиков светят и держатся во времени: чистые функции, проверяет gleam.test.ts. */
import { smooth } from './math.ts';

/** Крышка грелки, с: когда откинулась и когда закрылась (clips.warmer_use в hands-gifts.json). Дальше светят прогретые дырочки. */
export const OPEN = 0.22, SHUT = 0.88, PUFFS = [0.24, 0.42, 0.66];
/** Отсвет грелки 0–1. t — секунды от жеста (Infinity: жеста не видели), live — вещь ещё действует. */
export function ember(t: number, live: boolean): number {
  const rest = live ? 0.3 : 0; if (!Number.isFinite(t)) return rest; 
  // Дырочки светятся, пока грелку достают: заодно лампа успевает занять место в кадре, оно освобождается треть секунды.
  const lid = smooth(OPEN, OPEN + 0.12, t) * (1 - smooth(SHUT - 0.1, SHUT + 0.25, t)); return Math.max(lid, rest * smooth(0, 0.1, t), 0.3 * (1 - smooth(SHUT, 2.5, t)) * smooth(0, 0.1, t));
}

/** Динамо 0–1: рычаг раскручивает луч за полсекунды толчками, в конце он так же мягко сужается. left — сколько ещё светит широко. */
export function dynamo(t: number, left: number): number {
  if (left <= 0) return 0; const up = Number.isFinite(t) ? smooth(0.1, 0.75, t) + 0.09 * Math.sin(t * 19) * smooth(0.1, 0.3, t) * (1 - smooth(0.5, 1.1, t)) : 1; return Math.max(0, Math.min(1, up)) * smooth(0, 0.45, left);
}
/** Бинт на запястье. Fx 3 — на том, на ком он держится, 111 — у обоих. Своя вещь или связка на время закрывают этот Fx, бинт под ними никуда не делся; ноль — сняли. */
export const bound = (was: boolean, fx: number): boolean => (fx === 3 || fx === 111 ? true : fx === 0 ? false : was);
