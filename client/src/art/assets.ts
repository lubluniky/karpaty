/** Загрузка моделей и текстур. Файл грузится один раз, второй запрос получает тот же. */
import { DoubleSide, Group, MeshLambertMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, Vector2, type AnimationClip, type CompressedArrayTexture, type Material, type Mesh, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Batch } from './batch.ts';
import { ktx2 } from '../engine/textures.ts';
import { assetsOf, Flight, Keep, type Asset } from './keep.ts';
import { surfaceMaterial, surfaceSet, type SurfaceSet } from './surface.ts';

export interface Model { root: Group; clips: AnimationClip[]; info: ModelInfo; batch: Batch | null }
export interface ModelInfo { id: string; layers?: string; scale?: number[]; mv?: Record<string, Move>; cut?: Record<string, Cut>; lights?: { name: string; pos: [number, number, number]; w: number }[]; [k: string]: unknown }

/** Сетка, кружево, трава: плоскость с вырезом по альфе. Ключ — имя детали (glass.net), map — путь без .ktx2 внутри assets/models. */
export interface Cut { map: string; color?: number; rough?: number; /** хвоя и листья: матовые, без блика неба, изнанка светится как лицо */ leaf?: boolean }
const leafy = (name: string, map: Texture, c: Cut): Material => {
  const m = new MeshLambertMaterial({ name, map, color: c.color ?? 0xffffff, alphaTest: 0.45, side: DoubleSide });
  m.onBeforeCompile = (p) => { p.fragmentShader = p.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ), nonPerturbedNormal = normal;'); }; m.customProgramCacheKey = () => 'leafy';
  return m;
};
/**
 * Как ходит деталь mv.<имя>; пишется в json модели рядом с glb (extras у bl.export).
 * axis/from/to — поворот в радианах при 0 и 1; slide — сдвиг при 1; wheel — радиус колеса; crank — спарник: радиус кривошипа и фаза; rod — шатун от крейцкопфа, piston — поршень со штоком (r, len, phase); swing — кулиса: качается от эксцентрика на плече arm.
 */
export interface Move { axis?: 'x' | 'y' | 'z'; from?: number; to?: number; slide?: [number, number, number]; wheel?: number; crank?: [r: number, phase: number]; rod?: [r: number, len: number, phase: number]; piston?: [r: number, len: number, phase: number]; swing?: [r: number, len: number, phase: number, arm: number] }

let gltf: GLTFLoader | null = null, ktx: ReturnType<typeof ktx2> | null = null, base = './assets/', anisotropy = 4;
const models = new Map<string, Promise<Model | null>>(), sets = new Map<string, Promise<SurfaceSet>>(), maps = new Map<string, Promise<Texture>>();

export function initAssets(r: WebGLRenderer, at: string): void {
  if (ktx) return;
  base = at; anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  ktx = ktx2(r); gltf = new GLTFLoader().setKTX2Loader(ktx as never).setMeshoptDecoder(MeshoptDecoder);
}
const flight = new Flight();
const once = <T>(m: Map<string, Promise<T>>, k: string, f: () => Promise<T>): Promise<T> => { let p = m.get(k); if (!p) m.set(k, p = flight.add(f())); return p; };
/** Все начатые модели и картинки приехали. Не успели за ms — false, и ждать дальше не надо. */
export const arrived = (ms: number): Promise<boolean> => flight.landed(ms);
const need = <T>(x: T | null): T => { if (!x) throw new Error('art: сначала initArt'); return x; };
const json = async <T>(url: string): Promise<T | null> => { const r = await fetch(url); return r.ok && /json/.test(r.headers.get('content-type') ?? 'json') ? await r.json() as T : null; };

/** Одни числа рядом с моделями: дорожки рук, ходы частей. Нет файла — null. */
const books = new Map<string, Promise<unknown>>();
export const tracks = <T>(id: string): Promise<T | null> => once(books, id, () => json<unknown>(`${base}models/${id}.json`)) as Promise<T | null>;

const picture = (path: string): Promise<Texture> => once(maps, path, async () => { const t = await need(ktx).loadAsync(`${base}${path}`); t.anisotropy = anisotropy; return t; });
const surface = (name: string): Promise<SurfaceSet> => once(sets, name, async () => {
  const [c, n, i] = await Promise.all([need(ktx).loadAsync(`${base}textures/surf-${name}-color.ktx2`), need(ktx).loadAsync(`${base}textures/surf-${name}-nrm.ktx2`), json<{ layers: string[]; slots?: number[] }>(`${base}textures/surf-${name}.json`)]);
  return surfaceSet(name, c as unknown as CompressedArrayTexture, n as unknown as CompressedArrayTexture, i?.layers ?? [], anisotropy, i?.slots);
});
/** Нужно всегда: поезд, люди, вещи. Такое не отдаём никогда. */
const kept = new Keep();
export const texture = (path: string): Promise<Texture> => { kept.add(path); return picture(path); };
export const surfaces = (name: string): Promise<SurfaceSet> => { kept.add(`набор ${name}`); return surface(name); };
/** То же, но на время: места главы берут через Hold и отдают вместе с главой. */
export class Hold {
  private readonly keys = new Keep();
  texture(path: string): Promise<Texture> { this.keys.add(path); return picture(path); }
  surfaces(name: string): Promise<SurfaceSet> { this.keys.add(`набор ${name}`); return surface(name); }
  free(): void { this.keys.free(); }
}
/** Снять с видеокарты и забыть то, что никто уже не держит. Зовут, когда новая глава взяла своё: общее для двух глав второй раз не грузится. */
export function sweep(): void {
  for (const [k, p] of maps) if (!Keep.has(k)) { maps.delete(k); void p.then((t) => t.dispose(), () => undefined); }
  for (const [k, p] of sets) if (!Keep.has(`набор ${k}`)) { sets.delete(k); void p.then((s) => { s.color.dispose(); s.nrm.dispose(); }, () => undefined); }
}

/** Общий лист мелких вещей: props/<имя>-color|normal|orm.ktx2, в json вещи `sheet`. tint — для сеток с оттенком в вершинах. */
const sheets = new Map<string, Promise<{ plain: MeshStandardMaterial; tint: MeshStandardMaterial }>>();
const sheet = (name: string): Promise<{ plain: MeshStandardMaterial; tint: MeshStandardMaterial }> => once(sheets, name, async () => {
  const [map, normalMap, orm] = await Promise.all(['color', 'normal', 'orm'].map((k) => texture(`models/props/${name}-${k}.ktx2`))) as [Texture, Texture, Texture];
  const plain = new MeshStandardMaterial({ name, map, normalMap, normalScale: new Vector2(1, -1), roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: 1, metalness: 1 }), tint = plain.clone(); tint.vertexColors = true;
  return { plain, tint };
});

const glass = new MeshStandardMaterial({ name: 'glass', color: 0x0a0d10, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false });
/**
 * Модель из assets/models. Файла ещё нет — null, вместо неё встанет заглушка по размеру.
 * Собранное bl.export получает общую поверхность со своей картой света; лампочки (glow.*) — каждый вагон свои, чтобы мигать порознь.
 */
export const model = (id: string): Promise<Model | null> => once(models, id, async () => {
  const url = `${base}models/${id}`, info = await json<ModelInfo>(`${url}.json`); if (!info) return null;
  if (typeof info.same === 'string') { same.set(id, info.same); return model(info.same); } // та же вещь под другим именем: ни сетка, ни текстуры не грузятся второй раз
  const lm = info.scale ? texture(`models/${id}-lm.ktx2`) : null, set = info.layers || info.scale ? surfaces(info.layers ?? 'train') : null, g = await need(gltf).loadAsync(`${url}.glb`), root = g.scene; let batch: Batch | null = null;
  // GLTFLoader выбрасывает из имён точки; настоящие лежат рядом.
  if (!g.animations.length) root.traverse((o) => { if (typeof o.userData.name === 'string') o.name = o.userData.name; });
  if (set) {
    const map = lm ? await lm : null; if (map) { map.colorSpace = NoColorSpace; map.anisotropy = 1; }
    const surf = surfaceMaterial(await set, { lightMap: map, scale: info.scale, rain: /-ext(-|$)/.test(id) ? 0.75 : 0 }), glows = new Map<string, MeshStandardMaterial>(), cuts = new Map<string, Material>();
    for (const [n, c] of Object.entries(info.cut ?? {})) { const t = await texture(`models/${c.map}.ktx2`); t.wrapS = t.wrapT = RepeatWrapping; cuts.set(n, c.leaf ? leafy(n, t, c) : new MeshStandardMaterial({ name: n, map: t, color: c.color ?? 0xffffff, roughness: c.rough ?? 0.9, alphaTest: 0.45, side: DoubleSide })); }
    root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const n = named(m), k = kind(n), cut = cuts.get(n) ?? cuts.get(n.replace(/[._]\d+$/, '')); if (cut) { m.material = cut; m.castShadow = m.receiveShadow = true; return; } m.material = k === 'glass' ? glass : k === 'glow' ? bulb(glows, n) : surf; m.castShadow = k === 'surf'; m.receiveShadow = k !== 'glow'; if (k === 'glass') m.renderOrder = 3; });
    // Вещи клонируются и прячут части по одной (lvl.*, whole/broken): им общий вызов не нужен.
    if (!id.startsWith('props/')) batch = Batch.of(root, surf);
  } else {
    const sh = typeof info.sheet === 'string' ? await sheet(info.sheet) : null, gain = Number(info.gain ?? 1), tint = sh && gain !== 1 ? sh.tint.clone() : sh?.tint; if (tint && gain !== 1) tint.color.setScalar(gain); // gain: цвет вершин в файле поделён на него, поэтому днища бывают светлее самого листа
    root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; m.castShadow = info.shadow !== false; m.receiveShadow = true; if (sh && !(m.material as MeshStandardMaterial).name.startsWith('glow')) m.material = m.geometry.hasAttribute('color') ? tint! : sh.plain; });
  }
  const out = { root, clips: g.animations, info, batch }; here.set(id, out); return out;
});
const here = new Map<string, Model>(), same = new Map<string, string>();
/** Под каким именем лежит сама модель: у вещи с другим именем (same) сетка чужая. */
export const idOf = (id: string): string => same.get(id) ?? id;
/** Снять с видеокарты модели, на которые в этой главе никто не посмотрит. В памяти они остаются и зальются сами, если понадобятся. Общее с остальными не трогаем. */
export function rest(asleep: (id: string) => boolean): void {
  const used = new Set<Asset>(), off = new Set<Asset>(); for (const [id, m] of here) assetsOf(m.root, asleep(id) ? off : used);
  for (const x of off) if (!used.has(x)) x.dispose();
}
/** gltfpack иногда вешает сетку на безымянного потомка: имя берём с ближайшего названного родителя. */
export function named(o: Object3D): string { let p: Object3D | null = o; while (p && !/^(mv|glass|glow|static|roof)/.test(p.name)) p = p.parent; return p?.name ?? ''; }
/** Лампочки одного рода делят материал: glow.lamp.1 и glow.lamp.2 мигают вместе, glow.dials отдельно. */
function bulb(m: Map<string, MeshStandardMaterial>, name: string): MeshStandardMaterial {
  const k = name.split('.')[1]?.replace(/[_\d]*$/, '') || 'lamp'; let g = m.get(k);
  if (!g) { const [c, p] = BULB[k] ?? BULB.lamp!; m.set(k, g = new MeshStandardMaterial({ name: `glow.${k}`, color: 0x000000, emissive: c, emissiveIntensity: p })); if (k === 'lamps') milky(g); } return g;
}
/** 1 — лампы снимают для бликов, и они светят в полную силу; 0 — на них смотрит глаз. */
export const bulbHot = { value: 0 };
/** Молочный плафон: середина тёплая и светлая, к краю стекло толще и рыжее, по кругу еле видные грани. Глазу яркость держим ниже среза в белое: иначе пропадает и форма, и сглаживание края. */
function milky(m: MeshStandardMaterial): void {
  m.onBeforeCompile = (s) => {
    s.uniforms.uHot = bulbHot;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMilk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMilk = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMilk; uniform float uHot;').replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
      { float f = saturate(dot(normal, normalize(vViewPosition))), a = atan(vMilk.x, vMilk.z) * 14., w = fwidth(a); f *= f;
        vec3 k = mix(vec3(.075, .058, .05), vec3(.22, .27, .36), f) * (1. - .16 * (.5 - .5 * cos(a)) * smoothstep(2.2, .6, w));
        totalEmissiveRadiance *= mix(k, vec3(1.), uHot); }
      #ifdef USE_FOG
        totalEmissiveRadiance *= karpatyTilt(vFogWorld); // плафоны — одна сетка на вагон, каждый гаснет со своей лампой
      #endif`);
  };
  m.customProgramCacheKey = () => 'milky';
}
const BULB: Record<string, [number, number]> = { lamp: [0xffb066, 9], lamps: [0xffb066, 9], bulb: [0xffb066, 9], dials: [0xffc890, 0.5], gauge: [0xffc890, 0.5], radio: [0xffa040, 1.2], ember: [0xff5a1a, 3], headlight: [0xffe2b0, 24], red: [0xff0a04, 5], green: [0x14c85a, 5] };
function kind(n: string): 'surf' | 'glass' | 'glow' { return n.startsWith('glass') ? 'glass' : n.startsWith('glow') ? 'glow' : 'surf'; }
