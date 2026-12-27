/** Взятая вещь: рука накрывает её и уносит под кадр целиком. Места ведёт рука, сервер только убирает вещь из мира. */
import { Box3, Vector3, type Camera, type PerspectiveCamera } from 'three';
import type { Beings, Seen } from './beings.ts';
import type { Hands } from './hands.ts';

/** Сколько кулак сходится с вещью, сколько она едет к глазам, сколько ждём ответа сервера. */
const MEET = 0.1, PULL = 0.3, WAIT = 0.8, NEAR = 0.55, soft = (k: number): number => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
export class Carry {
  private t = 0; private far = 1; private readonly box = new Box3(); private readonly mid = new Vector3(); private readonly home = new Vector3(); private readonly p = new Vector3(); private readonly q = new Vector3();
  constructor(private readonly beings: Beings, private readonly hands: Hands) {}
  /** Середина вещи в мире: туда и тянется рука. */
  static middle(v: Seen, to: Vector3): Vector3 { if (v.root?.children.length) { v.root.updateWorldMatrix(true, true); /* вагон уже уехал с прошлого кадра */ B.setFromObject(v.root); if (!B.isEmpty()) return B.getCenter(to); } return to.set(v.x, v.y + 0.1, v.z); }
  take(v: Seen): void {
    const r = v.root, p = r?.parent; this.drop(); if (!r || !p) return; r.updateWorldMatrix(true, true); this.box.setFromObject(r); if (this.box.isEmpty()) return;
    this.beings.carried = v; this.t = 0; this.home.copy(r.position); this.box.getCenter(this.mid); p.worldToLocal(this.mid); this.far = 0;
  }
  /** После рук: кулак уже на своём месте этого кадра. */
  update(dt: number, camera: Camera): void {
    const v = this.beings.carried, r = v?.root, p = r?.parent; if (!v) return; if (!r || !p) { this.beings.carried = null; return; }
    this.t += dt; camera.updateWorldMatrix(true, false); const gone = v.leaving > 0, c = camera as PerspectiveCamera, m = p.localToWorld(this.p.copy(this.mid)), q = this.q;
    if (!this.far) this.far = Math.max(NEAR, -m.clone().applyMatrix4(c.matrixWorldInverse).z);
    if (!gone && this.t > WAIT) { r.position.copy(this.home); this.beings.carried = null; return; } // сервер не отдал: лежит, где лежала
    if (!this.hands.fist(q)) return; const low = q.y < -1.25 || this.t > 0.55; if (low && gone) { v.leaving = 0; r.visible = false; this.beings.carried = null; return; }
    const z = this.far + (NEAR - this.far) * soft(this.t / PULL), h = Math.tan(c.fov * Math.PI / 360) * z; q.set(q.x * h * c.aspect, (this.t > 0.55 ? Math.min(q.y, -1.6) : q.y) * h, -z).applyMatrix4(c.matrixWorld);
    q.lerpVectors(m, q, soft(this.t / MEET)); p.worldToLocal(q); r.position.copy(this.home).add(q).sub(this.mid);
  }
  private drop(): void { const v = this.beings.carried; if (v?.root && v.leaving > 0) { v.leaving = 0; v.root.visible = false; } else if (v?.root) v.root.position.copy(this.home); this.beings.carried = null; }
}
const B = new Box3();
