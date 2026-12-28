import type { ReplicatedState } from '../net/types.ts';
import { aloft } from '../game/aloft.ts';
import { DOWN } from './gate.ts';
import { BRAKED } from './goal.ts';

/** Что меняется внутри одного шага, пока сервер его не закрыл. up — наверху чужой, и подсказка про крышу нужна сейчас; idle — там никого, и звать туда незачем;
 *  held — рычаг тормоза уже повёрнут, осталось дождаться остановки; early — встали, не доехав до завала: ждать больше нечего, сервер в ту же секунду зовёт подъехать ближе. Входит в ключ задания, поэтому слова меняются в тот же кадр. */
export type Now = '' | 'up' | 'idle' | 'held' | 'early';
/** С этого места пути остановка у завала засчитана: rules/train.go, halt(). */ export const NEAR = 1475;
export function nowOf(step: string, s: ReplicatedState): Now {
  if (step === 'ch1.ride.1' || step === 'ch4.brake.0') return s.train.brake < BRAKED ? '' : step === 'ch1.ride.1' && s.train.v < 0.05 && s.train.s < NEAR ? 'early' : 'held';
  if (step !== 'ch1.ride.0') return '';
  for (const m of s.mates) if (m.id !== s.me && ((s.entities.get(m.id)?.state ?? 0) & DOWN) !== 0) return 'idle'; // сперва поднять: метки на крышу тоже нет
  return aloft(s.entities) ? 'up' : 'idle';
}
