/**
 * Поза рук в осях камеры (x вправо, y вверх, −z вперёд), метры. Одни числа на песочницу, игру и модель montage-people.
 * Как рука держит: предмет лежит поперёк ладони, поэтому ось кисти всегда ⟂ рукояти, а предплечье отходит от неё не дальше BEND.
 * Левая: кулак на ручке сверху, локоть вбок и вниз, большой палец вдоль ручки К СЕБЕ. Большим пальцем вперёд левая рука снизу слева не возьмётся: ладонь окажется вверх.
 * Правая: топор взят под самым обухом, топорище свисает, лезвие от себя, топор завален вправо.
 */
import { Vector3 } from 'three';
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Дальше этого запястье не гнём: рука так не может. Градусы. */
export const BEND = 25;
export interface Grip { /** середина хвата */ at: Vector3; /** вдоль рукояти, куда лежит большой палец */ thumb: Vector3; /** от костяшек к запястью */ wrist: Vector3; /** от запястья к локтю */ elbow: Vector3; /** верх предмета */ up: Vector3; mirror: boolean }
const grip = (at: Vector3, thumb: Vector3, wrist: Vector3, elbow: Vector3, up: Vector3, mirror: boolean): Grip => { thumb.normalize(); return { at, thumb, wrist: wrist.addScaledVector(thumb, -wrist.dot(thumb)).normalize(), elbow: elbow.normalize(), up: up.addScaledVector(thumb, -up.dot(thumb)).normalize(), mirror }; };
export const POSE = {
  left: grip(v(-0.185, -0.14, -0.5), v(0.17, 0.07, 0.98), v(-0.95, -0.3, 0.15), v(-0.8, -0.52, 0.32), v(-0.16, 1, 0), true),
  right: grip(v(0.275, -0.205, -0.5), v(0.42, 0.9, -0.1), v(0.3, -0.3, 0.9), v(0.34, -0.4, 0.85), v(-0.3, 0.3, -0.9), false),
};
/** Сгиб запястья: угол между осью кисти и предплечьем, градусы. */
export const bend = (g: Pick<Grip, 'wrist' | 'elbow'>): number => Math.acos(Math.min(1, g.wrist.dot(g.elbow))) * 180 / Math.PI;
/** Угол между предплечьем и рукоятью: живой хват держит 65–115. */
export const across = (g: Pick<Grip, 'thumb' | 'elbow'>): number => Math.acos(g.thumb.dot(g.elbow)) * 180 / Math.PI;
export function sane(): void { for (const [k, g] of Object.entries(POSE)) if (bend(g) > BEND) throw new Error(`рука ${k}: запястье согнуто на ${bend(g).toFixed(0)}°, больше ${BEND}° живая рука не может`); }
/** Насколько развести руки на широком экране, м: iPad 1194×834 → 0, iPhone 912×420 → 0,096. Правая +, левая −. */
export const spread = (aspect: number): number => Math.min(0.12, Math.max(0, (aspect - 1.43) * 0.13));
