/** Настроения: чем залита сцена и какого цвета даль. Пишет в engine.mood и shared.uFogLow/uFogHigh, движок применяет это каждый кадр.
 *  Ночь остаётся ночью, но земля в пяти-шести метрах читается без фонаря: за это отвечает ambient, а не exposure. Дымка светлее того, кто в ней стоит, и копится вдали: у ног чисто, стволы за десять метров уже силуэты. Цвет дымки серо-зелёный, как в кадре «кабина», не синий.
 *  setMood(engine, 'fog' или 'ch2', доля): доля 0…1 растёт — картинка плавно уходит от того, что было, к новому. 1 — сразу. Мусора не создаёт. */
import { Color } from 'three';
import { shared } from '../shared.ts';
import type { Engine } from '../types.ts';

type Num = 'ambient' | 'moonPower' | 'fogLow' | 'fogAll' | 'fogHeight' | 'beams' | 'exposure';
type Tint = 'sky' | 'ground' | 'moon' | 'low' | 'high';
const NUMS: readonly Num[] = ['ambient', 'moonPower', 'fogLow', 'fogAll', 'fogHeight', 'beams', 'exposure'], TINTS: readonly Tint[] = ['sky', 'ground', 'moon', 'low', 'high'];
export type Preset = Record<Num, number> & Record<Tint, Color>;
const p = (sky: string, ground: string, moon: string, low: string, high: string, ambient: number, moonPower: number, fogLow: number, fogAll: number, fogHeight: number, beams: number, exposure: number): Preset =>
  ({ sky: new Color(sky), ground: new Color(ground), moon: new Color(moon), low: new Color(low), high: new Color(high), ambient, moonPower, fogLow, fogAll, fogHeight, beams: beams * 0.002, exposure });

/** Цвета: небо, отсвет земли, луна, дымка у земли, даль. Числа: рассеянный свет, луна, туман у земли, туман везде, его высота, лучи (доля обычных; с воздухом их гасит post), выдержка. */
export const MOODS = {
  /** глава 1: лес, луна за облаками */
  forest: p('#66757f', '#262b2e', '#a3b4c2', '#454d50', '#1a1f23', 1, 2.6, 0.005, 0.0165, 5, 1, 1.32),
  /** густой туман: дальше тридцати метров только силуэты */
  fog: p('#6f7b84', '#2a3033', '#a8b5bf', '#4c565c', '#20272d', 1.05, 1.6, 0.03, 0.034, 6, 1.3, 1.2),
  /** дождь: темнее, холоднее, земля блестит от неба */
  rain: p('#5f6d77', '#212729', '#93a5b2', '#374048', '#13191e', 1, 1.6, 0.013, 0.022, 5, 1.15, 1.25),
  /** глава 2: посёлок, жёлтые окна греют нижний туман */
  village: p('#68747d', '#2f2b26', '#a1b0bc', '#4b4a45', '#191d20', 1, 2, 0.013, 0.018, 4.5, 1, 1.22),
  /** глава 3: тоннель, луны нет вовсе */
  tunnel: p('#545d60', '#262422', '#000000', '#1a1d1c', '#090b0b', 0.9, 0, 0.02, 0.014, 8, 1.3, 1.6),
  /** глава 4: перевал, снег сам светит */
  snow: p('#8494a0', '#5a646c', '#b6c5d4', '#5b6770', '#2a333b', 1.15, 2.2, 0.014, 0.022, 7, 1.1, 1.12),
  /** глава 5: диспетчерская, перед рассветом */
  terminus: p('#707887', '#2a2a2f', '#a8aebf', '#474a52', '#1c1f26', 1.05, 1.8, 0.018, 0.02, 5, 1.1, 1.22),
  /** единственное солнце за игру */
  dawn: p('#b4a9a4', '#6d5b4d', '#ffc890', '#836c60', '#626d7c', 1.35, 3.4, 0.02, 0.007, 6, 0.5, 0.98),
} satisfies Record<string, Preset>;
export type MoodName = keyof typeof MOODS;
/** Чем начинается глава. */
export const CHAPTER = { ch1: 'forest', ch2: 'village', ch3: 'tunnel', ch4: 'snow', ch5: 'terminus' } as const satisfies Record<string, MoodName>;

interface Way { name: MoodName | null; from: Preset }
const ways = new WeakMap<Engine, Way>();
const tint = (e: Engine, k: Tint): Color => (k === 'low' ? shared.uFogLow.value : k === 'high' ? shared.uFogHigh.value : e.mood[k]);

export function setMood(e: Engine, ask: MoodName | keyof typeof CHAPTER, part = 1): void {
  const name: MoodName = ask in CHAPTER ? CHAPTER[ask as keyof typeof CHAPTER] : (ask as MoodName);
  let w = ways.get(e); if (!w) ways.set(e, w = { name: null, from: p('#000', '#000', '#000', '#000', '#000', 0, 0, 0, 0, 1, 1, 1) });
  if (w.name !== name) { w.name = name; for (const k of NUMS) w.from[k] = e.mood[k]; for (const k of TINTS) w.from[k].copy(tint(e, k)); }
  const to = MOODS[name], t = Math.min(1, Math.max(0, part)), s = t * t * (3 - 2 * t);
  for (const k of NUMS) e.mood[k] = w.from[k] + (to[k] - w.from[k]) * s;
  for (const k of TINTS) tint(e, k).lerpColors(w.from[k], to[k], s);
}
