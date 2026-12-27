/** Дверь эффектов. Один Fx на игру: fx.attach(scene), огни через createFire/createFlame, раз в кадр fx.update. */
import { Fx, type FxQuality } from './system.ts';
import type { FireView, FlameKind } from './fire.ts';

export { Fx, type FxQuality } from './system.ts';
export type { FireView, FireLight, FlameKind } from './fire.ts';
export { noise3 } from './noise.ts';
export { createFurnace, type FurnaceView } from './furnace.ts';
export { makeBurst, type BurstKind } from './burst.ts';
export { Steam } from './steam.ts';

let shared: Fx | undefined;
export const getFx = (q?: FxQuality): Fx => (shared ??= new Fx(q));
export const createFire = (level: 0 | 1 | 2 | 3 = 2): FireView => getFx().fire(level);
export const createFlame = (kind: FlameKind): FireView => getFx().flame(kind);
