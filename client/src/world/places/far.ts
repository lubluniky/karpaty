/**
 * Место издали и его простая тень. Вершины, карта света и таблички те же, меняется только список треугольников:
 * вершины слипаются в клетки, схлопнутые треугольники уходят. Поэтому видеопамяти это стоит десятки килобайт, а перепекать ничего не надо.
 */
import { Box3, BufferAttribute, BufferGeometry, Matrix4, Vector3, type InterleavedBufferAttribute, type Material, type Mesh, type TypedArray } from 'three';

export interface Box { x: number; z: number; hx: number; hz: number; yaw?: number; y0: number; y1: number }

/** Мельче этого сетку не упрощаем: выигрыша нет. */
export const SMALL = 500;

/** Числа атрибута прямо из памяти: getX на десятках тысяч вершин в разы медленнее. unit — во сколько раз сжато. */
function raw(a: BufferAttribute | InterleavedBufferAttribute): { v: TypedArray; step: number; from: number; unit: number } {
  const i = a as InterleavedBufferAttribute, v = a.array as TypedArray, s = v.BYTES_PER_ELEMENT, unit = a.normalized ? 1 / (s === 1 ? (v instanceof Int8Array ? 127 : 255) : v instanceof Int16Array ? 32767 : 65535) : 1;
  return i.isInterleavedBufferAttribute ? { v, step: i.data.stride, from: i.offset, unit } : { v, step: a.itemSize, from: 0, unit };
}

const within = (k: Float32Array, x: number, y: number, z: number): boolean => { for (let i = 0; i < k.length; i += 6) if (x >= k[i]! && x <= k[i + 3]! && y >= k[i + 1]! && y <= k[i + 4]! && z >= k[i + 2]! && z <= k[i + 5]!) return true; return false; };

/** Коробки вокруг стёкол и огней с запасом pad метров (у стекла и у лампы он разный). Светящееся окно видно издали лучше всего: слипнется переплёт с занавеской — и оно на глазах станет вдвое уже. */
export function panes(from: readonly Mesh[], m: Mesh, pad: (kind: string) => number): Float32Array {
  const back = m.matrixWorld.clone().invert(), t = new Matrix4(), size = m.getWorldScale(new Vector3()), out: number[] = [], v = new Vector3();
  for (const q of from) {
    const all: Box3[] = [], w = pad((q.material as Material).name); const P = q.geometry.attributes.position!, I = q.geometry.index, n = I ? I.count : P.count; t.multiplyMatrices(back, q.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      const b = new Box3(); for (let k = 0; k < 3; k++) b.expandByPoint(v.fromBufferAttribute(P as BufferAttribute, I ? I.getX(i + k) : i + k).applyMatrix4(t));
      const near = all.find((a) => a.intersectsBox(b)); if (near) near.union(b); else all.push(b);
    }
    for (const b of all) out.push(b.min.x - w / size.x, b.min.y - w / size.y, b.min.z - w / size.z, b.max.x + w / size.x, b.max.y + w / size.y, b.max.z + w / size.z);
  }
  return new Float32Array(out);
}

/** Список треугольников, где всё мельче cell метров слиплось. size — масштаб узла: у сжатых сеток координаты в своих единицах.
 * keep — коробки [min, max] в единицах сетки, внутри них всё остаётся как есть. */
export function coarse(g: BufferGeometry, cell: number, size: { x: number; y: number; z: number }, keep: Float32Array = new Float32Array()): Uint16Array | Uint32Array {
  const n = g.attributes.position!.count, I = g.index!.array, m = I.length, P = raw(g.attributes.position as BufferAttribute), N = g.attributes.normal ? raw(g.attributes.normal as BufferAttribute) : null, p = P.v, w = N?.v;
  let bits = 1; while (1 << bits < n * 2) bits++;
  const mask = (1 << bits) - 1, slot = new Int32Array(mask + 1).fill(-1), kx = new Int32Array(n), ky = new Int32Array(n), kz = new Int32Array(n), kn = new Int32Array(n), to = new Uint32Array(n);
  const sx = size.x / cell * P.unit, sy = size.y / cell * P.unit, sz = size.z / cell * P.unit, u = N?.unit ?? 1;
  for (let i = 0; i < n; i++) {
    const o = P.from + i * P.step; if (keep.length && within(keep, p[o]! * P.unit, p[o + 1]! * P.unit, p[o + 2]! * P.unit)) { to[i] = i; continue; }
    const x = kx[i] = Math.round(p[o]! * sx), y = ky[i] = Math.round(p[o + 1]! * sy), z = kz[i] = Math.round(p[o + 2]! * sz), l = N ? N.from + i * N.step : 0;
    // Стороны доски не слипаются между собой: у них разный свет и разная развёртка.
    const s = kn[i] = w ? (Math.round(w[l]! * u) + 1) * 9 + (Math.round(w[l + 1]! * u) + 1) * 3 + Math.round(w[l + 2]! * u) + 1 : 0;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(s, 2654435761)) & mask, k: number;
    while ((k = slot[h]!) >= 0 && (kx[k] !== x || ky[k] !== y || kz[k] !== z || kn[k] !== s)) h = (h + 1) & mask;
    if (k < 0) slot[h] = k = i; to[i] = k;
  }
  const out = n < 65536 ? new Uint16Array(m) : new Uint32Array(m); let q = 0;
  for (let i = 0; i < m; i += 3) { const a = to[I[i]!]!, b = to[I[i + 1]!]!, c = to[I[i + 2]!]!; if (a === b || b === c || a === c) continue; out[q++] = a; out[q++] = b; out[q++] = c; }
  return out.slice(0, q);
}

/** Та же сетка с другим списком треугольников: вершины общие. */
export function sharing(g: BufferGeometry, index: Uint16Array | Uint32Array): BufferGeometry {
  const r = new BufferGeometry(); for (const k in g.attributes) r.setAttribute(k, g.attributes[k]!); r.setIndex(new BufferAttribute(index, 1)); r.boundingSphere = g.boundingSphere; r.boundingBox = g.boundingBox; return r;
}

/** Стены коробками: тень издали. */
export function boxes(walls: readonly Box[]): BufferGeometry {
  const v = new Float32Array(walls.length * 24), ix = new Uint16Array(walls.length * 36); let o = 0, q = 0;
  for (const w of walls) {
    const c = Math.cos(w.yaw ?? 0), s = Math.sin(w.yaw ?? 0), b = o / 3;
    for (const y of [w.y0, w.y1]) for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const x = a * w.hx, z = d * w.hz; v[o++] = w.x + c * x + s * z; v[o++] = y; v[o++] = w.z - s * x + c * z; }
    for (const [i, j, k, l] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]] as const) for (const e of [i, j, k, i, k, l]) ix[q++] = b + e;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(v, 3)); g.setIndex(new BufferAttribute(ix, 1)); g.computeBoundingSphere(); return g;
}

/** Метры от точки (местные x, z) до ближайшей стены места. */
export function reach(walls: readonly Box[], x: number, z: number): number {
  let best = Infinity;
  for (const w of walls) { const c = Math.cos(w.yaw ?? 0), s = Math.sin(w.yaw ?? 0), dx = x - w.x, dz = z - w.z, a = Math.max(0, Math.abs(c * dx - s * dz) - w.hx), b = Math.max(0, Math.abs(s * dx + c * dz) - w.hz), d = a * a + b * b; if (d < best) best = d; }
  return Math.sqrt(best);
}

/** Ступень с запасом, чтобы на границе вид не дрожал. */
export const stage = (was: number, d: number, edges: readonly number[], slack = 1.5): number => { let n = 0; for (let i = 0; i < edges.length; i++) if (d > edges[i]! + (was > i ? -slack : slack)) n = i + 1; return n; };
