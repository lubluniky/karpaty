/**
 * Постройки у пути: полустанок, хижина, водокачка… Модель, запечённый свет и точки лежат в assets/world/places/<id>.{glb,-lm.ktx2,json}, лепит их tools/places.
 * Где что стоит, решает worldgen (places в chN.json), он же переносит в мир стены, полы и точки. Здесь только картинка: загрузка на подъезде, лампы, мигание.
 * Место целиком — до пяти вызовов: сетки train и world (массивы сканов montage), text (таблички), glow (лампочки), glass.
 */
import { Box3, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, Vector3, type BufferGeometry, type Texture } from 'three';
import { LAYER_SHADOW } from '../../engine/shared.ts';
import type { Engine, Glow, Light, Room, System } from '../../engine/types.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Hold, initAssets, sweep } from '../../art/assets.ts';
import { surfaceMaterial, swap } from '../../art/surface.ts';
import type { PlaceRef } from '../data.ts';
import { boxes, coarse, panes, reach, sharing, SMALL, stage, type Box } from './far.ts';
import { read, split, type Lods, type Piece } from './lod.ts';

/** Файл места, местные метры. Поля для worldgen — docs/world.md. */
export interface PlaceFile {
  id: string; anchor: 'rail' | 'ground';
  /** Чему равна единица в каждом канале карты света. */
  scale?: number[];
  /** Чужая модель и карта света: шесть домов посёлка — одна house. */
  model?: string;
  /** С какой яркостью стоит сначала, 0 — окна темны. */
  power?: number;
  /** Атлас надписей главы, без него signs. */
  signs?: string;
  /** 0–1, насколько всё мокрое. */
  wet?: number;
  walls?: Box[];
  lamps?: { id: string; at: [number, number, number]; range: number; power?: number; kind?: 'bulb' | 'oil' | 'fire' }[];
  rooms?: { min: [number, number, number]; max: [number, number, number]; power?: number }[];
  items?: { id: string; x: number; y: number; z: number; yaw: number }[];
}
export interface Place { readonly id: string; readonly root: Group; file: PlaceFile | null; /** 0 — лампы погасли, 1 — горят. Мигание сверху. */ power: number }
export interface Places extends System {
  readonly list: readonly Place[];
  /** Дождаться всего, что рядом: для загрузки и снимков. */
  readonly near: Promise<unknown>;
}

const LOAD = 260, SHOW = 150, KIND = { bulb: { color: 0xffb066, power: 7, flicker: 0.04 }, oil: { color: 0xff9a45, power: 3.2, flicker: 0.22 }, fire: { color: 0xff6a22, power: 5, flicker: 0.5 } } as const;

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Одинаковые дома делят геометрию. */
const models = new Map<string, Promise<Group>>();
/** Будка открытая: сквозь проём без стекла видна освещённая стена, любое упрощение там заметно. Она лёгкая, рисуем как есть. */
const WHOLE = new Set(['booth']);
/** Издали мелочь не видна: дальше EDGES метров от места слипается всё мельче CELLS метров, кроме того, что рядом со стеклом и лампой (LIT, метры). Своя тень у места только ближе CAST, дальше её бросает простая форма. */
const EDGES = [22, 40], CELLS = [0.04, 0.07], CAST = 12, WIDE = 30, LIT = new Map([['glass', 0.25], ['glow', 0.5]]);
const light = new Map<BufferGeometry, Promise<BufferGeometry[]>>(), dull = new MeshBasicMaterial();
/** [как есть, проще, совсем просто]; одинаковые дома считают один раз. */
const steps = (m: Mesh, lit: readonly Mesh[]): Promise<BufferGeometry[]> => { const g = m.geometry; let a = light.get(g); if (!a) light.set(g, a = (async () => { const r = [g], size = m.getWorldScale(new Vector3()), keep = panes(lit, m, (k) => LIT.get(k) ?? 0); for (const c of CELLS) { await breath(); r.push(sharing(g, coarse(g, c, size, keep))); } return r; })()); return a; };
/** Места с готовыми ступенями (tools/places/lods.mjs): они точнее и вдвое-втрое легче посчитанных здесь. Границы — метры от куска, ошибка ступеней 1, 2, 4 и 8 см: на экране это около точки. */
const READY = new Set(['lisova', 'canteen', 'shed', 'booth', 'yard', 'sawmill', 'house']), FINE = [10, 22, 40, 60], /** чисел в списке: тень легче этого на вызов не тянет */ TINY = 450;
const lods = new Map<string, Promise<Lods | null>>(), cuts = new Map<BufferGeometry, Piece[] | null>();
const ladder = (id: string, base: string): Promise<Lods | null> => { let p = lods.get(id); if (!p) lods.set(id, p = fetch(`${base}world/places/${id}-lod.bin`).then(async (r) => (r.ok ? read(await r.arrayBuffer()) : null)).catch(() => null)); return p; };
/** Считаем кусками, между ними кадр успевает пройти. */
const breath = () => new Promise<void>((r) => { setTimeout(r, 0); });
const shape = (url: string): Promise<Group> => { let p = models.get(url); if (!p) models.set(url, p = gltf.loadAsync(url).then((g) => g.scene)); return p.then((g) => g.clone()); };

class Spot implements Place {
  readonly root = new Group(); file: PlaceFile | null = null; power = 1;
  readonly id: string; private glow: Glow | null = null; private readonly lights: Light[] = []; private readonly rooms: Room[] = []; private state = 0; private readonly seed: number; /** Картинки и наборы места: уйдут вместе с главой. */ private readonly hold = new Hold(); private gone = false;
  constructor(at: PlaceRef) {
    this.id = at.id; this.seed = (at.x * 0.37 + at.z * 0.11) % 17; this.root.name = `place:${at.id}`;
    this.root.position.set(at.x, at.y, at.z); this.root.rotation.y = at.yaw; this.root.visible = false; this.root.updateMatrixWorld();
  }
  /** warm: false — греть будет сам движок вместе со всей сценой. */
  async load(e: Engine, base: string, warm = true): Promise<void> {
    if (this.state) return; this.state = 1;
    const url = `${base}world/places/${this.id}`, r = await fetch(`${url}.json`);
    if (!r.ok) { console.warn(`место ${this.id}: файла нет`); return; }
    const f = await r.json() as PlaceFile, h = this.hold; if (this.gone) return;
    const [lm, signs, train, g] = await Promise.all([h.texture(`world/places/${f.model ?? this.id}-lm.ktx2`), h.texture(`world/places/${f.signs ?? 'signs'}.ktx2`), h.surfaces('train'), shape(`${base}world/places/${f.model ?? this.id}.glb`)]);
    // Набор берём, только если в модели есть его детали: world на видеокарте весит 16,7 МБ.
    const own = (k: string) => (g.children.some((n) => n.name.startsWith(k)) ? h.surfaces(k) : null), [world, deep] = await Promise.all([own('world'), own('deep')]); if (this.gone) return;
    this.power *= f.power ?? 1; lm.anisotropy = 1;
    const o = { lightMap: lm, scale: f.scale, wet: f.wet ?? 0, rain: (f.wet ?? 0) > 0.2 ? 0.45 : 0 }, mats: Record<string, () => MeshStandardMaterial> = {
      train: () => surfaceMaterial(train, o), ...(world && { world: () => surfaceMaterial(world, o) }), ...(deep && { deep: () => surfaceMaterial(deep, o) }), text: () => paper(signs, lm, f.scale),
      glow: ember,
      glass: () => new MeshStandardMaterial({ name: 'glass', color: 0x0a0d10, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false }),
    };
    g.traverse((n) => {
      const m = n as Mesh; if (!m.isMesh) return;
      let k = '', p: typeof n | null = n; while (p && !(k = Object.keys(mats).find((q) => p!.name.startsWith(q)) ?? '')) p = p.parent;
      m.material = (mats[k] ?? mats.train!)(); m.castShadow = k === 'train' || k === 'world' || k === 'deep'; m.receiveShadow = k !== 'glow';
    });
    this.root.add(g); this.root.updateMatrixWorld(true);
    this.glow = e.glow(`place:${this.id}`); this.glow.add(this.root);
    for (const l of f.lamps ?? []) { const k = KIND[l.kind ?? 'bulb']; this.lights.push({ kind: 'point', pos: new Vector3(...l.at), color: k.color, intensity: l.power ?? k.power, range: l.range, parent: this.root, flicker: k.flicker, glow: this.glow, baked: true }); }
    for (const q of f.rooms ?? []) { const w = q.power ?? 0.5; this.rooms.push({ object: this.root, min: new Vector3(...q.min), max: new Vector3(...q.max), sky: new Color('#ffb880'), ground: new Color('#5a3420'), power: w, glow: this.glow }); }
    const id = f.model ?? this.id, ready = READY.has(id) ? await ladder(id, base) : null;
    if (this.gone) return; if (!ready || !this.pieces(f, ready)) await this.ease(f); if (this.gone) return; if (warm) await e.warm(this.root); this.file = f; this.state = 2;
  }
  private shown = false; private readonly skins: { m: Mesh; steps: BufferGeometry[] }[] = []; private readonly dark: Mesh[] = []; private readonly around: Box = { x: 0, z: 0, hx: 0, hz: 0, y0: 0, y1: 0 }; private far = 0; private thin = 0; private wide = false;
  /** Виды издали и простая тень. У домов это коробки стен, у остального — та же форма без мелочи. Двор длинный, герой почти всегда рядом, поэтому полной тени у него нет вовсе. */
  private async ease(f: PlaceFile): Promise<void> {
    const box = new Box3(), one = new Box3(); this.root.updateMatrixWorld(true); const back = this.root.matrixWorld.clone().invert();
    const big: Mesh[] = [], lit: Mesh[] = []; this.root.traverse((n) => { const m = n as Mesh; if (!m.isMesh) return; m.geometry.computeBoundingBox(); box.union(one.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).applyMatrix4(back)); if (LIT.has((m.material as MeshStandardMaterial).name)) lit.push(m); if (m.castShadow && m.geometry.index!.count > SMALL * 3) big.push(m); }); for (const m of big) this.skins.push({ m, steps: WHOLE.has(this.id) ? [m.geometry, m.geometry, m.geometry] : await steps(m, lit) });
    Object.assign(this.around, { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, hx: (box.max.x - box.min.x) / 2, hz: (box.max.z - box.min.z) / 2 }); this.wide = Math.max(this.around.hx, this.around.hz) * 2 > WIDE;
    const put = (g: BufferGeometry, m: Mesh | null) => { const o = new Mesh(g, m ? m.material : dull); o.layers.set(LAYER_SHADOW); o.castShadow = true; o.visible = this.wide; o.name = 'тень'; (m ?? this.root).add(o); o.updateMatrixWorld(true); this.dark.push(o); };
    if (f.rooms?.length && f.walls?.length) put(boxes(f.walls), null); else for (const q of this.skins) put(q.steps[this.wide ? 1 : 2]!, q.m);
    if (this.wide) for (const q of this.skins) q.m.castShadow = false;
  }
  private readonly bits: { m: Mesh; p: Piece; box: readonly Box[]; dark: Mesh; far: number; thin: number }[] = [];
  /** Готовые ступени: каждый кусок сетки сам себе расстояние, отсечка и тень. Тень всегда из своего лёгкого списка; дом с комнатой дальше CAST бросает её коробками стен. */
  private pieces(f: PlaceFile, l: Lods): boolean {
    const big: Mesh[] = [], back = this.root.matrixWorld.clone().invert(); this.root.traverse((n) => { const m = n as Mesh; if (m.isMesh && m.castShadow && m.geometry.index!.count >= SMALL * 3) big.push(m); });
    for (const m of big) if (!cuts.has(m.geometry)) cuts.set(m.geometry, split(l, m, back)); if (big.some((m) => !cuts.get(m.geometry))) { console.warn(`место ${this.id}: ступени от другой модели, пересчитай tools/places/lods.mjs`); return false; }
    const box = new Box3(); for (const m of big) { const all = cuts.get(m.geometry)!; m.castShadow = false; all.forEach((p, i) => {
      const o = i ? new Mesh(p.steps[0]!, m.material) : m, dark = new Mesh(p.shade[0]!, m.material); if (i) { o.name = m.name; o.position.copy(m.position); o.quaternion.copy(m.quaternion); o.scale.copy(m.scale); o.receiveShadow = m.receiveShadow; m.parent!.add(o); } else o.geometry = p.steps[0]!;
      dark.layers.set(LAYER_SHADOW); dark.castShadow = true; dark.name = 'тень'; o.add(dark); this.bits.push({ m: o, p, box: [p.box], dark, far: 0, thin: 0 }); box.expandByPoint(new Vector3(p.box.x - p.box.hx, 0, p.box.z - p.box.hz)).expandByPoint(new Vector3(p.box.x + p.box.hx, 0, p.box.z + p.box.hz)); }); }
    Object.assign(this.around, { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, hx: (box.max.x - box.min.x) / 2, hz: (box.max.z - box.min.z) / 2 });
    if (f.rooms?.length && f.walls?.length) { const o = new Mesh(boxes(f.walls), dull); o.layers.set(LAYER_SHADOW); o.castShadow = true; o.visible = false; o.name = 'тень'; this.root.add(o); this.dark.push(o); }
    this.root.updateMatrixWorld(true); return true;
  }
  private look(dx: number, dz: number): void {
    const c = Math.cos(this.root.rotation.y), s = Math.sin(this.root.rotation.y), lx = -(c * dx - s * dz), lz = -(s * dx + c * dz), d = reach([this.around], lx, lz);
    if (this.bits.length) {
      this.thin = stage(this.thin, d, [CAST]); const plain = this.dark[0]; if (plain) plain.visible = !!this.thin;
      for (const b of this.bits) { const r = reach(b.box, lx, lz), n = stage(b.far, r, FINE); if (n !== b.far) { b.far = n; b.m.geometry = b.p.steps[n]!; } const t = stage(b.thin, r, [CAST]); if (t !== b.thin) { b.thin = t; b.dark.geometry = b.p.shade[t]!; } b.dark.visible = !(plain && this.thin) && b.dark.geometry.index!.count > TINY; }
      return;
    }
    const far = stage(this.far, d, EDGES), thin = this.wide ? 0 : stage(this.thin, d, [CAST]);
    if (far !== this.far) { this.far = far; for (const q of this.skins) q.m.geometry = q.steps[far]!; }
    if (thin !== this.thin) { this.thin = thin; for (const q of this.skins) q.m.castShadow = !thin; for (const o of this.dark) o.visible = !!thin; }
  }
  update(e: Engine, base: string): void {
    const p = this.root.position, dx = p.x - e.focus.x, dz = p.z - e.focus.z, d = dx * dx + dz * dz;
    if (!this.state && d < LOAD * LOAD) { void this.load(e, base).catch((x) => console.error(`место ${this.id}`, x)); return; }
    if (this.state !== 2) return;
    const on = d < SHOW * SHOW;
    if (on !== this.shown) {
      this.shown = this.root.visible = on;
      for (const l of this.lights) on ? e.light(l) : e.unlight(l);
      for (const r of this.rooms) on ? e.room(r) : e.unroom(r);
    }
    if (on) this.look(dx, dz);
    if (on) this.glow!.level = this.power * blink(e.time + this.seed);
  }
  dispose(e: Engine): void {
    this.gone = true; this.hold.free();
    if (this.shown) { for (const l of this.lights) e.unlight(l); for (const r of this.rooms) e.unroom(r); }
    this.root.traverse((n) => { const m = n as Mesh; if (m.isMesh) { (m.material as MeshStandardMaterial).dispose(); } }); this.root.removeFromParent();
  }
}

/** Старая проводка: почти ровно, раз в несколько секунд лампа давится и вспыхивает снова. */
export function blink(t: number): number {
  const c = Math.floor(t / 6.5), h = Math.abs(Math.sin(c * 127.1 + 3.7) * 43758.5453) % 1, u = t - c * 6.5;
  let k = 0.95 + 0.05 * Math.sin(t * 23) * Math.sin(t * 7.3);
  if (h > 0.62 && u < 0.2 + h * 0.5) { const s = Math.abs(Math.sin(Math.floor(u * 26) * 78.2 + c) * 9631.7) % 1; k *= s > 0.45 ? 0.9 : 0.12; }
  return k;
}
/** Лампочка, пламя, угли: яркость и цвет каждого куска лежат в вершинах. */
function ember(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ name: 'glow', color: 0x000000, emissive: 0xffb066, emissiveIntensity: 9, vertexColors: true });
  m.onBeforeCompile = (p) => { p.fragmentShader = swap(p.fragmentShader, [['#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;']]); };
  m.customProgramCacheKey = () => 'place-glow-1'; return m;
}
/** Бумага и крашеная жесть: свой атлас, та же карта света и та же шкала. */
function paper(map: Texture, lm: Texture, s: readonly number[] = [1, 1, 1]): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ name: 'signs', map, roughness: 0.62, metalness: 0, vertexColors: true }), k = { value: new Vector3(...[0, 1, 2].map((i) => Math.sqrt(((s[i] ?? 1) * Math.PI) / 4)) as [number, number, number]) }, at = 'vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );';
  lm.channel = 1; m.lightMap = lm;
  m.onBeforeCompile = (p) => { p.uniforms.uSurfBake = k; p.fragmentShader = swap(p.fragmentShader, [['#include <common>', '#include <common>\nuniform vec3 uSurfBake;'], ['#include <color_fragment>', 'diffuseColor = vec4( diffuseColor.rgb * vColor.rgb, 1.0 );'], ['#include <lights_fragment_maps>', swap(ShaderChunk.lights_fragment_maps, [[at, `${at}\nlightMapTexel.rgb *= uSurfBake;`]])]]); };
  m.customProgramCacheKey = () => 'place-signs-1'; return m;
}

export function createPlaces(refs: readonly PlaceRef[], base = './assets/'): Places {
  const list = refs.map((r) => new Spot(r)); let engine: Engine | null = null, done: () => void = () => {}; const near = new Promise<void>((r) => { done = r; });
  return {
    list, near,
    async init(e) {
      engine = e; initAssets(e.renderer, base); for (const s of list) e.world.add(s.root);
      // Все места главы сразу: подгрузка на ходу останавливала кадр, а весят они меньше одного вагона.
      await Promise.all(list.map((s) => s.load(e, base, false).catch((x) => console.error(`место ${s.id}`, x)))); sweep(); done();
    },
    update(_dt, e) { for (let i = 0; i < list.length; i++) list[i]!.update(e, base); },
    dispose() { if (engine) for (const s of list) s.dispose(engine); for (const p of models.values()) void p.then((g) => g.traverse((n) => (n as Mesh).geometry?.dispose())); models.clear(); lods.clear(); for (const a of cuts.values()) for (const q of a ?? []) for (const g of [...q.steps, ...q.shade]) g.dispose(); cuts.clear(); for (const a of light.values()) void a.then((l) => { for (const g of l) g.dispose(); }); light.clear(); },
  };
}
