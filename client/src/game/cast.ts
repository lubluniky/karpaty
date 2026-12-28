/** Репетиция: всё, что выйдет на сцену после загрузки, один раз проходит перед видеокартой ещё под экраном загрузки.
 *  Иначе первый безбилетник, щит на окне или топор в руке останавливают кадр: собирается шейдер, заливаются картинки. */
import { Group, type Object3D } from 'three';
import { near } from '../art/near.ts';
import type { Engine } from '../engine/types.ts';
import type { Art, PropView } from './art.ts';
import { BUILDS, ITEMS, MONSTERS, PROPS } from './data.ts';
import type { Game } from './game.ts';
import { paper } from './hands.ts';
import { BARE } from './mix.ts';
import { troupe } from './troupe.ts';

/** Безбилетников в лесу бывает до десяти разом. */
const CROWD = 10;
/** Сколько ждать модели под экраном загрузки, мс. */
const LATE = 10e3;
/** Двойник: им и напарником занят game/people.ts. */
const TWIN = 'mavka';
/** Кто уже показан видеокарте и ещё лежит на ней. */
let on: ReadonlySet<string> = new Set(), last = 0;

/** Дождаться мира, показать видеокарте всю труппу главы n, снять отражения вагонов и пойти. Второй раз — только новое; ушедших с прошлой главой снимаем с видеокарты. */
export async function rehearse(e: Engine, g: Game, art: Art, n: number): Promise<void> {
  const stage = new Group(), props: PropView[] = [], held: Object3D[] = [], flown: Object3D[] = [], first = last === 0; let rest = (): void => undefined, late = false, gifts: (() => Object3D[]) | undefined;
  if (n !== last) {
    const things = troupe(PROPS, n).filter((k) => !BARE.has(k)), beings = troupe(MONSTERS as unknown as Record<string, { chapter?: number }>, n), items = Object.keys(ITEMS), built = Object.keys(BUILDS).filter((k) => !BUILDS[k]!.fixed && ((BUILDS[k] as { chapter?: number }).chapter ?? 1) <= n);
    const need = new Set([...things, ...items, ...built, ...beings]), gone = [...on].filter((k) => !need.has(k)), fresh = (k: string): boolean => !on.has(k);
    rest = (): void => { g.beings.flush(); if (gone.length) art.rest?.(gone, [...need]); }; rest();
    for (const k of new Set([...things, ...items, ...built])) if (fresh(k)) { const v = art.createProp(k); props.push(v); stage.add(v.root); }
    if (first) {
      for (const k of items) { const v = art.createProp(k); props.push(v); flown.push(v.root); stage.add(v.root); }
      if (art.createHeld) held.push(art.createHeld('iron')); for (const k of items) { if (art.createHeld) held.push(art.createHeld(k)); else { const v = art.createProp(k); props.push(v); held.push(v.root); } }
    }
    // Существа поздних глав приезжают только к своей главе; без модели репетировать нечего.
    late = await Promise.race([art.preloadArt(beings.filter((k) => k !== 'passenger' && k !== TWIN && fresh(k))).then(() => false), new Promise<boolean>((ok) => setTimeout(ok, LATE, true))]);
    g.beings.warm('passenger', CROWD); for (const k of beings) if (k !== TWIN) g.beings.warm(k, 1); g.beings.people.scene(beings.includes(TWIN));
    g.beings.stage(stage, new Set(Object.keys(MONSTERS).filter((k) => !need.has(k)))); g.roll.stage(stage); gifts = (g as { ability?: { stage(to: Group): () => Object3D[] } }).ability?.stage(stage); stage.add(g.bench.pile());
    on = need; last = n;
  }
  // Люди и чудища новой главы ещё едут: без них репетиция прошла бы впустую. Застрял файл — через десять секунд начинаем без него.
  if (art.arrived && !await art.arrived(late ? 0 : LATE)) console.warn('репетиция: не все модели приехали, начинаю без них');
  // Модели скачаны, но на места встают в следующий миг. В руке у вещи свой шейдер: угол 50° и мягкий свет у самых глаз.
  await new Promise((ok) => setTimeout(ok)); g.hands.hold(); if (gifts) held.push(...gifts()); for (const o of held) { e.hold(o); if (o.name.startsWith('ticket')) o.traverse(paper); }
  for (const o of flown) near(o); // летит с полки в кулак (carry.ts): свет уже как у глаз, а угол ещё общий — это третий шейдер вещи
  e.world.add(stage);
  await e.start(() => {
    stage.removeFromParent(); stage.clear(); for (const o of held) e.drop(o); for (const v of props) v.dispose();
    if (first) g.roll.shoot();
  });
  await g.beings.people.go(); // кого уже выбрали, те выходят вместе с миром; остальных он прогреет, когда выберут
  rest(); // пока шла репетиция, сервер мог убрать последние вещи прошлой главы: их ещё рисовали
}
