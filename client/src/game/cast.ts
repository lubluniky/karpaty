/** Репетиция: всё, что выйдет на сцену после загрузки, один раз проходит перед видеокартой ещё под экраном загрузки.
 *  Иначе первый безбилетник, щит на окне или топор в руке останавливают кадр: собирается шейдер, заливаются картинки. */
import { Group, type Object3D } from 'three';
import type { Engine } from '../engine/types.ts';
import type { Art, PropView } from './art.ts';
import { BUILDS, ITEMS, MONSTERS, PROPS } from './data.ts';
import type { Game } from './game.ts';
import { BARE } from './mix.ts';

/** Безбилетников в лесу бывает до десяти разом. */
const CROWD = 10;
const upto = (d: Record<string, { chapter?: number }>, n: number): string[] => Object.keys(d).filter((k) => (d[k]!.chapter ?? 1) <= n);
let shown = 0;

/** Дождаться мира, показать видеокарте всю труппу главы n, снять отражения вагонов и пойти. Второй раз — только новое. */
export async function rehearse(e: Engine, g: Game, art: Art, n: number): Promise<void> {
  const stage = new Group(), props: PropView[] = [], held: Object3D[] = [], first = shown === 0;
  if (n > shown) {
    const kinds = new Set([...upto(PROPS, n).filter((k) => !BARE.has(k)), ...Object.keys(ITEMS), ...Object.keys(BUILDS).filter((k) => !BUILDS[k]!.fixed && ((BUILDS[k] as { chapter?: number }).chapter ?? 1) <= n)]);
    for (const k of kinds) { const v = art.createProp(k); props.push(v); stage.add(v.root); }
    // В руке у вещи свой шейдер: свет у самых глаз мягче.
    for (const k of Object.keys(ITEMS)) { if (art.createHeld) stage.add(art.createHeld(k)); else { const v = art.createProp(k); props.push(v); e.hold(v.root); held.push(v.root); } }
    g.beings.warm('passenger', CROWD); for (const k of upto(MONSTERS as unknown as Record<string, { chapter?: number }>, n)) g.beings.warm(k, 1);
    g.beings.warmMates(); g.beings.stage(stage); g.roll.stage(stage);
    shown = n;
  }
  e.world.add(stage);
  await e.start(() => {
    stage.removeFromParent(); stage.clear(); for (const o of held) e.drop(o); for (const v of props) v.dispose();
    if (first) g.roll.shoot();
  });
}
