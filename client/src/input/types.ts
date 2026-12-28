/** Договор управления: одно и то же для касаний, клавиатуры и геймпада. */
export interface Intents {
  /** Движение относительно камеры, длина до 1. */
  moveX: number; moveY: number;
  /** Поворот камеры за кадр, радианы. */
  lookX: number; lookY: number;
  sprint: boolean; dodge: boolean;
  /** Умная кнопка: что она сделает, решает игра по тому, что рядом. */
  use: boolean;
  attack: boolean;
  /** Присел: держат кнопку или переключили, уже готовое состояние. */
  crouch: boolean;
  /** Фонарь: одно нажатие, true один кадр. */
  light: boolean;
  /** Вещь попутчика: одно нажатие, true один кадр. */
  ability: boolean;
}
export interface Input {
  readonly intents: Intents;
  /** Раз в кадр до игры: складывает касания, клавиши и геймпад в intents. */
  update(dt: number): void;
  /** Открыто окно: всё в ноль. */
  enabled: boolean;
  look: number;
  /** 0–1: прицел на цели. Обзор пальцем и стиком становится мягче, мышь не трогаем. Ставит игра. */
  aim: number;
  /** Кнопки и джойстик меняются сторонами. */
  leftHanded: boolean;
  readonly kind: 'touch' | 'keys' | 'pad';
  dispose(): void;
}
export type CreateInput = (surface: HTMLElement) => Input;
