/** Сборщик геометрии растений: трубки, карточки и всё, что нужно вершинному шейдеру (material.ts). */
import { BufferAttribute, type BufferGeometry, InstancedBufferGeometry, Vector3 } from 'three';
import { clamp } from './rand.ts';

export interface V { ao?: number; flutter?: number; phase?: number; mark?: number; bend?: number; flag?: number; push?: number }
const T = new Vector3(), N = new Vector3(), B = new Vector3(), Q = new Vector3();

export class Mesh3 {
  p: number[] = []; n: number[] = []; uv: number[] = []; a: number[] = []; b: number[] = []; idx: number[] = [];
  get count() { return this.p.length / 3; }
  get tris() { return this.idx.length / 3; }
  /** a: затенение, дрожание листа, фаза, метка (обгар коры, мох); b: слой текстуры, изгиб, флаг (1 — ягода, 2 — срез), приминание */
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, layer: number, o: V): number {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w);
    this.a.push(o.ao ?? 1, o.flutter ?? 0, o.phase ?? 0, o.mark ?? 0); this.b.push(layer, clamp(o.bend ?? 0) * 255, o.flag ?? 0, clamp(o.push ?? 0) * 255);
    return this.count - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }
  /** Трубка по точкам; u один раз (или reps) вокруг, v в метрах / vLen. */
  tube(pts: Vector3[], rad: number[], sides: number, layer: number, o: { reps?: number; vLen?: number; v0?: number; at: (i: number, len: number) => V; bump?: (i: number, a: number) => number; cap?: boolean }): void {
    let len = 0, prev = -1; const ref = new Vector3(0, 0, 1), base = this.count, reps = o.reps ?? 1, vLen = o.vLen ?? 1;
    T.subVectors(pts[1]!, pts[0]!).normalize(); if (Math.abs(T.z) > 0.9) ref.set(1, 0, 0);
    N.crossVectors(ref, T).normalize();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[Math.min(pts.length - 1, i + 1)]!, w = pts[Math.max(0, i - 1)]!;
      if (i) len += p.distanceTo(w);
      T.subVectors(q, w).normalize(); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const at = o.at(i, len), slope = i < pts.length - 1 ? (rad[i]! - rad[i + 1]!) / Math.max(1e-4, q.distanceTo(p)) : 0;
      const ring = this.count;
      for (let s = 0; s <= sides; s++) {
        const an = (s / sides) * Math.PI * 2, c = Math.cos(an), si = Math.sin(an), r = rad[i]! * (o.bump ? o.bump(i, an) : 1);
        Q.set(N.x * c + B.x * si, N.y * c + B.y * si, N.z * c + B.z * si);
        const x = p.x + Q.x * r, y = p.y + Q.y * r, z = p.z + Q.z * r; Q.addScaledVector(T, clamp(slope, -0.8, 0.8)).normalize();
        this.v(x, y, z, Q.x, Q.y, Q.z, (s / sides) * reps, (o.v0 ?? 0) + len / vLen, layer, at);
      }
      if (prev >= 0) for (let s = 0; s < sides; s++) this.quad(prev + s, prev + s + 1, ring + s + 1, ring + s);
      prev = ring;
    }
    if (o.bump) this.smooth(base, sides, pts.length);
  }
  /** Нормали трубки с буграми — по настоящей форме. */
  private smooth(base: number, sides: number, rings: number) {
    const at = (i: number, s: number, o: Vector3) => o.fromArray(this.p, (base + clamp(i, 0, rings - 1) * (sides + 1) + ((s + sides) % sides)) * 3);
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
    for (let i = 0; i < rings; i++) for (let s = 0; s <= sides; s++) {
      at(i, s + 1, a).sub(at(i, s - 1, b)); at(i + 1, s, c).sub(at(i - 1, s, d)); a.cross(c).normalize();
      const k = (base + i * (sides + 1) + s) * 3; if (a.lengthSq() > 0.5) { this.n[k] = a.x; this.n[k + 1] = a.y; this.n[k + 2] = a.z; }
    }
  }
  /** Карточка из рядов сверху вниз: rows[i] — середина, side — половина ширины. nrm даёт пышную нормаль в точке. */
  strip(rows: Vector3[], side: Vector3, layer: number, r: [number, number, number, number], nrm: (p: Vector3, out: Vector3) => void, at: (i: number, p: Vector3) => V, taper = 1) {
    const n = rows.length; let prev = -1; const p = new Vector3(), o = new Vector3();
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), w = 1 + (taper - 1) * f, k = this.count;
      for (let s = -1; s <= 1; s += 2) {
        p.copy(rows[i]!).addScaledVector(side, s * w); nrm(p, o); const d = at(i, p);
        this.v(p.x, p.y, p.z, o.x, o.y, o.z, s < 0 ? r[0] : r[2], r[1] + (r[3] - r[1]) * f, layer, d);
      }
      if (prev >= 0) this.quad(prev, prev + 1, k + 1, k);
      prev = k;
    }
  }
  bounds() { let r = 0, y = 0, lo = 0; for (let i = 0; i < this.p.length; i += 3) { r = Math.max(r, Math.hypot(this.p[i]!, this.p[i + 2]!)); y = Math.max(y, this.p[i + 1]!); lo = Math.min(lo, this.p[i + 1]!); } return { r, y, lo }; }

  into<T extends BufferGeometry>(g: T): T {
    const n = this.count, nn = new Int8Array(n * 4), a = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) nn[i * 4 + c] = Math.round(clamp(this.n[i * 3 + c]!, -1, 1) * 127); for (let c = 0; c < 4; c++) a[i * 4 + c] = Math.round(clamp(this.a[i * 4 + c]!) * 255); }
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new BufferAttribute(nn, 4, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aA', new BufferAttribute(a, 4, true));
    g.setAttribute('aB', new BufferAttribute(new Uint8Array(this.b.map(Math.round)), 4, false));
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    return g;
  }
  geometry() { return this.into(new InstancedBufferGeometry()); }
}
/** Та же форма, другие буферы экземпляров. */
export function sharing(src: InstancedBufferGeometry): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'aA', 'aB']) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(src.getIndex()); return g;
}
