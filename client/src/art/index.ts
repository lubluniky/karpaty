/** Единственная дверь в картинку: поезд, руки, люди, вещи, эффекты. Файла модели ещё нет — предмет пустой, preloadArt называет такие, игра ставит заглушку. */
import { Group, Vector3, type BufferGeometry, type Camera, type Mesh, type Object3D, type PerspectiveCamera } from 'three';
import { Actor, type Words } from './actor.ts';
import { initAssets, model, rest as sleep, type ModelInfo, type Move } from './assets.ts';
export { arrived } from './assets.ts';
import { controllerPose, switchmanPose } from './controller.ts';
import { Empty } from './empty.ts';
import { getFx, makeBurst } from './fx/index.ts';
import { Hands, iron } from './hands.ts';
import { Kerf } from './kerf.ts';
import { Mavka } from './mavka.ts';
import { Loner } from './loner.ts';
import { near } from './near.ts';
import { createTag } from './tag.ts';
import { lying } from './lying.ts';
import { Glint } from './glint.ts';
import { Train, UNITS } from './train.ts';
import { viraPose } from './vira.ts';
import { PERSON } from './fit.ts';
import { doubleModel, humanModel, inCast } from './who.ts';
import type { ArtOptions, Fx, HandsView, Jacket, Look, MavkaView, MonsterView, PartnerView, PropView, TrainView } from './types.ts';

export type * from './types.ts';
export { model, surfaces, texture } from './assets.ts';
export { emptyBreath } from './empty.ts';
export { surfaceMaterial, type SurfaceOptions, type SurfaceSet } from './surface.ts';
export { createFire, createFlame, getFx } from './fx/index.ts';

let height = 834, size: (() => number) | null = null, opts: ArtOptions | null = null, level = '';
export function initArt(o: ArtOptions): void {
  initAssets(o.renderer, o.base.replace(/\/?$/, '/')); const f = getFx(o.quality); opts = o; f.attach(o.scene); size = () => o.renderer.domElement.height;
}
const FILES: Record<string, readonly string[]> = { train: UNITS.flat(), hands: ['hands'], partner: ['partner-m', 'partner-f'], mustard: ['partner-m', 'partner-f'], navy: ['partner-m', 'partner-f'], mavka: ['mavka-m', 'mavka-f', 'partner-m', 'partner-f'], faceless: ['faceless', 'faceless-1', 'faceless-2', 'faceless-3'], controller: ['kontroler'], switchman: ['strilochnyk'], vira: ['vira-k'], loner: ['loner', 'faceless', 'props/half'], deadtrain: ['loco-dead', 'wagon-dead'], handset: ['props/handset_rest'] };
/** Вещь в мире — не та же модель, что в руке: трубка на рычаге лежит. */
const LIES: Record<string, string | undefined> = { handset: 'handset_rest' };
/** Возвращает то, чего ещё нет в assets/models. Виды: train, hands, mustard, navy, faceless, имена вещей. */
export async function preloadArt(kinds: string[], /** сколько файлов уже готово, для полосы загрузки */ step?: (done: number, all: number) => void): Promise<string[]> {
  let done = 0;
  const ids = kinds.flatMap((k) => FILES[k] ?? [`props/${k}`]), got = await Promise.all(ids.map((i) => model(i).catch((e: unknown) => { console.error(`art: ${i}`, e); return null; }).finally(() => step?.(++done, ids.length)))); return ids.filter((_, i) => !got[i]);
}
const item = (id: string, then?: (o: Object3D, mv: Record<string, Move>, info: ModelInfo) => void): Object3D => { const g = new Group(); g.name = id; void model(`props/${id}`).then((m) => { if (m) { const o = m.root.clone(); g.add(o); then?.(o, m.info.mv ?? {}, m.info); } }); return g; };
/** Та же вещь, что покажут руки: материал для света у самых глаз собирается при загрузке, а не в первом кадре. */
export const createHeld = (id: string): Object3D => id === 'iron' ? iron() : item(id, (o) => { near(o); o.traverse((n) => { n.castShadow = false; }); });
let train: Train | null = null;
export const createTrain = (): TrainView => train = new Train();
/** Чья куртка — цвет, чья фигура — модель; одно от другого не зависит, выбирают игроки. Куртка в модели серая, цвет даём тут. */
const CLOTH: Record<Jacket, number> = { mustard: 0xc08a2a, navy: 0x2b3f63 };
/** Рукава того же цвета, что своя куртка. */
export const createHands = (jacket?: Jacket): HandsView => new Hands(item, jacket && { jacket: CLOTH[jacket] });
/** Цвет места: у прежних фигур это вся куртка, у попутчика нашивка на рукаве. */
const paint = (jacket: Jacket): Record<string, number> => ({ jacket: CLOTH[jacket], badge: CLOTH[jacket] });
export const createPartner = (jacket: Jacket, look?: Look): PartnerView => new Actor(humanModel(jacket, look), item, paint(jacket));
/** Та же фигура, куртка, вещь и свет, что у createPartner, и рассыпание, как у чудовищ. Карты и клипы берёт у напарника, поэтому стоит только своей сетки. */
export const createMavka = (jacket: Jacket, look?: Look): MavkaView => new Mavka(doubleModel(jacket, look), item, paint(jacket));
export { loadPeople } from './who.ts';
/** Имена существ у правил и файлы моделей. */
const POSES: Record<string, Words> = { controller: controllerPose, switchman: switchmanPose, vira: viraPose };
const WHO: Record<string, string> = { passenger: 'faceless', controller: 'kontroler', switchman: 'strilochnyk', vira: 'vira-k' };
export const createMonster = (kind: string): MonsterView => kind === 'deadtrain' ? new Empty() : kind === 'loner' ? new Loner(item) : new Actor(WHO[kind] ?? kind, undefined, undefined, POSES[kind]);
/** Вещи, которыми сервер ведёт через State, а не Value (data/STATE.md): ход 0–1, какая картина (узлы st.N) видна, whole или broken. Для них у вещи есть setState, и setLevel игра не зовёт. */
type Show = (state: number) => [move: number, pic: number, hurt?: number, /** подвижной части ещё нет */ bare?: boolean];
const swing: Show = (s) => [(s & 255) === 1 ? 1 : 0, 0];
const SHOWS: Record<string, Show | undefined> = {
  winch: (s) => [(s >> 8) / 100, 0, 0, (s & 1) === 0], gate: (s) => [(s >> 8) / 100, 0], // рукоять крутится с ходом, а до починки её нет; полотно идёт вверх
  lever: (s) => [(s & 255) === 1 ? (s >> 8) / 100 : 1, 0, (s & 255) === 2 ? 1 : 0], pointer: swing, repeater: swing, // рычаг: на прямом рукоять дожата, в тупике её тянут от нуля, заперто — защёлка упала (broken)
  mirror: (s) => [0, s], ticket_wall: (s) => [Math.min(1, (s & 255) / 40), 0, s >> 8 & 1], // стена: сорок мест (fill в json), бит 256 меняет whole на broken
  handset: (s) => [1, 0, s & 1], // трубка: 1 — снята, на рычаге пусто
};
/** Ряд одинаковых вещей одной сеткой (json fill: сетка → сколько их): порядок в uv1.x, setLevel показывает первые. */
const fill = (o: Object3D, info: ModelInfo, out: { g: BufferGeometry; n: number; all: number }[]): void => {
  for (const [name, n] of Object.entries((info.fill ?? {}) as Record<string, number>)) o.traverse((q) => { if (q.name !== name) return; q.traverse((x) => { const m = x as Mesh; if (!m.isMesh) return;
    const g = m.geometry = m.geometry.clone(), i = g.index!, u = g.attributes.uv1!, t = Array.from({ length: i.count / 3 }, (_, k) => k).sort((a, b) => u.getX(i.getX(a * 3)) - u.getX(i.getX(b * 3)));
    g.setIndex(t.flatMap((k) => [i.getX(k * 3), i.getX(k * 3 + 1), i.getX(k * 3 + 2)])); out.push({ g, n, all: i.count }); }); });
};
/** setLevel: куча тает (узлы lvl.NN), а у предметов с подвижным (семафор, стрелка, ворота, хобот, лебёдка) ходят части mv.*: 0 — как стоит, 1 — до конца. */
export function createProp(kind: string, variant = 0): PropView {
  const show = SHOWS[kind]; let shake = 0, level = 1, moved = 0, hurt = 0, goal = 0, pic = 0, seen = -1, bare = false; const parts: { o: Object3D; m: Move; p: Vector3 }[] = [], fills: { g: BufferGeometry; n: number; all: number }[] = [];
  // Модель приезжает позже вызова: что велели до неё, применяем, когда приехала.
  const apply = (): void => {
    kerf?.set(level, hurt >= 0.5);
    root.traverse((o) => { if (o.name.startsWith('lvl.')) o.visible = Number(o.name.slice(4)) / 100 <= level + 1e-3; else if (o.name.startsWith('st.')) o.visible = Number(o.name.slice(3)) === pic; else if (o.name.startsWith('whole') || o.name === 'handset' && show) o.visible = hurt < 0.5; else if (o.name.startsWith('broken')) o.visible = hurt >= 0.5; else if (o.name.startsWith('glow.red')) o.visible = moved < 0.5; else if (o.name.startsWith('glow.green')) o.visible = moved >= 0.5; });
    for (const { g, n, all } of fills) g.setDrawRange(0, Math.min(n, Math.round(level * n)) * all / n);
    for (const { o, m, p } of parts) { o.visible = !bare; if (m.axis) o.rotation[m.axis] = (m.from ?? 0) + ((m.to ?? 1) - (m.from ?? 0)) * moved; if (m.slide) o.position.set(p.x + m.slide[0] * moved, p.y + m.slide[1] * moved, p.z + m.slide[2] * moved); }
  };
  let kerf: Kerf | null = null;
  let glint: Glint | null = null;
  const root = item(variant ? `${kind}-${variant}` : LIES[kind] ?? kind, (o, mv, info) => { if (kind === 'place1') o.add(createTag(0.568, 0.117)); if (kind.startsWith('ticket')) lying(o); if (kind === 'crank_broken') glint = new Glint(o, [0, 0.02, 0.1]); kerf?.dress(o); fill(o, info, fills); o.traverse((n) => { const m = n.name.startsWith('mv.') ? mv[n.name.slice(3)] : undefined; if (m) parts.push({ o: n, m, p: n.position.clone() }); }); apply(); });
  if (kind === 'fallen_tree') { level = 0; kerf = new Kerf(root as Group, (k, at, dir) => fx.burst(k, at, dir)); }
  return {
    root, setLevel(k) { level = moved = k; apply(); }, setDamage(k) { hurt = k; apply(); }, hit() { shake = 1; },
    ...(show && { setState(state: number) { if (state === seen) return; const first = seen < 0; seen = state; [goal, pic, hurt = 0, bare = false] = show(state); level = goal; if (first) moved = goal; apply(); } }),
    update(dt) { kerf?.update(dt); glint?.update(dt, root.rotation.x < 0); /* наклонён — торчит из щебня: game/beings.ts */ if (show && moved !== goal) { const d = goal - moved; moved = Math.abs(d) < 1e-3 ? goal : moved + d * Math.min(1, dt * 9); apply(); } if (shake <= 0) return; shake = Math.max(0, shake - dt * 4); const c = root.children[0]; if (c) c.rotation.z = Math.sin(shake * 40) * 0.03 * shake; }, dispose() { glint?.dispose(); root.removeFromParent(); root.clear(); },
  };
}
/** Вспышки: chop, spark, steam, splinter, glass, breath, dust, snow, rust, ash. Точка в настоящих координатах. */
let blast: Fx['burst'] | null = null;
export const fx: Fx = { burst(kind, pos, dir) { (blast ??= makeBurst(getFx()))(kind, pos, dir); } };
const eye = new Vector3();
export function updateArt(dt: number, camera: Camera): void { train?.view(camera.getWorldPosition(eye)); height = size?.() ?? height; if (opts && opts.quality !== level) getFx().setQuality(opts.quality), level = opts.quality; getFx().update(dt, camera as PerspectiveCamera, height); }
const files = (k: string): readonly string[] => FILES[k] ?? FILES[WHO[k] ?? ''] ?? [`props/${k}`];
/** gone — кто и что ушло с прошлой главой, need — кто нужен этой. Поезд и руки нужны всегда, из людей — только те, кто в игре (loadPeople). */
export function rest(gone: readonly string[], need: readonly string[]): void {
  const off = gone.flatMap(files), on = new Set(['train', 'hands', ...need.filter((k) => k !== 'mavka')].flatMap(files)); sleep((id) => !on.has(id) && !inCast(id) && (PERSON.test(id) || off.some((f) => id === f || id.startsWith(`${f}-`))));
}
