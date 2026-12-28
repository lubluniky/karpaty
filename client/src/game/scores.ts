import { smooth } from './math.ts';
/** Партитуры пятнадцати связок по номеру пары: играет duets.ts, проверяет gleam.test.ts. */
/** Что делает миг: выдох, тепло у рук, искра о железо, дрожь окон, пар вдоль борта, все засовы разом, толчок вагона, капли с веток над местом свиста, уголёк по дороге туда, очередной чужой встал как вкопанный, весь ряд выдохнул. */
export type Cue = 'breath' | 'warm' | 'strike' | 'glass' | 'board' | 'ring' | 'bolts' | 'knock' | 'shed' | 'coal' | 'halt' | 'row';
/** когда, что, у кого: 0 — у младшего номера пары, 1 — у старшего, 2 — у обоих */
export type Beat = readonly [t: number, cue: Cue, side: 0 | 1 | 2];
/** every — та же партитура повторяется, пока держится Fx. */
export interface Score { beats: readonly Beat[]; every?: { from: number; step: number; cue: Cue; side: 0 | 1 | 2 } }
export const SCORES: readonly Score[] = [
  /* 1 */ { beats: [[0.05, 'warm', 0], [0.12, 'coal', 0], [0.22, 'coal', 0], [0.32, 'coal', 0], [0.42, 'coal', 0]], every: { from: 0.7, step: 0.25, cue: 'coal', side: 0 } },
  /* 2 */ { beats: [[0.15, 'warm', 2]], every: { from: 1.8, step: 1.8, cue: 'warm', side: 2 } },
  /* 3 */ { beats: [[0.1, 'warm', 0]] },
  /* 4 */ { beats: [[0.1, 'board', 2], [0.3, 'strike', 1], [0.6, 'board', 2], [1.1, 'board', 2]] },
  /* 5 */ { beats: [[0.15, 'breath', 0], [0.3, 'breath', 1], [1.25, 'breath', 2]] },
  /* 6 */ { beats: [[0.1, 'shed', 0], [0.3, 'breath', 0]] },
  /* 7 */ { beats: [[0.3, 'breath', 0]] },
  /* 8 */ { beats: [[0.1, 'ring', 1], [0.15, 'halt', 0], [0.35, 'breath', 0], [0.45, 'halt', 0], [0.75, 'halt', 0], [1.05, 'halt', 0]], every: { from: 2, step: 1.5, cue: 'row', side: 0 } },
  /* 9 */ { beats: [[0.1, 'breath', 0]] },
  /* 10 */ { beats: [[0.1, 'glass', 0]] },
  /* 11 */ { beats: [[0.15, 'bolts', 1], [0.15, 'strike', 1]] },
  /* 12 */ { beats: [[0.1, 'breath', 2]] },
  /* 13 */ { beats: [[0.1, 'ring', 1], [0.25, 'glass', 1]] },
  /* 14 */ { beats: [[0.2, 'breath', 1]] },
  /* 15 */ { beats: [[0.1, 'knock', 0], [0.55, 'knock', 0]] },
];

/** Знак связки: что меняется в мире и видно с трёх метров за полсекунды. У каждой пары свой, пар и искры — только добавка. */
export interface Sign {
  /** плафоны вагона, где стоят свои: ближний к паре и дальний, во сколько раз */ near: number; away: number;
  /** фонари обоих, во сколько раз ярче и насколько шире (0–1), доля меди в цвете */ beam: number; wide: number; copper: number;
  /** свет у рук 0–1: у младшего номера пары и у старшего */ low: number; high: number;
  /** окна белеют от пара, 0–1 */ fog: number;
  /** чужие: 1 — разом повернулись к месту свиста, −1 — опустили головы */ heads: number;
  /** напарник распрямился на вдохе, 0–1 */ chest: number;
  /** свет задержался там, куда светили, 0–1 */ trail: number;
}
export const calm = (): Sign => ({ near: 1, away: 1, beam: 1, wide: 0, copper: 0, low: 0, high: 0, fog: 0, heads: 0, chest: 0, trail: 0 });
const dip = (t: number, at: number, long: number): number => smooth(at, at + 0.05, t) * (1 - smooth(at + long, at + long + 0.1, t));
/** Искра: вспыхнула за кадр-другой и погасла за четверть секунды. */
const snap = (t: number): number => (t < 0 ? 0 : smooth(0, 0.03, t) * (1 - smooth(0.08, 0.28, t)));
/** Второй пульс спас того, кто должен был упасть: один двойной удар сердца светом, меньше секунды. */
export const revive = (t: number): number => { const hit = (x: number): number => (x < 0 ? 0 : smooth(0, 0.05, x) * (1 - smooth(0.14, 0.38, x))); return Math.max(hit(t - 0.03), 0.8 * hit(t - 0.4)); };
/** Знак сыграл, а связка ещё действует: тихий остаток до самого конца, чтобы оба видели, что она не кончилась. */ const REST = 0.35;
/** t — секунды от ответа, left — сколько связке ещё действовать. Вошёл посреди (обрыв) — t большое: начало не повторяем, долгое видно сразу. */
export function sign(n: number, t: number, left: number, o: Sign): Sign {
  o.near = o.away = o.beam = 1; o.wide = o.copper = o.low = o.high = o.fog = o.heads = o.chest = o.trail = 0; if (t < 0 || left <= 0) return o;
  const on = smooth(0, 0.18, t) * smooth(0, 0.4, left), lamps = (k: number): void => { o.near = o.away = o.beam = k; };
  if (n === 1) o.low = t < 2 ? 0.75 * on : Math.max(REST * on, 1.6 * (1 - smooth(2.1, 3.4, t)));
  else if (n === 2) { o.low = o.high = on * (0.8 + 0.2 * Math.sin(t * 3.5)); }
  else if (n === 3) { const k = on * (1 - 0.35 * smooth(0.6, 2.2, t)); o.near = o.away = 1 - 0.8 * k; o.copper = k; o.beam = 1 + 0.5 * k; o.low = o.high = 1.3 * k; }
  // Пар из топки: окна белеют, а на земле он стелется у ног, и жар из руки его подсвечивает.
  else if (n === 4) { o.fog = smooth(0.05, 0.4, t) * smooth(0, 1, left); o.low = 1.2 * on * (1 - smooth(1.6, 3, t)); }
  else if (n === 5) { const k = (t < 2.4 ? 1 : REST * on) * Math.sin(((t % 1.2) / 1.2) * Math.PI) ** 2; o.chest = k; lamps(1 - 0.8 * k); /* уголь разгорается на вдохе */ o.low = 1.5 * k; }
  // Эхо: свет в вагоне дважды моргает, как свист, и через четыре секунды отвечает тем же.
  else if (n === 6) { const k = Math.max(dip(t, 0.05, 0.22), dip(t, 0.5, 0.22), dip(t, 4, 0.22), dip(t, 4.45, 0.22)); lamps(1 - 0.9 * k); o.heads = on; o.low = o.high = 0.25 * on; }
  else if (n === 7) { o.near = o.away = 1 - 0.75 * on; o.wide = on; o.beam = 1 + 0.6 * on; }
  // Шаги обрываются по одному: свет садится тремя щелчками, а ключ в руке вспыхивает искрой на каждого, кто встал. Потом реже, пока очередь ждёт.
  else if (n === 8) { lamps(1 - 0.27 * (dip(t, 0.05, 99) + dip(t, 0.35, 99) + dip(t, 0.65, 99)) * smooth(0, 0.4, left)); o.heads = -on; o.high = on * Math.max(snap(t - 0.15), snap(t - 0.45), snap(t - 0.75), snap(t - 1.05), t < 2 ? 0 : 0.6 * snap((t - 2) % 1.5)); }
  else if (n === 9) { const b = (t % 1.2) / 1.2, k = (b < 0.5 ? 1 - smooth(0.02, 0.4, b) : 0.45 * (1 - smooth(0.52, 0.8, b))) * on; lamps(1 - 0.75 * on + 0.9 * k); o.low = o.high = 0.5 * k; }
  else if (n === 10) { o.near = o.away = 1 - 0.75 * on; o.low = 1.5 * on; }
  // Все засовы разом: свет моргнул от удара, у обоих белеет бинт.
  else if (n === 11) { lamps(1 - 0.85 * dip(t, 0.15, 0.16)); o.low = o.high = smooth(0.4, 0.6, t) * on * Math.max(REST, 0.9 * (1 - smooth(1.8, 2.8, t))); }
  // Два удара сердца у обоих, трижды, и темнее вокруг.
  else if (n === 12) { const b = t % 1.3, k = (t < 3.9 ? 1 : REST * on) * Math.max(1 - smooth(0.05, 0.28, b), b > 0.3 ? 1 - smooth(0.36, 0.7, b) : 0) * smooth(0, 0.05, t); lamps(1 - 0.75 * on * (1 - smooth(3.6, 4.2, t))); o.low = o.high = 1.3 * k; }
  else if (n === 13) { o.wide = on; o.beam = 1 + 0.4 * on; o.low = o.high = REST * on; }
  else if (n === 14) o.trail = on;
  // Последний звонок: первый удар — темно, второй — снова светло.
  else if (n === 15) { lamps(1 - 0.88 * dip(t, 0.08, 0.42)); /* на земле окон рядом нет: искра на каждый удар */ o.low = 1.4 * Math.max(snap(t - 0.08), snap(t - 0.53)); if (t > 1.5) { const b = (t - 1.5) % 1.25, k = 0.55 * on * smooth(0, 0.05, b) * (1 - smooth(0.1, 0.9, b)); /* звон не стих: тихие удары у обоих, пока действует */ o.low = o.high = k; } }
  return o;
}
