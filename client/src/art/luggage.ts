/** Чемодан безбилетника: в руке, потом на земле. Сетка и материал те же, что в руке, поэтому на ходу видеокарта ничего не собирает. */
import { Bone, Group, Matrix4, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3, type Object3D } from 'three';

/** Полувысота и полутолщина чемодана, м (faceless/looks.py, case). */
const TALL = 0.15, THIN = 0.0675, G = 9.8, TIP = 0.3;
const m = new Matrix4(), q = new Quaternion(), Q = new Quaternion(), v = new Vector3(), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

export class Luggage {
  private readonly bone = new Bone(); private readonly mesh: SkinnedMesh; private readonly set = new Group();
  private readonly from = new Matrix4(); private readonly mid = new Vector3(); private readonly at = new Vector3(); private readonly turn = new Quaternion(); private t = -1; private drop = 0; private size = 1; private floor = 0; private tips = true; private twist = 0;
  /** hand — сетка в руке, вся на одной кости arm. У лежащего все кости заменяет одна, своя. */
  constructor(readonly hand: SkinnedMesh, private readonly arm: Object3D) {
    const k = hand.skeleton; this.mesh = new SkinnedMesh(hand.geometry, hand.material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.bone.matrixAutoUpdate = false; this.set.add(this.bone, this.mesh);
    this.mesh.bind(new Skeleton(k.bones.map(() => this.bone), k.boneInverses), new Matrix4()); this.mesh.boundingSphere = new Sphere(new Vector3(), 0.6);
  }
  /** Выпал: root — чьи подошвы, id решает, завалится он или устоит. Стоят трое из четырёх: люди сорвались, а очередь из чемоданов осталась. */
  fall(root: Object3D, id: number): void {
    const to = root.parent; if (!to || !this.hand.visible) return; root.updateWorldMatrix(true, true); to.add(this.set);
    this.from.copy(m.copy(to.matrixWorld).invert()).multiply(this.arm.matrixWorld); const k = this.hand.skeleton, i = k.bones.indexOf(this.arm as Bone), g = this.hand.geometry; if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox!.getCenter(this.mid).applyMatrix4(this.hand.bindMatrix).applyMatrix4(k.boneInverses[i]!).applyMatrix4(this.from);
    this.size = v.setFromMatrixScale(this.from).x; this.floor = root.position.y; this.turn.copy(root.quaternion); this.drop = Math.max(0, this.mid.y - this.floor - TALL * this.size); this.tips = id % 4 === 2; this.twist = ((id * 0.618) % 1 - 0.5) * 0.9; this.t = 0; this.pose();
  }
  update(dt: number): void { if (this.t < 0) return; this.t += dt; this.pose(); }
  clear(): void { this.t = -1; this.set.removeFromParent(); this.hand.visible = false; }
  private pose(): void {
    const down = Math.sqrt(2 * this.drop / G), u = Math.min(1, Math.max(0, this.t - down) / TIP), a = this.tips ? u * u * Math.PI / 2 : Math.sin(u * Math.PI * 2) * (1 - u) * 0.12, c = Math.cos(a), n = Math.sin(a), h = TALL * this.size, d = THIN * this.size * Math.sign(a || 1);
    // Падает стоймя, потом переваливается через нижнее ребро наружу, от ноги.
    v.set(d * (c - 1) - h * n, 0, 0).applyQuaternion(this.turn); this.at.set(this.mid.x + v.x, this.t < down ? this.mid.y - G * this.t * this.t / 2 : this.floor + d * n + h * c, this.mid.z + v.z);
    q.copy(this.turn).multiply(Q.setFromAxisAngle(Y, this.twist * Math.min(1, this.t / (down + TIP)))).multiply(Q.setFromAxisAngle(Z, a)).multiply(Q.copy(this.turn).invert());
    this.bone.matrix.makeTranslation(this.at).multiply(m.makeRotationFromQuaternion(q)).multiply(m.makeTranslation(-this.mid.x, -this.mid.y, -this.mid.z)).multiply(this.from); this.bone.matrixWorldNeedsUpdate = true; this.mesh.boundingSphere!.center.copy(this.at);
    if (this.t > down + TIP) this.t = -1;
  }
}
