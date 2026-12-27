/** Настроения: чем залита сцена и какого цвета даль. Пишет в engine.mood и shared.uFogLow/uFogHigh, движок применяет это каждый кадр.
 *  Ночь остаётся ночью, но земля в пяти-шести метрах читается без фонаря: за это отвечает ambient, а не exposure.
 *  setMood(engine, 'fog', доля): доля 0…1 растёт — картинка плавно уходит от того, что было, к новому. 1 — сразу. Мусора не создаёт. */
import { Color } from 'three';
import { shared } from '../shared.ts';
import type { Engine } from '../types.ts';

type Num = 'ambient' | 'moonPower' | 'fogLow' | 'fogAll' | 'fogHeight' | 'beams' | 'exposure';
type Tint = 'sky' | 'ground' | 'moon' | 'low' | 'high';
const NUMS: readonly Num[] = ['ambient', 'moonPower', 'fogLow', 'fogAll', 'fogHeight', 'beams', 'exposure'], TINTS: readonly Tint[] = ['sky', 'ground', 'moon', 'low', 'high'];
export type Preset = Record<Num, number> & Record<Tint, Color>;
const p = (sky: string, ground: string, moon: string, low: string, high: string, ambient: number, moonPower: number, fogLow: number, fogAll: number, fogHeight: number, beams: number, exposure: number): Preset =>
  ({ sky: new Color(sky), ground: new Color(ground), moon: new Color(moon), low: new Color(low), high: new Color(high), ambient, moonPower, fogLow, fogAll, fogHeight, beams, exposure });

/** Цвета: небо, отсвет земли, луна, дымка у земли, даль. Числа: рассеянный свет, луна, туман у земли, туман везде, его высота, лучи, выдержка. */
export const MOODS = {
  /** глава 1: лес, луна за облаками */
  forest: p('#8296ad', '#3a4149', '#9fb6d6', '#1d2731', '#0b1016', 0.62, 0.55, 0.03, 0.006, 2.2, 1, 1.15),
  /** густой туман: дальше тридцати метров только силуэты */
  fog: p('#8b9aa8', '#414850', '#a5b6c8', '#29333b', '#141b21', 0.7, 0.35, 0.065, 0.016, 3.2, 1.35, 1.12),
  /** дождь: темнее, холоднее, земля блестит от неба */
  rain: p('#76899c', '#333b43', '#8fa6bf', '#1a232b', '#0a0f14', 0.66, 0.32, 0.036, 0.011, 2.6, 1.15, 1.18),
  /** глава 2: посёлок, жёлтые окна греют нижний туман */
  village: p('#7f90a4', '#4a443c', '#9db0c9', '#28292a', '#0d1217', 0.64, 0.42, 0.034, 0.007, 2.0, 1, 1.12),
  /** глава 3: тоннель, луны нет вовсе */
  tunnel: p('#5f6a6e', '#3c3a36', '#000000', '#141817', '#070909', 0.5, 0, 0.02, 0.012, 4, 1.3, 1.25),
  /** глава 4: перевал, снег сам светит */
  snow: p('#a2b4c8', '#76828f', '#b9cbe2', '#3a4754', '#1b242e', 0.72, 0.7, 0.03, 0.013, 5, 1.1, 1.02),
  /** глава 5: диспетчерская, перед рассветом */
  terminus: p('#8a93ac', '#45444c', '#a9b1d0', '#2b2d38', '#15171f', 0.66, 0.4, 0.045, 0.009, 2.8, 1.1, 1.12),
  /** единственное солнце за игру */
  dawn: p('#c4b5a8', '#7d6a58', '#ffd2a0', '#a88a72', '#7f8a99', 1.5, 2.6, 0.018, 0.004, 3.5, 0.5, 0.95),
} satisfies Record<string, Preset>;
export type MoodName = keyof typeof MOODS;

interface Way { name: MoodName | null; from: Preset }
const ways = new WeakMap<Engine, Way>();
const tint = (e: Engine, k: Tint): Color => (k === 'low' ? shared.uFogLow.value : k === 'high' ? shared.uFogHigh.value : e.mood[k]);

export function setMood(e: Engine, name: MoodName, part = 1): void {
  let w = ways.get(e); if (!w) ways.set(e, w = { name: null, from: p('#000', '#000', '#000', '#000', '#000', 0, 0, 0, 0, 1, 1, 1) });
  if (w.name !== name) { w.name = name; for (const k of NUMS) w.from[k] = e.mood[k]; for (const k of TINTS) w.from[k].copy(tint(e, k)); }
  const to = MOODS[name], t = Math.min(1, Math.max(0, part)), s = t * t * (3 - 2 * t);
  for (const k of NUMS) e.mood[k] = w.from[k] + (to[k] - w.from[k]) * s;
  for (const k of TINTS) tint(e, k).lerpColors(w.from[k], to[k], s);
}
