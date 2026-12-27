/** Договор сети. Реализация: client.ts. */
import type { Act, Event, Mate, Quest, Self, World } from './proto.gen.ts';

/** Существо, как его рисовать сейчас: x, z, lift, yaw уже сглажены. Один и тот же объект всё время, пока оно есть. */
export interface NetEntity {
  readonly id: number;
  kind: number; type: number; typeName: string;
  x: number; z: number; lift: number; yaw: number;
  /** Скорость по сглаженному пути, м/с: для шага ног. */
  speed: number;
  anim: number;
  /** Растёт, когда та же анимация начата заново. */
  hp: number; hpMax: number; state: number; value: number; target: number; owner: number; r: number;
}
export type Link = 'connecting' | 'open' | 'lost' | 'refused';
export interface ReplicatedState {
  link: Link;
  /** Почему отказали: версия, занято. */
  reason: string;
  me: number;
  chapter: number;
  entities: Map<number, NetEntity>;
  objects: Map<number, { state: number; hp: number }>;
  world: World;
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
  connect(hello: { name: string; hero: number }): void;
  /** Раз в кадр, до отрисовки: сглаживает чужих. */
  update(now: number): void;
  /** Каждый кадр; уходит 20 раз в секунду и только если изменилось. */
  sendMove(x: number, z: number, yaw: number, anim: number, lift?: number): void;
  act(a: Action): void;
  on(what: 'event', f: (e: Event) => void): () => void;
  on(what: 'spawn' | 'vanish', f: (e: NetEntity) => void): () => void;
  on(what: 'object', f: (i: number, state: number, hp: number) => void): () => void;
  /** Сервер переставил героя: возрождение, бросок, отказ в ходе. */
  on(what: 'place', f: (x: number, z: number, yaw: number) => void): () => void;
  on(what: 'chapter' | 'self' | 'quests' | 'world' | 'mates' | 'link', f: () => void): () => void;
  on(what: 'note', f: (topic: string, value: unknown) => void): () => void;
}
