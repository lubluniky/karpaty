/** Общие униформы: одни и те же объекты во всех шейдерах. Координаты в них сдвинутые, как в сцене: настоящие = они + uOrigin. */
import { Color, Vector3, Vector4 } from 'three';

/** Прожекторных лучей в сцене всегда ровно столько. */
export const BEAMS = 3;
const vec4s = (n: number) => Array.from({ length: n }, () => new Vector4(0, -999, 0, 0));

export const shared = {
  /** секунды; стоит, пока страница свёрнута */
  uTime: { value: 0 },
  /** x, y — куда дует (по x и z мира), z — сила 0–1 */
  uWind: { value: new Vector3(0.8, 0.6, 0.35) },
  /** 0 рассвет, 1 глухая ночь. Пишет движок из engine.night */
  uNight: { value: 1 },
  /** сдвиг начала координат, кратен 64 м, y всегда 0. Пишет движок */
  uOrigin: { value: new Vector3() },
  uSnowy: { value: new Vector4(0, 1, 0, 0) },
  /** лучи в тумане, дожде, на стекле; нулевой — тот, что с тенью. Пишет движок. xyz — место, w — дальность, 0 — выключен */
  uBeamPos: { value: vec4s(BEAMS) },
  /** xyz — куда светит, w — косинус внешнего края */
  uBeamDir: { value: vec4s(BEAMS) },
  /** линейный цвет × сила, w — косинус яркой середины */
  uBeamColor: { value: vec4s(BEAMS) },
  /** яркость запечённого света: x лампы, y улица и луна, z огонь топки. Карта на uv1: R лампы, G улица, B огонь, A затенение; в карте лежит корень из света / 4 */
  uBake: { value: new Vector3(1, 1, 1) },
  /** остался от первой идеи, всегда пуст: уходите с него */
  uFire: { value: new Vector4(0, -999, 0, 0) },
  /** кто приминает траву: xyz и радиус, w = 0 — пусто. Пишет движок из engine.walkers */
  uWalkers: { value: vec4s(6) },
  /** цвет дымки у земли и вверху, их ставит настроение главы */
  uFogLow: { value: new Color('#1c242b') },
  uFogHigh: { value: new Color('#090c10') },
  /** xyz — единичное направление НА луну, w — яркость 0–1 с учётом облаков. Пишет небо */
  uMoon: { value: new Vector4(-0.549, 0.619, -0.559, 1) },
  /** xyz — направление на полосу рассвета, w — сила 0–1. Пишет небо */
  uDawn: { value: new Vector4(0, 0, -1, 0) },
  /** Гора над тоннелем, пишет world/biome. A и B — порталы: xz место, zw куда внутрь. Top: высота потолка и её уклон у A, то же у B.
   *  uCave: x — 1, если тоннель рядом, y — плотность дымки в нём, z — глаза внутри, w — доля лучей в воздухе. x = 0 — ничего этого нет */
  uCaveA: { value: new Vector4(0, 0, 0, 1) }, uCaveB: { value: new Vector4(0, 0, 0, 1) }, uCaveTop: { value: new Vector4() }, uCave: { value: new Vector4() },
  /** рассеянный свет под горой и цвет дымки там */
  uCaveSky: { value: new Color(0) }, uCaveHaze: { value: new Color(0) },
  /** отсвет прожектора от стен тоннеля: xyz — где светит, w — сила */
  uCaveGlow: { value: new Vector4(0, -999, 0, 0) },
  /** снег на земле и ветках: от z = x до z = y сила идёт от z к w. По умолчанию его нет */
  uSnowy: { value: new Vector4(0, 1, 0, 0) },
  /** вспышка молнии 0–1. Пишет погода, движок прибавляет к общему свету */
  uFlash: { value: 0 },
};

/** Слой «только тень»: camera его не видит, фонарь видит. mesh.layers.set(LAYER_SHADOW), castShadow = true. */
export const LAYER_SHADOW = 1;
