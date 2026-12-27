// Ходовая паровоза: 16 узлов mv.* одним вызовом отрисовки, 0 новых объектов в кадре. Числа и смысл узлов — MOTION.md рядом.
import { BatchedMesh, Matrix4, type Material, type Mesh, type Object3D } from 'three';
const R = .35, C = .18, L = 1.4, Z = .5, E = .075, F = .46, LE = Math.hypot(.7, .11), TAU = Math.PI * 2;
export interface LocoMotion { mesh: BatchedMesh; set(path: number): void }
/** Забирает mv.* из паровоза в BatchedMesh; path — пройденный путь в метрах, назад — минус. */
export function locoMotion(root: Object3D, material?: Material): LocoMotion {
  const find = (n: string) => { const o = root.getObjectByName('mv.' + n) ?? root.getObjectByName('mv' + n); if (!o) throw new Error('паровоз: нет узла mv.' + n); let m = o as Mesh; o.traverse((q) => { if ((q as Mesh).isMesh) m = q as Mesh; }); return { o, m }; };
  const names = ['wheel1', 'wheel2', 'wheel3', 'wheel4', ...['l', 'r'].flatMap((s) => ['rod_', 'main_', 'piston_', 'ecc_', 'link_', 'valve_'].map((n) => n + s))], P = names.map(find);
  root.updateMatrixWorld(true); let v = 0, x = 0; for (const { m } of P) { v += m.geometry.attributes.position!.count; x += m.geometry.index!.count; }
  const mesh = new BatchedMesh(P.length, v, x, material ?? (P[0]!.m.material as Material)); mesh.name = 'mv'; mesh.frustumCulled = false; mesh.perObjectFrustumCulled = false; mesh.sortObjects = false;
  // у gltfpack узел-сетка может нести распаковку координат, поэтому матрица сетки внутри узла остаётся справа
  const inner = P.map(({ o, m }) => new Matrix4().copy(o.matrixWorld).invert().multiply(m.matrixWorld)), X = P.map(({ o }) => o.position.x), Y = P.map(({ o }) => o.position.y), ZZ = P.map(({ o }) => o.position.z), id = P.map(({ m }) => mesh.addInstance(mesh.addGeometry(m.geometry))), M = new Matrix4();
  for (const { o } of P) o.removeFromParent(); root.add(mesh);
  const put = (i: number, y: number, z: number, a: number) => { M.makeRotationX(a).setPosition(X[i]!, y, z).multiply(inner[i]!); mesh.setMatrixAt(id[i]!, M); };
  const set = (path: number) => {
    const t = (path / R) % TAU; for (let i = 0; i < 4; i++) put(i, Y[i]!, ZZ[i]!, t);
    for (let s = 0; s < 2; s++) {
      const p = t + s * Math.PI / 2, c = C * Math.cos(p), q = C * Math.sin(p), k = 4 + s * 6, ey = R + E * Math.sin(p), ez = Z - E * Math.cos(p), d = ez + Math.sqrt(LE * LE - (F - ey) ** 2) - 1.2;
      put(k, R + c, Z + q, 0); put(k + 1, R + c, Z + q, Math.asin(c / L)); put(k + 2, R, Z + q + Math.sqrt(L * L - c * c), 0); put(k + 3, ey, ez, Math.asin((ey - F) / LE)); put(k + 4, Y[k + 4]!, 1.2, -Math.asin(d / .3)); put(k + 5, Y[k + 5]!, 1.2 + d / 3, 0);
    }
  };
  set(0); return { mesh, set };
}
