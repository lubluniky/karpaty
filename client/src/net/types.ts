/** Договор сети. Реализация: client.ts. */
import type { Act, Event, Mate, Quest, Self, Train, World } from './proto.gen.ts';
import type { Car, Pose } from './rail.ts';

/**
 * Существо, как его рисовать сейчас: всё уже сглажено. Один и тот же объект всё время, пока оно есть.
 * frame: 0 — мир, 1–3 — паровоз и вагоны. x, y, z, yaw — в своей системе (в мире y — высота над землёй,
 * в вагоне — над рельсом), wx, wy, wz, wyaw — то же место в мире.
 */
export interface NetEntity {
  readonly id: number;
  kind: number; type: number; typeName: string;
  frame: number;
  x: number; y: number; z: number; yaw: number;
  /** Куда смотрит герой: вверх плюс, −π/2…π/2. */
  pitch: number;
  wx: number; wy: number; wz: number; wyaw: number;
  /** Скорость по сглаженному пути в своей системе, м/с: для шага ног. */
  speed: number;
  /** enum Anim. */
  anim: number;
  /** Меняется, когда анимация началась заново, хотя бы и та же: тогда снова зови setState. */
  animSeq: number;
  /** Что на нём действует: 0 ничего, 1–6 способность, 100+n связка пары n, 20–39 ночные события. Бывает у любого существа. */
  fx: number;
  hp: number; hpMax: number; state: number; value: number; target: number; owner: number; r: number;
}
export type Link = 'connecting' | 'open' | 'lost' | 'refused';
export interface ReplicatedState {
  link: Link;
  /** Почему отказали: version и build — страница старая и новая не взялась, reload — уже перезагружается, hero_taken — занято, replaced — открыли в другом месте. */
  reason: string;
  me: number;
  chapter: number;
  /** Куда сервер поставил героя в последний раз и в какой главе: событие place могли не услышать, а место нужно. */
  place: { frame: number; x: number; y: number; z: number; yaw: number; chapter: number } | null;
  entities: Map<number, NetEntity>;
  objects: Map<number, { state: number; hp: number }>;
  world: World;
  /** Героя ведёт сервер: тащат, несут. Своё место бери из entities.get(me), ходьбу выключи; sendMove пока молчит. */
  led: boolean;
  /** Поезд, как его рисовать сейчас: s и v сглажены. */
  train: Train;
  /** Где сейчас мир (нули), паровоз и вагоны: ставь по ним модели и камеру того, кто внутри. */
  frames: Pose[];
  /** self.cool убывает само, между письмами хоста: десятые доли секунды, дробное. */
  self: Self;
  quests: Quest[];
  mates: Mate[];
  types: string[]; items: string[]; recipes: string[];
  /** мс туда и обратно */
  ping: number;
}
/** Поля Act, кроме seq и has: их ставит сеть. */
export type Action = { do: number } & Partial<Pick<Act, 'id' | 'obj' | 'item' | 'n' | 'at' | 'yaw' | 'key'>>;
export interface Net {
  readonly state: ReplicatedState;
  /** hero — место и куртка (0 горчичная, 1 синяя), fig — фигура (0 мужская, 1 женская), не сказано — как hero. У напарника она в state.mates. */
  connect(hello: { name: string; hero: number; fig?: number }): void;
  /** Войти к серверу заново по этому же ключу: он снова пришлёт всё, и место тоже. */
  renew?(): void;
  /** Раз в кадр, до отрисовки: сглаживает чужих. */
  update(now: number): void;
  /** Путь и вагоны (data/train.json, frames) — без них поезд стоит в нуле. ground — высота земли, wy считается от неё. */
  setWorld(rail: ArrayLike<number>, cars: Car[], ground: (x: number, z: number) => number): void;
  /**
   * Каждый кадр; уходит 20 раз в секунду и только если изменилось. Координаты в системе frame. Сел или спрыгнул — просто
   * другой frame и место в нём (rail.ts: toWorld, toLocal). Не поверил — сервер пришлёт place.
   */
  sendMove(frame: number, x: number, y: number, z: number, yaw: number, pitch: number, anim: number): void;
  act(a: Action): void;
  on(what: 'event', f: (e: Event) => void): () => void;
  on(what: 'spawn' | 'vanish', f: (e: NetEntity) => void): () => void;
  on(what: 'object', f: (i: number, state: number, hp: number) => void): () => void;
  /** Сервер переставил героя: возрождение, бросок, отказ в ходе. */
  on(what: 'place', f: (frame: number, x: number, y: number, z: number, yaw: number) => void): () => void;
  on(what: 'chapter' | 'self' | 'quests' | 'world' | 'mates' | 'link', f: () => void): () => void;
  on(what: 'note', f: (topic: string, value: unknown) => void): () => void;
}
