/** Железнодорожники: клип и взгляд по битам State (data/STATE.md). Предупреждение Контролера — недоведённый щелчок и поворот к виноватому; удар ведёт anim: он начинается, пока рука ещё поднята. */
import type { Pose } from './actor.ts';

const DOOR: Pose = { clip: 'door', gaze: false }, STARE: Pose = { clip: 'half', gaze: true, sure: true }, STRIKE: Pose = { clip: null, gaze: true, sure: true }, LEAVE: Pose = { clip: 'leave', gaze: false }, PASS: Pose = { clip: 'pass', gaze: false }, PASS_R: Pose = { clip: 'pass_r', gaze: false }, FREE: Pose = { clip: null, gaze: false };
const BAR: Pose = { clip: 'bar', gaze: false }, CAP: Pose = { clip: 'cap', gaze: false, next: 'bare' }, ASIDE: Pose = { clip: 'aside', walk: 'aside_walk', gaze: false };
/** value при бите 32: 1 — двое сидят справа от него, иначе слева. На всех остальных он не смотрит: взгляд и есть предупреждение. */
export function controllerPose(state: number, value: number): Pose {
  if (state & 256) return ASIDE;
  if (state & 128) return CAP;
  if (state & 64) return BAR;
  if (state & 8) return STRIKE;
  if (state & 4) return STARE;
  if (state & 1) return DOOR;
  if (state & 16) return LEAVE;
  if (state & 32) return value === 1 ? PASS_R : PASS;
  return FREE;
}
const RAISED: Pose = { clip: 'beckon', gaze: false };
/** Стрілочник: State 1 — красный фонарь поднят, иначе опущен. Голову не поворачивает никогда. */
export const switchmanPose = (state: number): Pose => (state & 1 ? RAISED : FREE);
