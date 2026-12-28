/** Рука поверх любого клипа: чужой щурится от света ладонью к глазам или прижимает её к стеклу. Две кости доводим сами, клипа на это нет и не нужно: он стоит, идёт или пятится как шёл. */
import { type Object3D, Quaternion, Vector3 } from 'three';

const S = new Vector3(), E = new Vector3(), H = new Vector3(), T = new Vector3(), a = new Vector3(), b = new Vector3(), n = new Vector3(), q = new Quaternion(), p = new Quaternion(), g = new Quaternion(), r = new Quaternion();
/** Где запястье, чтобы ладонь легла на глаза: в осях головы, метры. Левая рука — +x. */
const WRIST = [0.075, 0.075, 0.2] as const;
/** От запястья до середины ладони, м. */ const PALM = 0.085;
/** Угол в локте, при котором от плеча до кисти ровно far. */
export const elbow = (up: number, fore: number, far: number): number => { const d = Math.min(up + fore - 1e-4, Math.max(Math.abs(up - fore) + 1e-4, far)); return Math.acos(Math.min(1, Math.max(-1, (up * up + fore * fore - d * d) / (2 * up * fore)))); };
/** Повернуть кость на r в осях сцены, взяв долю w. */
function lay(o: Object3D, r: Quaternion, w: number): void { o.parent!.getWorldQuaternion(p); g.copy(p).invert().multiply(r).multiply(p).multiply(o.quaternion); o.quaternion.slerp(g, w); }

export class Shield {
  /** 0–1, куда идём: 1 — ладонь у глаз, меньше — только потянулся. */ goal = 0; private k = 0;
  /** Ладонь прижата к стеклу: где её середина, в осях сцены; null — рука идёт к глазам. */ to: Vector3 | null = null;
  private readonly arm: readonly [Object3D, Object3D, Object3D]; private readonly head: Object3D; private readonly root: Object3D;
  constructor(arm: readonly [Object3D, Object3D, Object3D], head: Object3D, root: Object3D) { this.arm = arm; this.head = head; this.root = root; }
  static of(bones: ReadonlyMap<string, Object3D>, root: Object3D): Shield | null { const u = bones.get('upperarm_l'), f = bones.get('forearm_l'), h = bones.get('hand_l'), t = bones.get('head'); return u && f && h && t ? new Shield([u, f, h], t, root) : null; }
  cut(): void { this.k = this.goal = 0; this.to = null; }
  /** После клипа и взгляда. */
  update(dt: number): void {
    this.k += (this.goal - this.k) * (1 - Math.exp(-dt * 9)); if (this.k < 0.01) { if (this.goal === 0) this.k = 0; return; } const w = this.k * this.k * (3 - 2 * this.k), [u, f, h] = this.arm;
    this.head.updateWorldMatrix(true, false); h.updateWorldMatrix(true, true); S.setFromMatrixPosition(u.matrixWorld); E.setFromMatrixPosition(f.matrixWorld); H.setFromMatrixPosition(h.matrixWorld);
    const size = this.head.getWorldScale(a).y; this.head.getWorldQuaternion(q); T.set(WRIST[0], WRIST[1], WRIST[2]).multiplyScalar(size).applyQuaternion(q).add(a.setFromMatrixPosition(this.head.matrixWorld)); if (this.to) T.copy(this.to).y -= PALM * size;
    a.copy(S).sub(E); b.copy(H).sub(E); const up = a.length(), fore = b.length(); if (up < 1e-4 || fore < 1e-4) return;
    // Рука почти прямая — плоскости у локтя нет, тогда он гнётся вперёд, как у живого.
    n.crossVectors(a, b); if (n.length() < 0.12 * up * fore) n.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(q)); n.normalize();
    q.setFromAxisAngle(n, elbow(up, fore, S.distanceTo(T)) - a.angleTo(b)); b.applyQuaternion(q); lay(f, q, w);
    a.copy(E).add(b).sub(S).normalize(); b.copy(T).sub(S).normalize(); q.setFromUnitVectors(a, b); lay(u, q, w); if (this.to) this.flat(h, w);
  }
  /** Пальцы вверх, большой к лицу: так ладонь ложится на стекло плашмя. */
  private flat(h: Object3D, w: number): void {
    const f = h.children.find((o) => o.name.startsWith('fingers')), t = h.children.find((o) => o.name.startsWith('thumb')); if (!f || !t) return;
    h.updateWorldMatrix(true, true); H.setFromMatrixPosition(h.matrixWorld); a.setFromMatrixPosition(f.matrixWorld).sub(H).normalize(); b.set(0, 1, 0); q.setFromUnitVectors(a, b);
    n.setFromMatrixPosition(t.matrixWorld).sub(H).applyQuaternion(q).setY(0); a.set(-1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(p)).setY(0); if (n.lengthSq() < 1e-8 || a.lengthSq() < 1e-8) return;
    r.setFromUnitVectors(n.normalize(), a.normalize()); lay(h, r.multiply(q), w);
  }
}
