/** Поза по битам State (data/STATE.md): 1 сидит, 2 с трубкой, 4 держит половину, 8 смотрит на чашку. Переходы — короткими клипами, чтобы вещи не вырастали в руке, а она не проваливалась сквозь стол. */
import type { Pose } from './actor.ts';

const STAND: Pose = { clip: null, gaze: true, fade: 0.35, calm: true, eyes: 0.4, via: { sit: 'getup', phone: 'getup' } };
const SIT: Pose = { clip: 'sit', gaze: true, fade: 0.35, calm: true, eyes: 0.45, via: { phone: 'hang' } };
const PHONE: Pose = { clip: 'phone', gaze: true, fade: 0.3, calm: true, eyes: 0.75, via: { sit: 'lift' } };
const HOLD: Pose = { clip: 'hold', gaze: false, fade: 0.35, calm: true, eyes: 0, via: { '': 'take' } };
const CUP: Pose = { clip: 'cup', gaze: false, fade: 0.9, calm: true, eyes: 0 };
/** Сидит — старше всего остального; чашка без половины в руке ничего не значит, трубка стоя тоже. */
export function viraPose(state: number): Pose {
  if (state & 1) return state & 2 ? PHONE : SIT;
  if (state & 4) return state & 8 ? CUP : HOLD;
  return STAND;
}
