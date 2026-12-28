/** Ночные вещи (Ent.fx 20–28, 30–39, 40–47, 50–57, 60–62, 70–78): что вещь делает в миг t. Чистые функции, проверяет omen.test.ts; рисует night.ts. Числа — docs/night-events.md. */
import { drum, sag, steady } from './gleam.ts';
import { smooth } from './math.ts';

/** Сундук предлагает улучшение: 40–47, или его уже держат светом: 70–77. Возвращает 40–47 или 0. */
export const offered = (fx: number): number => (fx >= 40 && fx <= 47 ? fx : fx >= 70 && fx <= 77 ? fx - 30 : 0);
export const held = (fx: number): boolean => fx >= 70 && fx <= 77;
/** Обмен у схемы: 32 ждёт луча, 78 луч удержан и нажатие меняет уголь на бинты. */
export const TRADE = 78;
const barter = (fx: number): boolean => fx === 32 || fx === TRADE;
/** След улучшения, до конца поездки: молчит, пока его не выбрали при нас. */
export const trace = (fx: number): boolean => fx >= 50 && fx <= 57;
export const nightly = (fx: number): boolean => (fx >= 20 && fx <= 28) || (fx >= 30 && fx <= 57 && fx !== 48 && fx !== 49) || (fx >= 60 && fx <= 62) || held(fx) || fx === TRADE;
/** Звучат один раз: повторить их после обрыва связи значит соврать, что ударили сейчас. */
const ONCE = new Set([25, 27, 28]);

/** Fx сменился с was на now. late — это не случилось, а мы только вошли или вернулись. say — что сказать звуку: число, 0 — замолчать, null — ничего. fresh — признак начинается заново. */
export function shift(was: number, now: number, late: boolean): { say: number | null; fresh: boolean } {
  if (was === now) return { say: null, fresh: false };
  const loud = nightly(now) && !trace(now) && !(late && ONCE.has(now)), sang = nightly(was) && !trace(was);
  // Крышку или схему осветили, луч увели: предложение то же, вещь не начинает сначала.
  return { say: loud ? now : sang ? 0 : null, fresh: !(offered(was) && offered(was) === offered(now) || barter(was) && barter(now)) };
}

/** Во сколько раз плафон ярче своей обычной силы: движок режет её на единице, поэтому пульс идёт вниз. turn — чья очередь: у кабины 0, у остальных 1. */
export function lampOf(fx: number, t: number, seed: number, turn: 0 | 1): number {
  if (fx === 26) return sag(t, seed); if (fx === 27) return steady(t);
  if (fx === 30 || fx === 37) { const k = (t / CALL + turn * 0.5) % 1; return 1 + (0.12 + 0.3 * smooth(0, 0.08, k) * (1 - smooth(0.3, 0.55, k)) - 1) * smooth(0, 0.4, t); }
  // Кто-то ходит между лампой и вагоном: раз в 2,6 с тень наползает и отпускает, а накал мелко дрожит.
  if (fx === 60) { const k = (t / 2.6) % 1; return 1 - (0.3 + 0.55 * smooth(0.1, 0.4, k) * (1 - smooth(0.55, 0.85, k)) + 0.05 * Math.sin(t * 41)) * smooth(0, 0.6, t); }
  return 1;
}
/** Две лампы отвечают друг другу: период, с. */
export const CALL = 2.4;

/** Отсвет: цвет, сила, радиус в метрах, блеск 0–1, размах дрожи в метрах. */
export interface Omen { r: number; g: number; b: number; k: number; wide: number; shine: number; shake: number }
const WARM = [1, 0.72, 0.36], COOL = [0.55, 0.78, 1], PALE = [0.92, 0.95, 1], AMBER = [1, 0.62, 0.2];
/** shine меньше нуля: пятно лежит только на полу и к краю сходит. Так светится круг, в который надо встать. */
const EDGE = -1;
/** Как далеко за стеклом стоит тот, кого приманили светом, м: рука достаёт до стекла и издали. Он прижал левую ладонь, поэтому изнутри она всегда правее лица; у другого борта всё наоборот, вдоль вагона это знак x. */
export const outside = (near: number): number => 0.52 - 0.2 * near;
export const FACE = -0.1, PALM = 0.24;
const set = (o: Omen, c: readonly number[], k: number, wide: number, shine: number, shake: number): true => { o.r = c[0]!; o.g = c[1]!; o.b = c[2]!; o.k = k; o.wide = wide; o.shine = shine; o.shake = shake; return true; };
const beat = (t: number, every: number): number => drum(t % every);
/** Вид самой вещи; false — этот признак живёт в стекле или в лампе, отсвета у вещи нет. frame — вагон: в мастерской железо и холод, в салоне дерево и тепло. beams — сколько фонарей на ней, 0–2: так отвечает только 20. */
export function omen(fx: number, t: number, frame: number, out: Omen, beams = 0): boolean {
  const breath = 0.5 + 0.5 * Math.sin(t * 2.6 - 1.5), side = frame === 3 ? COOL : WARM;
  if (offered(fx)) return held(fx) ? set(out, side, 3, 1.7, 0.02, 0) : set(out, side, 1.1 + 0.9 * breath, 1.5, 0.02, 0);
  switch (fx) {
    // Сама мигает холодным. Первый луч её греет, под двумя она горит янтарём и дрожит: видно и спереди, и с пустой изнанки, что дело в свете и что нужен второй.
    case 20: { const w = Math.min(1, beams), b = beat(t, 2.6) * (1 - 0.5 * beams); set(out, PALE, 0.6 + 5 * b + 1.6 * w + 4.4 * Math.max(0, beams - 1), 1.5, 0.3 * (1 - w), 0.014 * b + 0.007 * Math.max(0, beams - 1)); out.r += (AMBER[0]! - out.r) * w; out.g += (AMBER[1]! - out.g) * w; out.b += (AMBER[2]! - out.b) * w; return true; }
    case 21: return set(out, WARM, 0.6 + 0.8 * beat(t, 3.4), 0.85, 0.12, 0.008 * beat(t, 3.4));
    case 22: return set(out, COOL, 0.6 + 0.8 * beat(t, 3.1), 0.85, 0.25, 0.008 * beat(t, 3.1));
    // Свет через запотевшее стекло ложится на раму и шторы: с другого конца вагона самого пятна не видно.
    case 23: case 35: return set(out, COOL, 3 + 3 * breath, 1.5, 0.02, 0);
    case 24: return set(out, PALE, 3, 1.4, 0.02, 0);
    case 31: return set(out, WARM, 1 + 2.5 * (0.5 + 0.5 * Math.sin(t * 2.1)), 1.1, 0.02, 0);
    case 61: return set(out, COOL, 1.8 + 3 * beat(t, 2.9), 1.1, 0.02, 0);
    // Круг ярче и слабее вместе с лампой: он её свет, а не пятно сам по себе.
    case 30: case 37: return set(out, WARM, 1 + 9 * Math.min(0.42, lampOf(fx, t, 0, frame === 1 ? 0 : 1)), 1, EDGE, 0);
    // Под этой лампой надо погасить фонарь: круг холодный и ходит вместе с тенью.
    case 60: return set(out, COOL, 0.6 + 3 * lampOf(fx, t, 0, 0), 1, EDGE, 0);
    case 32: return set(out, AMBER, 0.5 + 1.2 * beat(t, 2.4), 0.6, 0.2, 0.008 * beat(t, 2.4));
    // Луч удержали: схема больше не дёргается, тёплый свет почти ровный.
    case TRADE: return set(out, AMBER, 1 + 0.5 * beat(t, 4.8), 0.6, 0.2, 0);
    case 33: return set(out, PALE, 2.6, 0.45, 0.5, 0.004 + 0.004 * breath);
    case 34: return set(out, COOL, 1.6 + 1.4 * breath, 1, 0.1, 0.007 * (0.4 + 0.6 * breath));
    case 36: return set(out, PALE, 1.6 + 2 * beat(t, 0.9), 0.5, 0.6, 0.004 + 0.008 * beat(t, 0.9));
    case 38: return set(out, COOL, 2.2 + breath, 1, 0.05, 0.007 + 0.005 * breath);
    case 39: return set(out, PALE, 0.8 + 1.6 * smooth(0.75, 1, breath), 0.7, 0.2, 0);
    case 50: return set(out, WARM, 2.4 + 0.5 * breath, 0.8, 0.1, 0);
    case 51: return set(out, PALE, 0.55, 0.6, 0.3, 0);
    case 52: return set(out, AMBER, 5, 0.7, 0.05, 0);
    case 53: return set(out, WARM, 3, 1, 0.05, 0);
    case 54: return set(out, PALE, 3, 0.7, 0.4, 0.002);
    case 55: return set(out, PALE, 0.7, 0.35, 0.8, 0);
    case 56: return set(out, WARM, 0.8 + 0.1 * breath, 0.4, 0.2, 0);
    case 57: return set(out, PALE, 5, 0.7, 0.15, 0);
    case 62: return set(out, PALE, 5 + 9 * beat(t, 0.8), 1.2, 0.1, 0.013 * beat(t, 0.8));
    default: return false;
  }
}
/** Искра или пар раз в столько секунд; 0 — ничего не летит. */
export const SPARKS: Readonly<Record<number, readonly [every: number, kind: string]>> = { 20: [2.6, 'tick'], 21: [3.4, 'puff'], 22: [3.1, 'tick'], 26: [1.9, 'tick'], 32: [2.4, 'tick'], 57: [9, 'puff'], [TRADE]: [4.8, 'tick'] };
/** Подсказка сервера, которая значит «получилось»: у остальных ночных слов это начало или промах. */
export const WON = new Set(['hint.night_glass', 'hint.night_cache']);
/** «night.up43.name» приходит в тот миг, когда улучшение взяли; возвращает 40–47 или 0. */
export const taken = (key: string): number => { const m = /^night\.up(4[0-7])\.name$/.exec(key); return m ? +m[1]! : 0; };
/** 34: открытую дверь мотает сквозняком, 0–1; закрытая стоит и только дрожит. */
export const draught = (t: number, open: boolean): number => (open ? 1 - (0.24 + 0.16 * Math.sin(t * 1.9) + 0.06 * Math.sin(t * 5.3)) * smooth(0, 0.8, t) : 0);
/** Насколько близко лицо к стеклу, 0–1: свет зовёт его за две секунды, темнота отпускает за три. */
export const lure = (near: number, lit: boolean, dt: number): number => Math.min(1, Math.max(0, near + (lit ? dt / 2 : -dt / 3)));
/** Что написать на кнопке у сундука. mine — свечу я, other — светит второй. */
export function chestKey(fx: number, mine: boolean, other: boolean): 'act.open' | 'act.up.light' | 'act.up.take' | 'act.up.hold' { return !offered(fx) ? 'act.open' : !held(fx) ? 'act.up.light' : mine && !other ? 'act.up.hold' : 'act.up.take'; }
