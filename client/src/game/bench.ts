/** Верстак: опилки и звук в такт пиле, потом две дошки на столе. Полено, пилу и руки рисует art/hands.ts (клип saw_build), здесь то, что лежит в вагоне. */
import { ConeGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';
import type { Art } from './art.ts';
import type { Seen } from './beings.ts';
import type { Rolling } from './trainview.ts';

/** Длина дела и секунда, когда полено распилено: столько идёт клип saw_build, в SAWN на сервер уходит просьба о досках. */
export const SAWING = 1.45, SAWN = 1.18;
const DUST = [0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1.02, 1.14], LIE = 1.6, TAKE = 0.3;
/** Верх стола над точкой верстака (train.json) и пропил полена на нём: свободное место между молотком и маслёнкой. */
const TOP = 0.44, LOG = [0.11, TOP + 0.08, -0.18] as const;
export class Bench {
  private t = -1; private next = 0; private left = 0; private seen: Seen | null = null; private readonly boards: Object3D[] = []; /** Опилки на столе по обе стороны от полена: растут, пока пилят, и остаются до следующего полена. */ private heap: Group | null = null; private readonly p = new Vector3(); private readonly d = new Vector3();
  private readonly art: Art; private readonly roll: Rolling; private readonly saw: (at: Vector3) => void;
  constructor(art: Art, roll: Rolling, saw: (at: Vector3) => void) { this.art = art; this.roll = roll; this.saw = saw; } // полями: файл читают и тесты в node
  /** Где пила касается полена, в мире. */
  point(v: Seen, to: Vector3, up = 0): Vector3 { to.set(v.e.x + Math.sign(v.e.x) * LOG[0], v.e.y + LOG[1] + up, v.e.z + LOG[2]); const g = this.roll.groups[v.e.frame]; return g ? g.localToWorld(to) : to; }
  start(v: Seen): void { this.t = this.next = 0; this.seen = v; this.clear(); if (!this.boards.length) for (let i = 0; i < 2; i++) this.boards.push(this.art.createProp('plank').root); }
  /** Кучки опилок. Зовёт и прогрев, чтобы шейдер собрался до игры. */
  pile(): Group {
    if (this.heap) return this.heap; const g = this.heap = new Group(), m = new MeshStandardMaterial({ name: 'sawdust', color: 0x8a6a42, roughness: 1 }), c = new ConeGeometry(1, 1, 11, 2), a = c.attributes.position!;
    for (let i = 0; i < a.count; i++) { const r = 0.82 + 0.36 * Math.abs(Math.sin(i * 12.9)); a.setXYZ(i, a.getX(i) * r, a.getY(i), a.getZ(i) * r); } c.computeVertexNormals();
    for (const [x, z, s] of [[0, 0.12, 0.8], [0.03, -0.13, 0.7], [-0.07, 0.17, 0.4], [0.06, 0.16, 0.35], [-0.05, -0.17, 0.4], [0.1, -0.08, 0.3]] as const) { const o = new Mesh(c, m); o.position.set(x, 0, z); o.scale.set(0.075 * s, 0.018 * s, 0.1 * s); o.rotation.y = z * 9; o.castShadow = false; o.receiveShadow = true; g.add(o); }
    return g;
  }
  private strew(v: Seen, k: number): void {
    const g = this.roll.groups[v.e.frame]; if (!g) return; const h = this.pile();
    h.position.set(v.e.x + Math.sign(v.e.x) * LOG[0], v.e.y + TOP + 0.002, v.e.z + LOG[2]); const s = Math.sqrt(Math.min(1, k)); h.scale.set(s, s, s); if (h.parent !== g) g.add(h);
  }
  /** Бросили на полпути: досок не будет. */
  stop(): void { this.t = -1; }
  private clear(): void { this.left = 0; for (const b of this.boards) b.removeFromParent(); }
  update(dt: number, eye: Vector3): void {
    if (this.t >= 0 && this.seen) {
      this.t += dt; const v = this.seen; if (this.t > DUST[0]!) this.strew(v, (this.t - DUST[0]!) / (SAWN - DUST[0]!));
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
  dispose(): void { this.clear(); this.heap?.removeFromParent(); this.boards.length = 0; }
}
