/** Конец главы 4: поезд встал дальше дома, и окно осталось за спиной. Пару секунд смотрим из кабины, потом снаружи на дом и поезд, пока не откроется страница конца. */
import type { PerspectiveCamera } from 'three';
import type { ReplicatedState } from '../net/types.ts';
import { Phase } from '../net/proto.gen.ts';
import type { World } from '../world/types.ts';

/** Сколько ещё смотрим своими глазами после остановки, с. Страница приходит через 6 с. */
const OWN = 2.2;
/** В осях дома: где камера, куда смотрит, м; вторая точка камеры — куда она успевает подплыть за десять секунд. */
const FROM = [4.5, 25] as const, NEAR = [5.1, 22.6] as const, AT = [9, 5] as const, EYE = 1.65;
/** Место в осях постройки → мир; так же считает сервер (layAt). */
export const inPlace = (p: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); return [p.x + x * c + z * s, p.z + z * c - x * s]; };

export class Finale {
  private t = 0; private over = false;
  /** Идёт ли кадр: руки, метки и кнопки в это время не рисуем. busy — страница конца уже открыта. */
  update(dt: number, s: ReplicatedState, busy: boolean, w: World, cam: PerspectiveCamera): boolean {
    if (s.chapter !== 4 || s.world.phase !== Phase.arrive) { this.t = 0; this.over = false; return false; }
    this.t += dt; if (this.t < OWN || this.over) return false; if (busy) { this.over = true; return false; }
    const p = w.data.places.find((q) => q.id === 'office'); if (!p) return false;
    const k = Math.min(1, (this.t - OWN) / 10), [x, z] = inPlace(p, FROM[0] + (NEAR[0] - FROM[0]) * k, FROM[1] + (NEAR[1] - FROM[1]) * k), [ax, az] = inPlace(p, AT[0], AT[1]);
    const y = w.height(x, z) + EYE, dx = ax - x, dz = az - z; cam.position.set(x, y, z);
    cam.rotation.set(Math.atan2(p.y + 1.7 - y, Math.hypot(dx, dz)), Math.atan2(dx, dz) + Math.PI, 0, 'YXZ'); return true; // не lookAt: начало координат сдвинуто, и он смотрел бы мимо
  }
}
