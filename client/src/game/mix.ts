/** Модели montage приходят по одной. Чего ещё нет, вместо того болванка нужного размера: игра видна всегда. */
import { Object3D } from 'three';
import type { Art, PropView, TrainView } from './art.ts';
import { stubArt, stubItems } from './stubs/art.ts';

const UNITS = [['loco-cab', 'loco-ext'], ['wagon', 'wagon-ext'], ['wagon-shop', 'wagon-shop-ext']] as const;
/** Имена существ у правил и имена моделей. */
const NAMES: Record<string, string> = { passenger: 'faceless' };
/** Без модели нарочно: на что смотрят, рассвет, а табличка и громкоговоритель уже есть в самой платформе. Ни файла, ни болванки. */
export const BARE: ReadonlySet<string> = new Set(['look', 'look5', 'dawn', 'sign', 'speaker']);
const nothing = (): PropView => ({ root: new Object3D(), setLevel() {}, setDamage() {}, hit() {}, update() {}, dispose() {} });
/** missing — ответ preloadArt: имена файлов, которых нет. */
export function mixArt(real: Art, missing: ReadonlySet<string>): Art {
  const has = (id: string): boolean => !missing.has(id), people = ![...missing].some((id) => id.startsWith('partner'));
  stubItems.make = (id) => (has(`props/${id}`) ? real.createProp(id).root : null);
  return {
    ...real, real: has,
    createTrain: () => (UNITS.every((u) => u.every(has)) ? real.createTrain() : new MixTrain(real.createTrain(), stubArt.createTrain(), has)),
    createHands: (j) => (has('hands') ? real : stubArt).createHands(j),
    createHeld: has('hands') ? real.createHeld : undefined,
    createPartner: (j, body) => (people ? real : stubArt).createPartner(j, body),
    createMonster: (k) => { const n = NAMES[k] ?? k; return (has(n) ? real : stubArt).createMonster(n); },
    createProp: (k, v) => (BARE.has(k) ? nothing() : (has(`props/${k}`) ? real : stubArt).createProp(k, v)),
  };
}

/** Внутренность и кузов — разные файлы: приехал один, вместо второго остаётся болванка. */
class MixTrain implements TrainView {
  readonly units: Object3D[];
  constructor(private readonly a: TrainView, private readonly b: TrainView, has: (id: string) => boolean) {
    this.units = UNITS.map(([inner, outer], i) => {
      const g = new Object3D(), old = b.units[i]!; g.add(a.units[i]!, old);
      old.getObjectByName('inner')!.visible = !has(inner); old.getObjectByName('outer')!.visible = !has(outer); return g;
    });
  }
  setLamp(u: number, i: number, k: number): void { this.a.setLamp(u, i, k); this.b.setLamp(u, i, k); }
  setFire(k: number): void { this.a.setFire(k); this.b.setFire(k); }
  setHeadlight(k: number): void { this.a.setHeadlight(k); this.b.setHeadlight(k); }
  setDoor(u: number, id: string, k: number): void { this.a.setDoor(u, id, k); this.b.setDoor(u, id, k); }
  gauge(n: string, k: number): void { this.a.gauge(n, k); }
  lever(n: string, k: number): void { this.a.lever?.(n, k); this.b.lever?.(n, k); }
  setFill(w: 'wood' | 'coal', k: number): void { this.a.setFill?.(w, k); }
  setSpeed(v: number): void { this.a.setSpeed(v); this.b.setSpeed(v); }
  update(dt: number): void { this.a.update(dt); this.b.update(dt); }
  dispose(): void { this.a.dispose(); this.b.dispose(); }
}
