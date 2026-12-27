/** Общие униформы: одни и те же объекты во всех шейдерах. Пишет движок и игра, читают все. */
import { Color, Vector3, Vector4 } from 'three';

export const shared = {
  /** секунды; стоит, пока страница свёрнута */
  uTime: { value: 0 },
  /** x, y — куда дует (по x и z мира), z — сила 0–1 */
  uWind: { value: new Vector3(0.8, 0.6, 0.35) },
  /** 0 сумерки, 1 глухая ночь */
  uNight: { value: 1 },
  /** ближайший огонь: xyz и радиус света; w = 0 — огня нет */
  uFire: { value: new Vector4(0, -999, 0, 0) },
  /** кто приминает траву: xyz и радиус, w = 0 — пусто */
  uWalkers: { value: Array.from({ length: 6 }, () => new Vector4(0, -999, 0, 0)) },
  /** цвет дымки у земли и вверху, их ставит настроение главы */
  uFogLow: { value: new Color('#1b4340') },
  uFogHigh: { value: new Color('#0b1f22') },
};
