/** Договор мира. Формат файлов: docs/world.md. */
import type { System } from '../engine/types.ts';

export interface World extends System {
  /** Высота земли в метрах, без обращения к картинке. */
  height(x: number, z: number): number;
  /** Глубина воды, 0 на суше. */
  water(x: number, z: number): number;
  walkable(x: number, z: number): boolean;
  /** Сдвиг героя с учётом стволов, камней и воды; пишет в out. */
  slide(x: number, z: number, dx: number, dz: number, r: number, out: { x: number; z: number }): void;
  /** Номер предмета из файла мира, до которого можно дотянуться, или -1. */
  nearestObject(x: number, z: number, r: number): number;
  objectType(i: number): string;
  objectPos(i: number, out: { x: number; y: number; z: number }): void;
  /** Состояние с сервера: 0 как было, 1 срублено. */
  setObject(i: number, state: number, hp: number): void;
  point(name: string): { x: number; z: number; yaw: number; r: number } | undefined;
}
export type LoadWorld = (chapter: number) => Promise<World>;
