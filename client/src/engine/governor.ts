/**
 * Регулятор: по времени кадра подбирает долю разрешения и просит сменить качество.
 * Вниз быстро, вверх осторожно. Попытка вверх, которая не удалась, удваивает ожидание: туда-сюда не дёргаемся.
 */
const TARGET = 1 / 60, WINDOW = 40, SETTLE = 12, STEP = 0.08;

export type Wish = 'none' | 'scale' | 'lower' | 'higher';

export class Governor {
  scale = 0.84;
  /** Ниже этой доли не опускаемся: дальше снижаем качество. */
  floor = 0.6;
  private n = 0; private sum = 0; private js = 0; private skip = SETTLE;
  private good = 0; private wait = 4; private since = 1e9; private bad = 0; private topped = 0; private lift = 20;

  /** Забыть измерения: сменили качество, вернулись из фона, идёт загрузка. */
  reset(scale = this.scale): void { this.scale = scale; this.n = this.sum = this.js = this.good = this.bad = this.topped = 0; this.skip = SETTLE; }

  /** dt — настоящее время между кадрами, js — секунды работы скрипта в нём. */
  push(dt: number, js: number): Wish {
    if (dt > 0.25) { this.n = this.sum = this.js = 0; this.skip = SETTLE; return 'none'; }
    if (this.skip > 0) { this.skip--; return 'none'; }
    this.n++; this.sum += dt; this.js += js;
    if (this.n < WINDOW) return 'none';
    const took = this.sum, mean = took / this.n, busy = this.js / this.n;
    this.n = this.sum = this.js = 0; this.since += took;
    if (mean > TARGET * 1.12) {
      this.good = this.topped = 0; this.bad++;
      if (this.since < 8) { this.wait = Math.min(120, this.wait * 2); this.since = 1e9; }
      // Не успевает скрипт, а не видеокарта: меньше пикселей не поможет.
      if (busy > TARGET * 0.75) return this.bad >= 2 ? this.lower() : 'none';
      if (this.scale <= this.floor + 1e-3) return this.bad >= 2 ? this.lower() : 'none';
      const k = Math.max(1, Math.min(3, Math.round((1 - Math.sqrt(TARGET / mean)) / STEP)));
      this.scale = Math.max(this.floor, this.scale - STEP * k); this.skip = SETTLE;
      return 'scale';
    }
    this.bad = 0;
    if (mean > TARGET * 1.04) { this.good = 0; return 'none'; }
    if (this.scale < 1) {
      this.good += took;
      if (this.good < this.wait) return 'none';
      this.good = 0; this.since = 0; this.skip = SETTLE; this.scale = Math.min(1, this.scale + STEP);
      return 'scale';
    }
    this.topped += took;
    if (this.topped < this.lift) return 'none';
    this.topped = 0;
    return 'higher';
  }
  private lower(): Wish { this.bad = 0; this.lift = Math.min(600, this.lift * 3); return 'lower'; }
}
