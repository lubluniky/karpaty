/** Единственная дверь в картинку: поезд, руки, люди, вещи, эффекты. Файла модели ещё нет — предмет пустой, preloadArt называет такие, игра ставит заглушку. */
import { Group, type Camera, type Object3D, type PerspectiveCamera, type Vector3 } from 'three';
import { Actor } from './actor.ts';
import { initAssets, model } from './assets.ts';
import { getFx } from './fx/index.ts';
import type { Kind } from './fx/particles.ts';
import { Hands } from './hands.ts';
import { Train, UNITS } from './train.ts';
import type { ArtOptions, Body, Fx, HandsView, Jacket, MonsterView, PartnerView, PropView, TrainView } from './types.ts';

export type * from './types.ts';
export { model, surfaces, texture } from './assets.ts';
export { surfaceMaterial, type SurfaceOptions, type SurfaceSet } from './surface.ts';
export { createFire, createFlame, getFx } from './fx/index.ts';

let height = 834, size: (() => number) | null = null;
export function initArt(o: ArtOptions): void {
  initAssets(o.renderer, o.base.replace(/\/?$/, '/')); const f = getFx(o.quality); f.setQuality(o.quality); f.attach(o.scene); size = () => o.renderer.domElement.height;
}
const FILES: Record<string, readonly string[]> = { train: UNITS.flat(), hands: ['hands'], partner: ['partner-m', 'partner-f'], mustard: ['partner-m', 'partner-f'], navy: ['partner-m', 'partner-f'], faceless: ['faceless'] };
/** Возвращает то, чего ещё нет в assets/models. Виды: train, hands, mustard, navy, faceless, имена вещей. */
export async function preloadArt(kinds: string[]): Promise<string[]> {
  const ids = kinds.flatMap((k) => FILES[k] ?? [`props/${k}`]), got = await Promise.all(ids.map((i) => model(i).catch((e: unknown) => { console.error(`art: ${i}`, e); return null; }))); return ids.filter((_, i) => !got[i]);
}
const item = (id: string): Object3D => { const g = new Group(); g.name = id; void model(`props/${id}`).then((m) => { if (m) g.add(m.root.clone()); }); return g; };
export const createTrain = (): TrainView => new Train();
export const createHands = (): HandsView => new Hands(item);
/** Чья куртка — цвет, чья фигура — модель; одно от другого не зависит, выбирают игроки. Куртка в модели серая, цвет даём тут. */
const CLOTH: Record<Jacket, number> = { mustard: 0xc08a2a, navy: 0x2b3f63 };
export const createPartner = (jacket: Jacket, body: Body = jacket === 'navy' ? 'm' : 'f'): PartnerView => new Actor(`partner-${body}`, item, { jacket: CLOTH[jacket] });
export const createMonster = (kind: string): MonsterView => new Actor(kind);
export function createProp(kind: string, variant = 0): PropView {
  const root = item(variant ? `${kind}-${variant}` : kind); let shake = 0;
  return {
    root, setLevel(k) { root.traverse((o) => { if (o.name.startsWith('lvl.')) o.visible = Number(o.name.slice(4)) / 100 <= k + 1e-3; }); }, setDamage(k) { root.traverse((o) => { if (o.name.startsWith('whole')) o.visible = k < 0.5; else if (o.name.startsWith('broken')) o.visible = k >= 0.5; }); }, hit() { shake = 1; },
    update(dt) { if (shake <= 0) return; shake = Math.max(0, shake - dt * 4); const c = root.children[0]; if (c) c.rotation.z = Math.sin(shake * 40) * 0.03 * shake; }, dispose() { root.removeFromParent(); root.clear(); },
  };
}
/** Временные вспышки, пока loco не дал свои: что летит, сколько, скорость, размер, жизнь. */
const BURST: Record<string, [Kind, number, number, number, number]> = { chop: ['ember', 0, 0, 0, 0], spark: ['spark', 22, 2.6, 0.8, 0.6], steam: ['smoke', 14, 1.6, 0.7, 0.7], ash: ['smoke', 22, 0.5, 0.6, 1.1], breath: ['smoke', 2, 0.35, 0.18, 0.4] };
export const fx: Fx = {
  burst(kind: string, pos: Vector3, dir?: Vector3) {
    const b = BURST[kind]; if (!b) return; const p = getFx().particles, [k, n, v, size, life] = b;
    for (let i = 0; i < n; i++) p.spawn(k, pos.x, pos.y, pos.z, ((dir?.x ?? 0) + p.rnd() - 0.5) * v, ((dir?.y ?? 0.4) + p.rnd() * 0.6) * v, ((dir?.z ?? 0) + p.rnd() - 0.5) * v, size, life);
  },
};
export function updateArt(dt: number, camera: Camera): void { height = size?.() ?? height; getFx().update(dt, camera as PerspectiveCamera, height); }
