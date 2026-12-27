/**
 * Постройки у пути: полустанок, хижина, водокачка… Модель, запечённый свет и точки лежат в assets/world/places/<id>.{glb,-lm.ktx2,json}, лепит их tools/places.
 * Где что стоит, решает worldgen (places в chN.json), он же переносит в мир стены, полы и точки. Здесь только картинка: загрузка на подъезде, лампы, мигание.
 * Место целиком — до пяти вызовов: сетки train и world (массивы сканов montage), text (таблички), glow (лампочки), glass.
 */
import { Color, Group, MeshStandardMaterial, ShaderChunk, Vector3, type Mesh, type Texture } from 'three';
import type { Engine, Glow, Light, Room, System } from '../../engine/types.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { initAssets, surfaces, texture } from '../../art/assets.ts';
import { surfaceMaterial, swap } from '../../art/surface.ts';
import type { PlaceRef } from '../data.ts';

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
const shape = (url: string): Promise<Group> => { let p = models.get(url); if (!p) models.set(url, p = gltf.loadAsync(url).then((g) => g.scene)); return p.then((g) => g.clone()); };

class Spot implements Place {
  readonly root = new Group(); file: PlaceFile | null = null; power = 1;
  readonly id: string; private glow: Glow | null = null; private readonly lights: Light[] = []; private readonly rooms: Room[] = []; private state = 0; private readonly seed: number;
  constructor(at: PlaceRef) {
    this.id = at.id; this.seed = (at.x * 0.37 + at.z * 0.11) % 17; this.root.name = `place:${at.id}`;
    this.root.position.set(at.x, at.y, at.z); this.root.rotation.y = at.yaw; this.root.visible = false; this.root.updateMatrixWorld();
  }
  /** warm: false — греть будет сам движок вместе со всей сценой. */
  async load(e: Engine, base: string, warm = true): Promise<void> {
    if (this.state) return; this.state = 1;
    const url = `${base}world/places/${this.id}`, r = await fetch(`${url}.json`);
    if (!r.ok) { console.warn(`место ${this.id}: файла нет`); return; }
    const f = await r.json() as PlaceFile, [lm, signs, train, world, g] = await Promise.all([texture(`world/places/${f.model ?? this.id}-lm.ktx2`), texture(`world/places/${f.signs ?? 'signs'}.ktx2`), surfaces('train'), surfaces('world'), shape(`${base}world/places/${f.model ?? this.id}.glb`)]);
    this.power *= f.power ?? 1; const deep = g.children.some((n) => n.name.startsWith('deep')) ? await surfaces('deep') : null; lm.anisotropy = 1;
    const o = { lightMap: lm, scale: f.scale, wet: f.wet ?? 0, rain: (f.wet ?? 0) > 0.2 ? 0.45 : 0 }, mats: Record<string, () => MeshStandardMaterial> = {
      train: () => surfaceMaterial(train, o), world: () => surfaceMaterial(world, o), ...(deep && { deep: () => surfaceMaterial(deep, o) }), text: () => paper(signs, lm, f.scale),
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
    if (warm) await e.warm(this.root); this.file = f; this.state = 2;
  }
  private shown = false;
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
    if (on) this.glow!.level = this.power * blink(e.time + this.seed);
  }
  dispose(e: Engine): void {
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
      await Promise.all(list.map((s) => s.load(e, base, false).catch((x) => console.error(`место ${s.id}`, x)))); done();
    },
    update(_dt, e) { for (let i = 0; i < list.length; i++) list[i]!.update(e, base); },
    dispose() { if (engine) for (const s of list) s.dispose(engine); for (const p of models.values()) void p.then((g) => g.traverse((n) => (n as Mesh).geometry?.dispose())); models.clear(); },
  };
}
