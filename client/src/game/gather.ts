/**
 * Мелочь вагона одним вызовом. Щиты всех окон — одна партия на вагон, часы и стакан — по одной сетке вместе со своим стеклом.
 * Модель при этом не меняется: сетки берём из готовой вещи и складываем на видеокарте рядом.
 */
import { BatchedMesh, BufferAttribute, BufferGeometry, Matrix4, ShaderChunk, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PropView } from './art.ts';
import { wearOf } from './wear.ts';

const M = new Matrix4();
const meshes = (root: Object3D): Mesh[] => { const l: Mesh[] = []; root.traverse((o) => { if ((o as Mesh).isMesh) l.push(o as Mesh); }); return l; };
/** Где узел стоит внутри root. */
function place(o: Object3D, root: Object3D): Matrix4 { M.identity(); for (let p: Object3D | null = o; p && p !== root; p = p.parent) { p.updateMatrix(); M.premultiply(p.matrix); } return M; }
/** Сетка в осях at: сжатые числа модели разворачиваем в обычные, иначе разные сетки не сложить. pane — это стекло. */
function bake(m: Mesh, at: Matrix4, pane = 0): BufferGeometry {
  const s = m.geometry, n = s.attributes.position!.count, g = new BufferGeometry(), copy = (name: string, size: number): BufferAttribute => { const a = s.attributes[name], b = new BufferAttribute(new Float32Array(n * size), size); if (a) for (let i = 0; i < n; i++) { b.setXY(i, a.getX(i), a.getY(i)); if (size > 2) b.setZ(i, a.getZ(i)); } return b; };
  g.setAttribute('position', copy('position', 3)); g.setAttribute('normal', copy('normal', 3)); g.setAttribute('uv', copy('uv', 2)); g.setAttribute('aPane', new BufferAttribute(new Float32Array(n).fill(pane), 1));
  g.setIndex(s.index ? Array.from(s.index.array) : Array.from({ length: n }, (_, i) => i)); return g.applyMatrix4(at);
}
const under = (o: Object3D, word: string): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (p.name.startsWith(word)) return true; return false; };

interface Board { at: Matrix4; shut: boolean; /** 0 целый, 1 побитый, 2 почти сломан. */ worn: 0 | 1 | 2; id: number; /** Сколько секунд его прибивают; −1 — стоит готовый. */ age: number; /** О нём уже слышали от сервера. */ known: boolean }
/** Когда встаёт первая доска, вторая и щит целиком. Доску сначала прижали, потом прибили: удары клипа hammer_build приходят в 0,66 и 1,46. Всё дело длится 1,6 с (recipes.json, shutter). */
const NAILED = [0.1, 0.84, 1.5];
const STEPS = ['lvl.33', 'lvl.67'];
/** Где какая доска на щите, м от середины окна: к ней прижат гвоздь. */
const BOARD = [-0.08, 0.24] as const;
/** Сколько досок уже стоит через age секунд, 0–3. */
export const stageOf = (age: number): number => { let n = 0; for (const t of NAILED) if (age >= t) n++; return n; };
/** Щиты вагона: место у каждого окна готово заранее, забили — показали, расшатали — сменили сетку на сломанную. */
export class Boards {
  private mesh: BatchedMesh | null = null; private readonly list = new Map<string, Board>(); private readonly kinds: number[] = [];
  /** prop — щит из моделей: из него берём сетки, сам он в сцену не попадает. */
  constructor(private readonly group: Object3D, private readonly prop: PropView, at: Iterable<readonly [id: string, at: Matrix4]>) { for (const [id, m] of at) this.list.set(id, { at: m, shut: false, worn: 0, id: -1, age: -1, known: false }); }
  /** Модель приехала: собрать партию. Делаем это до прогрева движка, поэтому первый щит кадра не дёргает. */
  build(): boolean {
    const all = meshes(this.prop.root), mat = all[0]?.material as Material | undefined; if (this.mesh || !mat) return !!this.mesh;
    const kind = (is: (m: Mesh) => boolean): BufferGeometry => mergeGeometries(all.filter(is).map((m) => bake(m, place(m, this.prop.root)).deleteAttribute('aPane')))!;
    // Целый, побитый, почти сломанный, одна доска, две доски. Стадий в модели нет — щит встаёт сразу весь.
    // Поперечины и крайние доски лежат вне whole, broken и worn и нужны всем: без них обломки висели в воздухе.
    const hurt = (m: Mesh): boolean => under(m, 'broken') || under(m, 'worn'), chips = all.some((m) => under(m, 'worn')) ? 'worn' : 'broken', only = (m: Mesh, w: string): boolean => under(m, w) || (!under(m, 'whole') && !hurt(m));
    const step = (m: Mesh, k: number): boolean => { const n = all.filter((q) => under(q, 'lvl')).length; return n < 3 ? !hurt(m) : STEPS.slice(0, k).some((w) => under(m, w)); };
    const g = [kind((m) => !hurt(m)), kind((m) => only(m, chips)), kind((m) => only(m, 'broken')), kind((m) => step(m, 1)), kind((m) => step(m, 2))], sum = (f: (q: BufferGeometry) => number): number => g.reduce((a, q) => a + f(q), 0);
    const b = this.mesh = new BatchedMesh(this.list.size, sum((q) => q.attributes.position!.count), sum((q) => q.index!.count), mat); b.name = 'boards'; b.sortObjects = b.perObjectFrustumCulled = false;
    // Щит прижат к стене: тень от него видеть некому, а стоила она как сам щит.
    b.castShadow = false; b.receiveShadow = true;
    for (const q of g) { this.kinds.push(b.addGeometry(q)); q.dispose(); }
    for (const w of this.list.values()) { w.id = b.addInstance(this.kinds[0]!); b.setMatrixAt(w.id, w.at); }
    b.computeBoundingSphere(); this.group.add(b); for (const w of this.list.values()) this.show(w); return true;
  }
  set(id: string, shut: boolean, wear: number): void {
    const w = this.list.get(id); if (!w) return; if (shut !== w.shut) w.age = shut && w.known ? 0 : -1; // заколочено ещё до нас — щит уже стоит
    w.known = true; w.shut = shut; w.worn = wearOf(wear); this.show(w);
  }
  /** Доска, которую прибивают сейчас, в осях вагона. */
  nail(id: string, to: Vector3): boolean { const w = this.list.get(id); if (!w) return false; to.set(BOARD[w.age < 0 ? (w.shut ? 1 : 0) : w.age < NAILED[1]! ? 0 : 1]!, 0.1, 0.03).applyMatrix4(w.at); return true; }
  update(dt: number): void { for (const w of this.list.values()) if (w.age >= 0) { const was = stageOf(w.age); w.age += dt; if (stageOf(w.age) !== was) { if (w.age >= NAILED[2]!) w.age = -1; this.show(w); } } }
  private show(w: Board): void {
    const b = this.mesh; if (!b) return;
    const k = w.age < 0 ? 3 : stageOf(w.age);
    b.setVisibleAt(w.id, w.shut && k > 0); b.setGeometryIdAt(w.id, this.kinds[w.worn || (k === 3 ? 0 : k + 2)]!); b.visible = false; for (const q of this.list.values()) if (q.shut && (q.age < 0 || q.age >= NAILED[0]!)) b.visible = true;
  }
  dispose(): void { this.mesh?.removeFromParent(); this.mesh?.dispose(); this.mesh = null; this.prop.dispose(); }
}
/** Щит стоит изнутри, модель смотрит +Z в салон. */
export const boardAt = (x: number, y: number, z: number): Matrix4 => { const s = Math.sign(x); return new Matrix4().makeRotationY(-s * Math.PI / 2).setPosition(x - s * 0.045, y, z); };

/** Тот же материал, но часть сетки с aPane = 1 — стекло: свой цвет, гладкость и прозрачность, без карт вещи. */
function withPane(solid: MeshStandardMaterial, pane: MeshStandardMaterial): MeshStandardMaterial {
  const m = solid.clone(), c = pane.color, f = (x: number): string => x.toFixed(4); m.name = `${solid.name}+стекло`; m.transparent = true; m.depthWrite = true;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPane; varying float vPane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = aPane;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPane;')
      .replace('#include <map_fragment>', `#include <map_fragment>\nif (vPane > .5) diffuseColor = vec4(${f(c.r)}, ${f(c.g)}, ${f(c.b)}, ${f(pane.opacity)});`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nif (vPane > .5) { roughnessFactor = ${f(pane.roughness)}; metalnessFactor = ${f(pane.metalness)}; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (vPane > .5) normal = nonPerturbedNormal;')
      .replace('#include <aomap_fragment>', ShaderChunk.aomap_fragment.replace('* aoMapIntensity', '* aoMapIntensity * (1. - vPane)'));
  };
  m.customProgramCacheKey = () => `pane${f(c.r)}${f(c.g)}${f(c.b)}${f(pane.opacity)}${f(pane.roughness)}`; return m;
}
export interface Whole { mesh: BatchedMesh; sync(node: Object3D): void }
/**
 * Вещь одним вызовом. Подвижные mv.* остаются узлами: повернул узел — позови sync. Стекло рисуется последним, поверх своей же вещи.
 * Вернёт null, если складывать нечего: одна сетка или разные поверхности, как у болванки.
 */
export function gather(root: Object3D): Whole | null {
  const all = meshes(root), clear = (m: Mesh): boolean => (m.material as Material).transparent, body = all.filter((m) => !clear(m)), glass = all.filter(clear), mat = body[0]?.material as MeshStandardMaterial | undefined;
  if (all.length < 2 || !mat || Array.isArray(mat) || body.some((m) => m.material !== mat) || glass.some((m) => m.material !== glass[0]!.material)) return null;
  const list = [...body, ...glass], g = list.map((m) => bake(m, M.identity(), clear(m) ? 1 : 0)), sum = (f: (q: BufferGeometry) => number): number => g.reduce((a, q) => a + f(q), 0);
  const b = new BatchedMesh(list.length, sum((q) => q.attributes.position!.count), sum((q) => q.index!.count), glass.length ? withPane(mat, glass[0]!.material as MeshStandardMaterial) : mat), ids = new Map<Object3D, number>();
  b.name = `${root.name}-one`; b.sortObjects = b.perObjectFrustumCulled = false; b.castShadow = false; b.receiveShadow = true;
  list.forEach((m, i) => { const id = b.addInstance(b.addGeometry(g[i]!)); g[i]!.dispose(); ids.set(m, id); b.setMatrixAt(id, place(m, root)); m.visible = false; });
  b.computeBoundingSphere(); root.add(b);
  const sync = (o: Object3D): void => { const id = ids.get(o); if (id !== undefined) b.setMatrixAt(id, place(o, root)); for (const c of o.children) sync(c); };
  return { mesh: b, sync };
}
