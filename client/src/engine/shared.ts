/** Общие униформы: одни и те же объекты во всех шейдерах. Пишет движок и игра, читают все. */
import { Color, Vector3, Vector4 } from 'three';

export const BEAMS = 3;

export const shared = {
  /** секунды; стоит, пока страница свёрнута */
  uTime: { value: 0 },
  /** x, y — куда дует (по x и z мира), z — сила 0–1 */
  uWind: { value: new Vector3(0.8, 0.6, 0.35) },
  /** 0 сумерки, 1 глухая ночь */
  uNight: { value: 1 },
  /** ближайший огонь: xyz и радиус света; w = 0 — огня нет. Пишет движок по engine.light с flicker > 0 */
  uFire: { value: new Vector4(0, -999, 0, 0) },
  /** Лучи: 0 — свет с тенью (мой фонарь, в кабине прожектор), 1 — прожектор паровоза, 2 — фонарь напарника. Пишет движок по engine.light вида 'spot'; читают туман, частицы и стекло.
   *  uBeamPos: место и дальность, 0 — луча нет. uBeamDir: направление и косинус края. uBeamColor: линейный цвет × сила и косинус яркой середины */
  uBeamPos: { value: Array.from({ length: BEAMS }, () => new Vector4(0, -999, 0, 0)) },
  uBeamDir: { value: Array.from({ length: BEAMS }, () => new Vector4(0, 0, 1, 0.9)) },
  uBeamColor: { value: Array.from({ length: BEAMS }, () => new Vector4(0, 0, 0, 0.95)) },
  /** яркость запечённого света: x лампы, y улица и луна, z огонь топки. Карта на uv2: R лампы, G улица, B огонь, A затенение */
  uBake: { value: new Vector3(1, 1, 1) },
  /** кто приминает траву: xyz и радиус, w = 0 — пусто */
  uWalkers: { value: Array.from({ length: 6 }, () => new Vector4(0, -999, 0, 0)) },
  /** цвет дымки у земли и вверху, их ставит настроение главы */
  uFogLow: { value: new Color('#1c242b') },
  uFogHigh: { value: new Color('#090c10') },
  /** xyz — единичное направление НА луну, w — яркость 0–1 с учётом облаков. Пишет небо, движок светит и кладёт тени отсюда. Двигай медленно: поворот перерисовывает кэш теней */
  uMoon: { value: new Vector4(-0.549, 0.619, -0.559, 1) },
  /** xyz — направление на полосу рассвета, w — сила 0–1. Пишет небо */
  uDawn: { value: new Vector4(0, 0, -1, 0) },
  /** вспышка молнии 0–1. Пишет погода, движок прибавляет к общему свету */
  uFlash: { value: 0 },
};

/** Слой «только тень»: camera его не видит, луна видит. mesh.layers.set(LAYER_SHADOW), castShadow = true. */
export const LAYER_SHADOW = 1;
