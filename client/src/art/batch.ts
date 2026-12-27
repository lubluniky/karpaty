/** Все детали одной поверхности — одним вызовом: рычаги, стрелки, колёса остаются узлами дерева, а рисует их BatchedMesh. Сдвинул узел — позови sync. */
import { BatchedMesh, Matrix4, type Material, type Mesh, type Object3D } from 'three';

const M = new Matrix4(), HIDE = 0;
export class Batch {
  readonly mesh: BatchedMesh; private readonly ids = new Map<Object3D, number>();
  private constructor(private readonly root: Object3D, parts: Mesh[], surf: Material) {
    let v = 0, n = 0; for (const p of parts) { v += p.geometry.attributes.position!.count; n += p.geometry.index?.count ?? 0; }
    const b = this.mesh = new BatchedMesh(parts.length, v, n, surf); b.name = `${root.name || 'unit'}-surf`; b.perObjectFrustumCulled = false; b.sortObjects = false; b.castShadow = b.receiveShadow = true;
    for (const p of parts) { const i = b.addInstance(b.addGeometry(p.geometry)); this.ids.set(p, i); b.setMatrixAt(i, this.place(p)); p.layers.mask = HIDE; p.geometry.dispose(); }
    b.computeBoundingSphere(); b.computeBoundingBox(); root.add(b);
  }
  static of(root: Object3D, surf: Material): Batch | null {
    const parts: Mesh[] = []; root.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.material === surf && m.geometry.index) parts.push(m); });
    return parts.length > 1 ? new Batch(root, parts, surf) : null;
  }
  private place(o: Object3D): Matrix4 { o.updateMatrix(); M.copy(o.matrix); for (let p = o.parent; p && p !== this.root; p = p.parent) { p.updateMatrix(); M.premultiply(p.matrix); } return M; }
  /** Узел повернулся: перенести в отрисовку его и всё, что на нём висит. */
  sync(node: Object3D): void { const i = this.ids.get(node); if (i !== undefined) this.mesh.setMatrixAt(i, this.place(node)); for (const c of node.children) this.sync(c); }
}
