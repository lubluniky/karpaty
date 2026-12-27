/**
 * Вещи мира, которые берут руками: поленницы, кучи угля, ящики, чемоданы, лом. Место, поворот и размер — из файла мира, те же, что у сервера.
 * Один лист текстур — один вызов (BatchedMesh), далёкое не рисуется, вне кадра отсекает сам BatchedMesh. Столбы ставит track, растения — flora.
 */
import { BatchedMesh, Box3, Matrix4, Quaternion, Vector3, type Material, type Mesh } from 'three';
import { initAssets, model } from '../art/assets.ts';
import type { Engine, System } from '../engine/types.ts';
import { heightAt, type WorldData } from './data.ts';

/** models — готовые модели, вид берём по variant. far — докуда рисуем, м. used — что стало с вещью, когда её обобрали: исчезла, лежит на боку или показывает разбитую часть модели. Узлы lvl.NN видны, пока остаток не меньше NN %. */
export const THINGS: Readonly<Record<string, { models: string[]; far: number; /** ближе этого вещь рисует game/wares.ts, запас в два метра */ from?: number; used: 'gone' | 'side' | 'broken'; /** лежит по склону */ lay?: boolean; /** обобранная — своя модель <имя>-open, лежит по склону */ open?: boolean }>> = {
  logpile: { models: ['logpile'], far: 45, used: 'gone', lay: true }, coalheap: { models: ['coalheap'], far: 45, used: 'gone', lay: true }, scrap: { models: ['scrap'], far: 40, from: 12, used: 'broken', lay: true }, locker: { models: ['locker'], far: 40, from: 12, used: 'broken' },
  crate: { models: ['crate', 'crate-1'], far: 30, used: 'side', open: true }, suitcase: { models: ['suitcase', 'suitcase-1', 'suitcase-2', 'suitcase-3'], far: 22, used: 'side', open: true },
};
const UP = new Vector3(0, 1, 0), STEP = 1.5;

export interface Things extends System { setObject(i: number, state: number, hp: number): void }
interface Part { b: BatchedMesh; id: number; /** место части внутри модели */ own: Matrix4; /** когда видна: целая, обобранная или всегда */ when: 'whole' | 'used' | 'both'; /** при каком остатке, 0–1 */ level: number }
interface Piece { m: Mesh; own: Matrix4; broken: boolean; /** узел static: стоит и у целой, и у вскрытой */ still: boolean; level: number }
interface Thing { i: number; x: number; z: number; far: number; from: number; side: boolean; lay: boolean; box: Box3; parts: Part[] }

export function createThings(d: WorldData, floor: (x: number, z: number, y: number) => number): Things {
  const list: Thing[] = [], at = new Map<number, Thing>(), sheets: BatchedMesh[] = [], state = new Uint8Array(d.count), rest = new Float32Array(d.count).fill(1), M = new Matrix4(), P = new Vector3(), Q = new Quaternion(), T = new Quaternion(), S = new Vector3(), N = new Vector3();
  let ex = 1e9, ez = 1e9, dirty = true, gone = false;

  /** Поставить вещь: целую — как в файле мира, обобранную — на бок. */
  function place(t: Thing): void {
    const i = t.i, used = state[i] !== 0, side = t.side && used, k = d.scale[i]! || 1; P.set(d.x[i]!, t.from ? floor(d.x[i]!, d.z[i]!, d.y[i]!) + 0.02 : d.y[i]!, d.z[i]!); Q.setFromAxisAngle(UP, d.yaw[i]!);
    if ((t.lay || used) && !t.from) { N.set(heightAt(d, P.x - 0.6, P.z) - heightAt(d, P.x + 0.6, P.z), 1.2, heightAt(d, P.x, P.z - 0.6) - heightAt(d, P.x, P.z + 0.6)).normalize(); Q.premultiply(T.setFromUnitVectors(UP, N)); }
    if (side) { const long = t.box.max.x > t.box.max.z; Q.multiply(T.setFromAxisAngle(S.set(long ? 1 : 0, 0, long ? 0 : 1), Math.PI / 2)); P.addScaledVector(N, (long ? t.box.max.z : t.box.max.x) * k); } else P.y -= 0.02;
    for (const p of t.parts) p.b.setMatrixAt(p.id, M.compose(P, Q, S.set(k, k, k)).multiply(p.own));
  }

  /** Из чего собрана вещь i: части целой и части обобранной. */
  function pieces(i: number, shape: Map<string, { meshes: Piece[] }>): [Piece, Part['when']][] {
    const k = THINGS[d.types[d.type[i]!]!]!, n = k.models[d.variant[i]! % k.models.length]!, open = k.open ? shape.get(`${n}-open`)?.meshes ?? [] : [];
    return [...shape.get(n)!.meshes.map((q) => [q, k.used === 'broken' ? (q.still ? 'both' : q.broken ? 'used' : 'whole') : k.used === 'side' && !k.open ? 'both' : 'whole'] as [Piece, Part['when']]), ...open.map((q) => [q, 'used'] as [Piece, Part['when']])];
  }

  async function load(e: Engine): Promise<void> {
    initAssets(e.renderer, '/assets/');
    const kinds = [...new Set(Array.from(d.type, (t) => d.types[t]!))].filter((n) => THINGS[n]), names = [...new Set(kinds.flatMap((n) => THINGS[n]!.models.flatMap((q) => THINGS[n]!.open ? [q, `${q}-open`] : [q])))], got = new Map(await Promise.all(names.map(async (n) => [n, await model(`props/${n}`)] as const))); if (gone) return;
    const shape = new Map<string, { box: Box3; meshes: Piece[] }>(), sheet = new Map<Material, { meshes: Set<Mesh>; n: number }>();
    for (const [n, m] of got) {
      if (!m) { console.error(`вещь ${n}: модели нет`); continue; } m.root.updateMatrixWorld(true); const s = { box: new Box3().setFromObject(m.root), meshes: [] as Piece[] };
      m.root.traverse((o) => { const q = o as Mesh; if (!q.isMesh) return; let broken = false, still = false, level = 0; for (let p: typeof o | null = o; p; p = p.parent) { if (p.name.startsWith('broken')) broken = true; if (p.name.startsWith('static')) still = true; const l = /^lvl\.?(\d+)$/.exec(p.name); if (l) level = +l[1]! / 100; } s.meshes.push({ m: q, own: q.matrixWorld.clone(), broken, still, level }); }); shape.set(n, s);
    }
    for (let i = 0; i < d.count; i++) {
      const k = THINGS[d.types[d.type[i]!]!]; if (!k) continue; const s = shape.get(k.models[d.variant[i]! % k.models.length]!); if (!s) continue; const n = pieces(i, shape);
      const t: Thing = { i, x: d.x[i]!, z: d.z[i]!, far: k.far, from: k.from ?? 0, side: k.used === 'side' && !k.open, lay: !!k.lay, box: s.box, parts: [] }; list.push(t); at.set(i, t);
      for (const [q] of n) { const mat = q.m.material as Material; let g = sheet.get(mat); if (!g) sheet.set(mat, g = { meshes: new Set(), n: 0 }); g.meshes.add(q.m); g.n++; }
    }
    const ids = new Map<Mesh, { b: BatchedMesh; geo: number }>();
    for (const [mat, g] of sheet) {
      let v = 0, n = 0; for (const m of g.meshes) { v += m.geometry.attributes.position!.count; n += m.geometry.index!.count; }
      // Материал свой: общий рисует и обычные сетки, программа у них разная. Текстуры те же.
      const b = new BatchedMesh(g.n, v, n, mat.clone()); b.name = `things-${mat.name}`; b.sortObjects = false; b.castShadow = false; b.receiveShadow = true; b.frustumCulled = false; b.visible = false;
      b.material.onBeforeCompile = mat.onBeforeCompile; b.material.customProgramCacheKey = mat.customProgramCacheKey;
      for (const m of g.meshes) ids.set(m, { b, geo: b.addGeometry(m.geometry) }); sheets.push(b); e.world.add(b);
    }
    for (const t of list) {
      for (const [q, when] of pieces(t.i, shape)) { const o = ids.get(q.m)!, id = o.b.addInstance(o.geo); o.b.setVisibleAt(id, false); t.parts.push({ b: o.b, id, own: q.own, when, level: q.level }); } place(t);
    }
    dirty = true;
  }

  return {
    init: load,
    update(_dt: number, e: Engine) {
      const m = e.camera.matrixWorld.elements, x = m[12]! + e.origin.x, z = m[14]! + e.origin.z; if (!dirty && Math.hypot(x - ex, z - ez) < STEP) return; ex = x; ez = z; dirty = false;
      for (const b of sheets) b.visible = false;
      for (const t of list) {
        const far = Math.hypot(t.x - x, t.z - z), near = far < t.far && far >= t.from, used = state[t.i] !== 0;
        for (const p of t.parts) { const on = near && (p.when === 'both' || (p.when === 'used') === used) && p.level <= rest[t.i]! + 0.005; p.b.setVisibleAt(p.id, on); if (on) p.b.visible = true; }
      }
    },
    setObject(i, s, hp) { const left = s === 0 && hp > 0 ? Math.min(1, hp / (d.hp[i]! || hp)) : 1; if (state[i] === s && rest[i] === left) return; state[i] = s; rest[i] = left; const t = at.get(i); if (t) { place(t); dirty = true; } },
    dispose() { gone = true; for (const b of sheets) { b.removeFromParent(); (b.material as Material).dispose(); b.dispose(); } },
  };
}
