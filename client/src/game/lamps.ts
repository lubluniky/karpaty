/** Лампы, топка, фонари. Плавно к цели, движку отдаём только горящие. */
import { Vector3, type Object3D } from 'three';
import type { Engine, Glow, Light } from '../engine/types.ts';
import { ease } from './math.ts';

export class Lamp implements Light {
  readonly pos = new Vector3(); readonly dir = new Vector3(0, 0, 1);
  color = 0xffb066; intensity = 0; range = 5; flicker = 0; parent?: Object3D; glow?: Glow; baked?: boolean; hand?: boolean; angle = 0.4; soft = 0.5; key = 0; sun?: boolean;
  goal = 0; on = false;
  constructor(private readonly e: Engine, readonly kind: 'spot' | 'point' = 'point') {}
  update(dt: number, k = 10): void {
    this.intensity += (this.goal - this.intensity) * ease(k, dt); if (this.goal === 0 && this.intensity < 0.01) this.intensity = 0;
    const lit = this.goal > 0 || this.intensity > 0; if (lit !== this.on) { this.on = lit; if (lit) this.e.light(this); else this.e.unlight(this); }
  }
  dispose(): void { if (this.on) this.e.unlight(this); this.on = false; this.intensity = this.goal = 0; }
}
