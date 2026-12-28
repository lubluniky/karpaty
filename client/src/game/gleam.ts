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
/** Как чужой терпит свет, 0–1: доля руки к глазам. 28 — закрылся ладонью, 107 — замер и щурится, 113 и 114 — щурится в общем свете и после луча. */
export const shy = (fx: number): number => (fx === 28 ? 1 : fx === 107 ? 0.72 : fx === 113 || fx === 114 ? 0.85 : 0);
/** Дребезг: сила за один удар. t — секунды от удара. */
export const drum = (t: number): number => Math.min(1, t / 0.02) * Math.exp(-t * 5.5);
/** 26: лампа еле тлеет и вспыхивает, раз в секунду. Плафон ярок и на трети силы, поэтому тлеет она у самого дна: на 0,36 её с другого конца вагона не отличить от целой. Полностью не гаснет: темнота — это уже неудача, snuff. */
export function sag(t: number, seed = 0): number { const low = 1 - 0.955 * smooth(0, 0.7, t), c = Math.sin(t * 9.1 + seed) + Math.sin(t * 23.7 + seed * 1.7) * 0.7; return Math.max(0.03, low + 0.5 * smooth(1, 1.4, c) * smooth(0.5, 1, t) + 0.01 * Math.sin(t * 3.1)); }
/** 26 не удержали: лампа гаснет, пять секунд темно, потом два раза берётся и горит. Дольше SNUFF — прежняя. */
export const SNUFF = 6.4;
export function snuff(t: number): number { return t >= SNUFF ? 1 : Math.max(0.25 * smooth(5, 5.08, t) * (1 - smooth(5.12, 5.3, t)), smooth(5.5, SNUFF, t)); }
/** 27: реле щёлкнуло, свет вернулся ровно: из темноты за треть секунды, дальше покой. */
export const steady = (t: number): number => 0.1 + 0.9 * smooth(0.03, 0.3, t);
/** 13: щелчок — в вагоне темно, и плафоны загораются один за другим, ярче обычного, до конца связки. i — который по порядку, left — сколько связке ещё действовать. */
export function relay(t: number, i: number, left: number): number { const lit = smooth(0, 0.07, t - 0.4 - i * 0.28), dark = 1 - 0.9 * smooth(0, 0.08, t); return dark + (1 + 0.7 * smooth(0, 0.5, left) - dark) * lit; }
/** 6: уход от удара, −1…1: рывок в сторону за 0,09 с, четверть секунды там и возврат с лёгким перехлёстом. */
export const sway = (t: number): number => (t >= 0.95 ? 0 : smooth(0, 0.09, t) * (1 - smooth(0.3, 0.65, t)) - 0.12 * smooth(0.5, 0.65, t) * (1 - smooth(0.65, 0.95, t)));
/** Где засов через t секунд, 0 — открыт, 1 — заперт: падает за 0,09 с и подскакивает на волос, назад поднимается полсекунды. */
export const slide = (t: number, from: number, shut: boolean): number => (shut ? from + (1 - from) * (smooth(0, 0.09, t) - 0.1 * smooth(0.09, 0.13, t) * (1 - smooth(0.13, 0.2, t))) : from * (1 - smooth(0.05, 0.6, t)));
/** Цвет между двумя, k 0–1. */
export function tint(a: number, b: number, k: number): number { let r = 0; for (const s of [16, 8, 0]) { const x = (a >> s) & 255, y = (b >> s) & 255; r |= Math.round(x + (y - x) * k) << s; } return r; }
