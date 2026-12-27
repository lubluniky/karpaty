/** Настроения: чем залита сцена и какого цвета даль. Пишет в engine.mood и shared.uFogLow/uFogHigh, движок применяет это каждый кадр.
 *  Ночь остаётся ночью, но земля в пяти-шести метрах читается без фонаря: за это отвечает ambient, а не exposure. Числа forest сняты с принятого кадра «лес», остальные идут от них.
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
  forest: p('#66788a', '#23292d', '#9fb6cc', '#2a333c', '#10161c', 1.15, 1.5, 0.03, 0.013, 6, 1, 1.5),
  /** густой туман: дальше тридцати метров только силуэты */
  fog: p('#6f7d8a', '#2a3034', '#a5b4c2', '#343c44', '#181e24', 1.25, 1, 0.055, 0.024, 7, 1.3, 1.45),
  /** дождь: темнее, холоднее, земля блестит от неба */
  rain: p('#5d6f80', '#20262b', '#8fa4b8', '#242d35', '#0d1318', 1.15, 0.9, 0.034, 0.017, 6, 1.15, 1.5),
  /** глава 2: посёлок, жёлтые окна греют нижний туман */
  village: p('#667585', '#2c2925', '#9db0c6', '#33322f', '#12171b', 1.15, 1.2, 0.034, 0.013, 5, 1, 1.45),
  /** глава 3: тоннель, луны нет вовсе */
  tunnel: p('#545d60', '#262422', '#000000', '#1a1d1c', '#090b0b', 0.9, 0, 0.02, 0.014, 8, 1.3, 1.6),
  /** глава 4: перевал, снег сам светит */
  snow: p('#8496a8', '#56616c', '#b4c6dc', '#46525e', '#222b35', 1.3, 1.7, 0.032, 0.017, 9, 1.1, 1.3),
  /** глава 5: диспетчерская, перед рассветом */
  terminus: p('#6d7690', '#292930', '#a5aecb', '#34363f', '#171a22', 1.2, 1.1, 0.042, 0.015, 6, 1.1, 1.45),
  /** единственное солнце за игру */
  dawn: p('#c4b5a8', '#7d6a58', '#ffd2a0', '#a88a72', '#7f8a99', 1.7, 3, 0.018, 0.006, 7, 0.5, 1.1),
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
