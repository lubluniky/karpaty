/** Договор мира. Формат файлов: docs/world.md. */
import type { System } from '../engine/types.ts';
import type { Air } from './air/index.ts';
import type { Place } from './biome/index.ts';
import type { Sky } from './sky/index.ts';
import type { WeatherSystem } from './weather/index.ts';
import type { Point, RailPose, WorldData } from './data.ts';

export interface World extends System {
  readonly data: WorldData;
  /** Небо и погода уже внутри мира: отдельно в движок их не добавлять. */
  readonly sky: Sky;
  readonly weather: WeatherSystem;
  /** Туман, лучи, дым. Своему Post отдай его: createPost({ air: world.air }); дым паровоза — world.air.plumes. */
  readonly air: Air;
  /** Место главы: где мы под крышей и как здесь звучит. null — файла data/biomes нет. */
  readonly biome: Place | null;
  /** Высота земли в метрах, без обращения к картинке. */
  height(x: number, z: number): number;
  /** Глубина воды, 0 на суше. */
  water(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  /** Сдвиг героя с учётом стволов, камней, воды и построек; пишет в out. y — высота подошв, без неё считаем, что стоит на земле. */
  slide(x: number, z: number, dx: number, dz: number, r: number, out: { x: number; z: number }, y?: number): void;
  /** Ворота и другие преграды, которые закрывает и открывает сервер. key — одна на вид вещи; hx вдоль, hz поперёк. */
  bar(key: number, x: number, z: number, yaw: number, hx: number, hz: number, shut: boolean): void;
  /** На чём стоят ноги: пол постройки не выше 0.45 м над y или земля. */
  floor(x: number, z: number, y: number): number;
  /** Номер предмета из файла мира, до края которого не дальше r, или -1. Срубленное и обобранное не считается. */
  nearestObject(x: number, z: number, r: number): number;
  objectType(i: number): string;
  objectPos(i: number, out: { x: number; y: number; z: number }): void;
  /** Состояние с сервера: 0 как было, 1 срублено, 2 обобрано. */
  setObject(i: number, state: number, hp: number): void;
  /** Удар: дерево вздрагивает. dx, dz — куда ударили. */
  hit(i: number, dx?: number, dz?: number): void;
  /** Вещь с сервера, у которой есть часть в пути: рычаг lever ведёт остряки стрелки points; signal — семафор у стоянки, 1 — путь открыт. Можно звать каждый кадр. */
  prop(type: string, state: number): void;
  /** Только что срубленная ель: в out её направление (x, z) и подъём земли по ходу (y), ответ — длина, м; 0 — не падает. О землю бьёт через FELL = 1,5 с. */
  fall?(i: number, out: { x: number; y: number; z: number }): number;
  /** Предмет такого типа рисует кто-то другой: лес его прячет, стволом он остаётся. */
  hide?(type: string, on?: boolean): void;
  point(name: string): Point | undefined;
  /** Длина пути, м. */
  readonly length: number;
  /** Место на рельсах в s метрах от начала: x, z оси, y головки рельса, yaw по ходу. */
  railAt(s: number, out: RailPose): RailPose;
  nearestS(x: number, z: number): number;
}
export type LoadWorld = (chapter: number) => Promise<World>;
