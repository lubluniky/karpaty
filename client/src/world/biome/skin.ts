/** Сборка сеток камня: ряды точек, развёрнутые к свету, порезанные на куски по длине пути. */
import { BufferAttribute, BufferGeometry, Mesh, type Material, Vector3 } from 'three';

export type K = readonly [cut: number, flat: number, lime: number, dark: number];
export interface Dot { x: number; y: number; z: number; u: number; v: number; k: K }
const A = new Vector3(), B = new Vector3(), C = new Vector3(), N = new Vector3();

export class Skin {
  private pos: number[] = []; private nrm: number[] = []; private uv: number[] = []; private k: number[] = []; private idx: number[] = [];
  readonly at = new Vector3(); tris = 0;
  constructor(x: number, y: number, z: number) { this.at.set(x, y, z); }
  /** Полоса n×m точек. face — к какой точке обращена лицом; hole(i, j) — клетку пропустить. Соседние куски стыкуются без шва, если точки за краем есть в pad. */
  grid(n: number, m: number, f: (i: number, j: number) => Dot, face: { x: number; y: number; z: number }, hole?: (i: number, j: number) => boolean): void {
    const base = this.pos.length / 3, p: Dot[] = [], nn = new Float32Array(n * m * 3); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) p.push(f(i, j));
    const tri: number[] = []; let side = 0;
    const add = (a: number, b: number, c: number) => {
      const P = p[a]!, Q = p[b]!, R = p[c]!; A.set(P.x, P.y, P.z); B.set(Q.x, Q.y, Q.z).sub(A); C.set(R.x, R.y, R.z).sub(A); N.crossVectors(B, C); if (N.lengthSq() < 1e-12) return;
      for (const i of [a, b, c]) { nn[i * 3]! += N.x; nn[i * 3 + 1]! += N.y; nn[i * 3 + 2]! += N.z; } side += N.x * (face.x - P.x) + N.y * (face.y - P.y) + N.z * (face.z - P.z); tri.push(a, b, c);
    };
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { if (hole?.(i, j)) continue; const a = i * m + j, b = a + m; add(a, b, a + 1); add(a + 1, b, b + 1); }
    const s = side < 0 ? -1 : 1;
    for (let i = 0; i < p.length; i++) {
      const q = p[i]!, l = Math.hypot(nn[i * 3]!, nn[i * 3 + 1]!, nn[i * 3 + 2]!) || 1;
      this.pos.push(q.x - this.at.x, q.y - this.at.y, q.z - this.at.z); this.nrm.push(s * nn[i * 3]! / l, s * nn[i * 3 + 1]! / l, s * nn[i * 3 + 2]! / l); this.uv.push(q.u, q.v); this.k.push(...q.k);
    }
    for (let i = 0; i < tri.length; i += 3) this.idx.push(base + tri[i]!, base + tri[i + (s < 0 ? 2 : 1)]!, base + tri[i + (s < 0 ? 1 : 2)]!); this.tris += tri.length / 3;
  }
  mesh(m: Material, name: string): Mesh | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setAttribute('k', new BufferAttribute(new Float32Array(this.k), 4));
    g.setIndex(this.pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1)); g.computeBoundingSphere();
    const o = new Mesh(g, m); o.name = name; o.position.copy(this.at); o.receiveShadow = true; o.castShadow = false; o.updateMatrix(); o.matrixAutoUpdate = false; return o;
  }
}
