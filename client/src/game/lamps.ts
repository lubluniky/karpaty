/** Точечный свет игры: лампы вагона, топка, фонарь напарника. Плавно к цели, движку отдаём только горящие. */
import { Vector3 } from 'three';
import type { Engine, PointLight } from '../engine/types.ts';
import { ease } from './math.ts';

export class Lamp implements PointLight {
  readonly pos = new Vector3(0, -99, 0);
  color = 0xffb066; intensity = 0; range = 5; flicker = 0;
  goal = 0; on = false;
  constructor(private readonly e: Engine) {}
  update(dt: number, k = 10): void {
    this.intensity += (this.goal - this.intensity) * ease(k, dt); const lit = this.goal > 0 || this.intensity > 0.01;
    if (lit !== this.on) { this.on = lit; if (lit) this.e.light(this); else this.e.unlight(this); }
  }
  dispose(): void { if (this.on) this.e.unlight(this); this.on = false; }
}
