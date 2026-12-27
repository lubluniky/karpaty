/**
 * На чём стоят ноги на пути. Карта высот общая с сервером и знает только землю под щебнем, она на треть метра ниже видимого.
 * Поднимаем только картинку и камеру: сервер считает высоту от земли, у него по-прежнему ноль.
 */
import { nearestS, railAt, railLength, type RailPose } from '../data.ts';
import { bedY } from './shape.ts';

/** До этого места стоят на шпалах, дальше плавно сходят к земле; у края платформы (1,28 м) поправки уже нет: там высоту сверяют с сервером. */
const FLAT = 0.9, EDGE = 1.27;
/** Верх шпал −0,106, щебень между ними −0,17: ступня посередине. Выше LIFT над землёй — это мост, а не насыпь. */
const FOOT = -0.135, LIFT = 0.7;
const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };

/** Высота под ногами: земля land или щебень пути, если он выше. */
export function footing(rail: ArrayLike<number>, x: number, z: number, land: number): number {
  const s = nearestS(rail, x, z); if (s <= 0 || s >= railLength(rail)) return land; railAt(rail, s, p);
  const side = Math.hypot(x - p.x, z - p.z); if (side >= EDGE) return land;
  const up = p.y + Math.max(bedY(side), side < FLAT ? FOOT : -9) - land; if (up <= 0 || up > LIFT) return land;
  const k = Math.min(1, (EDGE - side) / (EDGE - FLAT)); return land + up * k * k * (3 - 2 * k);
}
