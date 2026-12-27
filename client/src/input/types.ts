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
}
