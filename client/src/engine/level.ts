/** Уровни качества и плотность пикселей по устройствам. */
import type { Quality } from './types.ts';

export type Device = 'desk' | 'pad' | 'phone';
export const ORDER: Quality[] = ['low', 'mid', 'high'];
/** Плотность: за столом, на планшете, на телефоне; ниже какой доли не опускаемся; карта теней. На планшете high — 1,7: при 2,0 видеопамять выходит за 250 МБ. */
export const LEVEL = {
  low: { desk: 1.3, pad: 1.3, phone: 1.25, floor: 0.6, shadow: 768, samples: 0 },
  mid: { desk: 1.6, pad: 1.6, phone: 1.5, floor: 0.65, shadow: 1024, samples: 2 },
  high: { desk: 2, pad: 1.7, phone: 1.75, floor: 0.68, shadow: 1024, samples: 2 },
} as const;

/** side — короткая сторона экрана в точках CSS; touch — есть касания (iPad и с мышью остаётся планшетом). */
export const deviceOf = (side: number, touch: boolean): Device => (side < 500 ? 'phone' : touch ? 'pad' : 'desk');
export const density = (q: Quality, d: Device): number => LEVEL[q][d];
