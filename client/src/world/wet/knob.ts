/**
 * Одна ручка на весь мокрый мир: сила дождя от погоды. Мир и без дождя сырой, это нижний уровень; дождь прибавляет к нему.
 *   wetness.level   0,35 — сыро, как всегда; 1 — льёт со всего
 *   uRainWet        то же от 0 до 1 для шейдеров: 0 — картинка ровно та, что без ручки
 * Мокнет за минуту, сохнет за три. Внутри вагонов и построек ничего не меняется: их материалы ручку не слушают.
 */
export const DAMP = 0.35;
export const uRainWet = { value: 0 };
let last = 0;
export const wetness = {
  get level() { return DAMP + (1 - DAMP) * uRainWet.value; }, set level(k: number) { uRainWet.value = Math.min(1, Math.max(0, (k - DAMP) / (1 - DAMP))); },
  /** Раз в кадр. rain — weather.now.rain: морось тумана не в счёт, ливень 0,8 и больше мочит до конца. */
  follow(dt: number, rain: number): void {
    const x = Math.min(1, Math.max(0, (rain - 0.05) / 0.75)), k = x * x * (3 - 2 * x), v = uRainWet.value;
    // Погода сменилась разом, значит, мы только что вошли: там мокро уже давно.
    uRainWet.value = Math.abs(rain - last) > 0.15 ? k : k > v ? Math.min(k, v + dt / 60) : Math.max(k, v - dt / 180); last = rain;
  },
};
