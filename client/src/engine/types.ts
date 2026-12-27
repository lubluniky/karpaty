/** Договор движка. Реализация рядом, в этой папке; остальные берут отсюда только типы. */
import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';

export type Quality = 'low' | 'mid' | 'high';

/** Точечный свет. Движок каждый кадр берёт четыре самых заметных. */
export interface PointLight { pos: Vector3; color: number; intensity: number; range: number; flicker?: number }

export interface Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  quality: Quality;
  /** Секунды с начала, стоит, пока страница свёрнута. */
  time: number;
  /** 0 — полдень-сумерки, 1 — глухая ночь. Ставит игра из net.state.world. */
  night: number;
  /** 0–1, туман и осадки. */
  fog: number;
  add(s: System): void;
  remove(s: System): void;
  light(l: PointLight): void;
  unlight(l: PointLight): void;
  /** Центр внимания: вокруг него тени, LOD и отбор света. Ставит игра, обычно это свой герой. Камерой владеет client/src/game. */
  readonly focus: Vector3;
  readonly stats: { frame: number; js: number; calls: number; tris: number; dpr: number };
}

/** init один раз до первого кадра, update каждый кадр. В update новых объектов не создавать. */
export interface System { init?(e: Engine): void | Promise<void>; update(dt: number, e: Engine): void; dispose?(): void }
