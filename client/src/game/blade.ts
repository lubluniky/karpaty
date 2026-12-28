/** Полотно и напарник у ели. Руки и вещь в них рисуются поверх мира, поэтому полотно, которое на экране ложится на друга, а стоит не ближе его, видно сквозь тело. */
import type { Vector3 } from 'three';

/** Концы полотна от точки зубьев на стволе, метры: к моей руке и к дальней рукояти. */
export const NEAR = -0.8, TIP = 0.7;
/** Насколько полотно должно быть ближе друга, чтобы закрывать его по праву, и запас сбоку, доли расстояния. */
const CLEAR = 0.04, SIDE = 0.05, BITS = 14;
/** Тело друга в осях камеры: точка и радиус. */
export interface Part { at: Vector3; r: number }

/** Режет ли полотно друга: t — точка зубьев, u — куда смотрит дальний конец (оси камеры), k — во сколько раз угол камеры шире угла рук. */
export function cuts(t: Vector3, u: Vector3, body: readonly Part[], k: number, side = SIDE): boolean {
  for (let i = 0; i <= BITS; i++) {
    const s = NEAR + (TIP - NEAR) * i / BITS, z = -(t.z + u.z * s); if (z < 0.12) continue; const x = (t.x + u.x * s) / z;
    for (const p of body) { const far = -p.at.z; if (far < 0.15 || far - p.r > -t.z) continue; /* за спиной или по ту сторону ствола: там он на другом конце пилы, так и надо */ if (Math.abs(x - p.at.x / far * k) < p.r / far * k + side && far - p.r < z + CLEAR) return true; }
  }
  return false;
}
/** Сколько друг должен не мешать, чтобы полотно вернулось, с: дольше одного хода пилы, иначе он качается с ней вместе, и полотно мечется. */
const REST = 1.5;
/** Держать ли полотно мимо друга. Отворачиваем сразу, обратно вдоль пропила — с запасом и не раньше чем через REST. */
export class Aside {
  on = false; private free = 0;
  update(t: Vector3, along: Vector3, body: readonly Part[], k: number, dt: number): boolean {
    if (cuts(t, along, body, k, this.on ? SIDE * 3 : SIDE)) { this.on = true; this.free = 0; } else if (this.on && (this.free += dt) >= REST) this.on = false;
    return this.on;
  }
  reset(): void { this.on = false; this.free = 0; }
}
/** Полотно мимо друга: на сколько рукоять ниже дальнего конца, рад. ty — высота пропила в осях рук, м. Смотрят вниз — пропил выше на экране, и наклон круче: кисть остаётся внизу кадра, а не поднимается, закрывая его рукавом. */
export const droop = (ty: number): number => Math.max(0.1, Math.min(1.3, 0.3 + (ty + 0.17) * 1.25));
