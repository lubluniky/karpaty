/** Верстак: опилки и звук в такт пиле, потом две дошки на столе. Полено, пилу и руки рисует art/hands.ts (клип saw_build), здесь то, что лежит в вагоне. */
import { Vector3, type Object3D } from 'three';
import type { Art } from './art.ts';
import type { Seen } from './beings.ts';
import type { Rolling } from './trainview.ts';

/** Длина дела и секунда, когда полено распилено: столько идёт клип saw_build, в SAWN на сервер уходит просьба о досках. */
export const SAWING = 1.45, SAWN = 1.18;
const DUST = [0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1.02, 1.14], LIE = 1.6, TAKE = 0.3;
/** Верх стола над точкой верстака (train.json) и пропил полена на нём: свободное место между молотком и маслёнкой. */
const TOP = 0.44, LOG = [0.11, TOP + 0.08, -0.18] as const;
export class Bench {
  private t = -1; private next = 0; private left = 0; private seen: Seen | null = null; private readonly boards: Object3D[] = []; private readonly p = new Vector3(); private readonly d = new Vector3();
  private readonly art: Art; private readonly roll: Rolling; private readonly saw: (at: Vector3) => void;
  constructor(art: Art, roll: Rolling, saw: (at: Vector3) => void) { this.art = art; this.roll = roll; this.saw = saw; } // полями: файл читают и тесты в node
  /** Где пила касается полена, в мире. */
  point(v: Seen, to: Vector3, up = 0): Vector3 { to.set(v.e.x + Math.sign(v.e.x) * LOG[0], v.e.y + LOG[1] + up, v.e.z + LOG[2]); const g = this.roll.groups[v.e.frame]; return g ? g.localToWorld(to) : to; }
  start(v: Seen): void { this.t = this.next = 0; this.seen = v; this.clear(); if (!this.boards.length) for (let i = 0; i < 2; i++) this.boards.push(this.art.createProp('plank').root); }
  /** Бросили на полпути: досок не будет. */
  stop(): void { this.t = -1; }
  private clear(): void { this.left = 0; for (const b of this.boards) b.removeFromParent(); }
  update(dt: number, eye: Vector3): void {
    if (this.t >= 0 && this.seen) {
      this.t += dt; const v = this.seen;
      while (this.next < DUST.length && this.t >= DUST[this.next]!) { this.point(v, this.p); if (this.next++ % 3 === 0) this.saw(this.p); this.art.fx.burst('sawdust', this.p, this.d.set(0, 0.35, 0)); }
      if (this.t >= SAWN) { this.t = -1; this.lay(v); this.art.fx.burst('sawdust', this.point(v, this.p)); this.art.fx.burst('sawdust', this.p); }
    }
    if (this.left > 0 && (this.left -= dt) <= 0) this.clear();
    // Доски забирают так же, как всякую вещь: целиком, к себе и под кадр.
    else if (this.left > 0 && this.left < TAKE) for (const b of this.boards) { const g = b.parent; if (!g) continue; const k = 1 - this.left / TAKE; this.p.copy(eye); this.p.y -= 0.75; g.worldToLocal(this.p); b.position.lerp(this.p, Math.min(1, k * k * dt / Math.max(dt, this.left) * 1.6)); }
  }
  private lay(v: Seen): void {
    const g = this.roll.groups[v.e.frame]; if (!g) return; this.left = LIE;
    this.boards.forEach((b, i) => { b.position.set(v.e.x - Math.sign(v.e.x) * (0.02 + i * 0.05), v.e.y + TOP + 0.004, v.e.z + LOG[2] - 0.105 + i * 0.21); b.rotation.set(0, 0.03 - i * 0.07, 0); g.add(b); });
  }
  dispose(): void { this.clear(); this.boards.length = 0; }
}
