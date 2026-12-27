/** Дым и пар паровоза в объёмном воздухе (world/air): столб из трубы и продувка цилиндров вперёд, в луч прожектора. Отдельные удары выхлопа, свисток и клапан — частицы art/fx/steam.ts.
 *  Места сняты с модели loco-ext (assets/models/src/locoext): срез трубы y 3,585, z 2,92; трубки продувки кончаются у z 3,02 и смотрят вперёд. */
import { Vector3, type Object3D } from 'three';
import type { Air, Plume } from '../world/air/index.ts';
import { clamp, ease } from './math.ts';

export class Breath {
  private readonly stack: Plume; private readonly cocks: Plume[]; private air: Air | null = null; private t = 0; private blow = 0; private burst = 0;
  constructor(loco: Object3D) {
    this.stack = { parent: loco, pos: new Vector3(0, 3.58, 2.92), up: new Vector3(0, 2.8, 0), power: 0, life: 6.5, radius: 0.24, grow: 0.5, white: 0.12 };
    this.cocks = [1, -1].map((s) => ({ parent: loco, pos: new Vector3(s * 0.7, 0.14, 3.0), up: new Vector3(s * 0.75, 0.5, 2.3), power: 0, life: 2.6, radius: 0.07, grow: 0.55, white: 1 }));
  }
  /** Воздух у каждой главы свой. */
  into(air: Air | null): void { const a = this.air; if (a) for (const p of [this.stack, ...this.cocks]) { const i = a.plumes.indexOf(p); if (i >= 0) a.plumes.splice(i, 1); } this.air = air; if (air) air.plumes.push(this.stack, ...this.cocks); }
  /** Выдох: тронулись — изо всех кранов разом, встали — слабее. */
  gasp(k: number): void { this.burst = Math.max(this.burst, k); }
  update(dt: number, q: { v: number; fire: number; throttle: number; pressure: number }): void {
    this.t += dt; const v = Math.abs(q.v), fire = clamp(q.fire / 100, 0, 1), gas = clamp(q.throttle / 100, 0, 1), p = clamp(q.pressure / 100, 0, 1);
    // Тяга раздувает огонь: под паром столб выше и гуще.
    this.stack.power = fire * (0.7 + 0.8 * gas) + 0.12 * p; this.stack.up.y = 2.2 + 1.8 * gas;
    // Стоит — цилиндры парят лениво, с передышками; трогается — бьёт вовсю; разогнался — краны закрыты.
    const want = p * (v > 5 ? 0 : (gas > 0.03 ? 1 : 0.32 + 0.22 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31 + 1)) * (1 - v / 5)); this.blow += (want - this.blow) * ease(2.5, dt);
    this.burst *= Math.exp(-dt / 0.9); this.stack.power += this.burst * p; for (const c of this.cocks) c.power = this.blow + this.burst * p * 1.3;
  }
}
