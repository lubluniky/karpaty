/** Договор движка. Реализация рядом, в этой папке; остальные берут отсюда только типы. */
import type { Color, DepthTexture, Object3D, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer } from 'three';

export type Quality = 'low' | 'mid' | 'high';

/** Точечный свет. Движок каждый кадр берёт четыре самых заметных. Поля можно менять на ходу. flicker 0–1; больше нуля — это огонь, он греет туман. */
export interface PointLight { pos: Vector3; color: number; intensity: number; range: number; flicker?: number }

/** Настроение: чем залита сцена. Пишет engine/mood, движок применяет каждый кадр. Цвет дымки — shared.uFogLow и uFogHigh. */
export interface Mood {
  sky: Color; ground: Color; ambient: number;
  /** Направление и доля яркости луны — shared.uMoon, их ведёт небо. */
  moon: Color; moonPower: number;
  /** Плотность тумана у земли и везде, на метр; высота, на которой он редеет в e раз. */
  fogLow: number; fogAll: number; fogHeight: number;
  exposure: number;
}

/** Готовый кадр сцены: линейный цвет, половинная точность, яркость бывает больше 1. */
export interface Frame { color: Texture; depth: DepthTexture | null; width: number; height: number; outWidth: number; outHeight: number }
/** Итоговая обработка. Рисует кадр в renderTarget = null, тон и sRGB на ней. */
export interface Post {
  /** Нужна ли глубина сцены. Стоит памяти, поэтому по просьбе. */
  readonly depth?: boolean;
  render(f: Frame, e: Engine, dt: number): void;
  /** Размер кадра сменился: зовётся до render, редко. */
  resize?(f: Frame, e: Engine): void;
  dispose?(): void;
}

export interface Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** Присвоил — закрепил. Чтобы движок снова выбирал сам: auto = true. */
  quality: Quality;
  auto: boolean;
  /** Секунды с начала, стоит, пока страница свёрнута. */
  time: number;
  /** 0 — полдень-сумерки, 1 — глухая ночь. Ставит игра из net.state.world. */
  night: number;
  /** 0–1, туман и осадки. */
  fog: number;
  readonly mood: Mood;
  post: Post | null;
  add(s: System): void;
  remove(s: System): void;
  light(l: PointLight): void;
  unlight(l: PointLight): void;
  /** Тень этого предмета живая, рисуется почти каждый кадр: герои, монстры, двери. Остальное считается неподвижным и лежит в кэше. */
  moving(root: Object3D): void;
  still(root: Object3D): void;
  /** Неподвижное изменилось (дерево упало, стена выросла): перерисовать кэш теней. Можно звать сколько угодно раз за кадр. */
  shadowsChanged(): void;
  /** Собрать шейдеры заранее. start() делает это сам для всей сцены; для того, что появится позже, зови до появления. */
  warm(root?: Object3D): Promise<void>;
  /** Дождаться init всех систем, прогреть шейдеры и пойти. */
  start(): Promise<void>;
  stop(): void;
  /** Один кадр вручную, dt в секундах. */
  frame(dt: number): void;
  dispose(): void;
  /** Видеокарта отобрала контекст: картинки нет, игра идёт. */
  readonly lost: boolean;
  /** Центр внимания: вокруг него тени, LOD и отбор света. Ставит игра, обычно это свой герой. Камерой владеет client/src/game. */
  readonly focus: Vector3;
  /** frame и js — мс, сглажены; calls и tris — весь прошлый кадр вместе с тенью и обработкой. */
  readonly stats: { frame: number; js: number; calls: number; tris: number; dpr: number; programs: number };
}

export interface EngineOptions {
  quality?: Quality | 'auto';
  /** Закрепить плотность пикселей. Без неё движок подбирает сам. */
  dpr?: number;
  /** Контекст не вернулся за 5 секунд: пора перезагрузить страницу. */
  onLost?: () => void;
}

/** init один раз до первого кадра, update каждый кадр в порядке add. В update новых объектов не создавать. */
export interface System { init?(e: Engine): void | Promise<void>; update(dt: number, e: Engine): void; dispose?(): void }
