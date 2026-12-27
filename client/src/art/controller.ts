/** Контролер: клип и взгляд по битам State (data/STATE.md, глава 3). Удар ведёт anim: он начинается, пока рука ещё поднята. */
import type { Pose } from './actor.ts';

const DOOR: Pose = { clip: 'door', gaze: false }, STARE: Pose = { clip: 'stare', gaze: true }, STRIKE: Pose = { clip: null, gaze: true }, LEAVE: Pose = { clip: 'leave', gaze: false }, PASS: Pose = { clip: 'pass', gaze: false }, PASS_R: Pose = { clip: 'pass_r', gaze: false }, FREE: Pose = { clip: null, gaze: false };
/** value при бите 32: 1 — двое сидят справа от него, иначе слева. На всех остальных он не смотрит: взгляд и есть предупреждение. */
export function controllerPose(state: number, value: number): Pose {
  if (state & 8) return STRIKE;
  if (state & 4) return STARE;
  if (state & 1) return DOOR;
  if (state & 16) return LEAVE;
  if (state & 32) return value === 1 ? PASS_R : PASS;
  return FREE;
}
