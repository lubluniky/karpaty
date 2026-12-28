/** Партитуры пятнадцати связок по номеру пары: играет duets.ts, проверяет gleam.test.ts. */
/** Что делает миг: выдох, тепло у рук, искра о железо, дрожь окон, пар вдоль борта. */
export type Cue = 'breath' | 'warm' | 'strike' | 'glass' | 'board' | 'dust' | 'ring';
/** когда, что, у кого: 0 — у младшего номера пары, 1 — у старшего, 2 — у обоих */
export type Beat = readonly [t: number, cue: Cue, side: 0 | 1 | 2];
/** every — та же партитура повторяется, пока держится Fx. */
export interface Score { beats: readonly Beat[]; every?: { from: number; step: number; cue: Cue; side: 0 | 1 | 2 } }
export const SCORES: readonly Score[] = [
  { beats: [[0.2, 'warm', 0], [0.35, 'breath', 1]] },
  { beats: [[0.15, 'warm', 0], [0.35, 'breath', 2], [1.15, 'breath', 2]], every: { from: 1.8, step: 1.5, cue: 'warm', side: 1 } },
  { beats: [[0.2, 'warm', 0]] },
  { beats: [[0.1, 'warm', 0], [0.2, 'board', 2], [0.3, 'strike', 1]] },
  { beats: [[0.15, 'breath', 0], [0.3, 'breath', 1], [0.95, 'breath', 2]], every: { from: 2.2, step: 1.3, cue: 'breath', side: 2 } },
  { beats: [[0.3, 'breath', 0], [0.6, 'dust', 1]] },
  { beats: [[0.3, 'breath', 0]] },
  { beats: [[0.1, 'ring', 1], [0.35, 'breath', 0], [0.5, 'ring', 1]] },
  { beats: [[0.1, 'breath', 0], [0.7, 'breath', 0]], every: { from: 1.3, step: 1.2, cue: 'breath', side: 0 } },
  { beats: [[0.2, 'dust', 0]] },
  { beats: [[0.15, 'dust', 0], [0.4, 'ring', 1]] },
  { beats: [[0.1, 'breath', 2], [0.85, 'breath', 2]] },
  { beats: [[0.1, 'ring', 1], [0.25, 'glass', 1]] },
  { beats: [[0.2, 'breath', 1]] },
  { beats: [[0.1, 'strike', 0], [0.45, 'strike', 0], [0.5, 'glass', 0]] },
];
