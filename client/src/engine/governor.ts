/**
 * Регулятор: подбирает долю разрешения и просит сменить качество. Правила:
 * 1. Вниз — только когда не успевает видеокарта. Скрипт, загрузка, соседняя вкладка и режим экономии (30 кадров) плотность не трогают: меньше пикселей им не поможет.
 * 2. Вверх — как только у видеокарты есть запас, даже если кадры в это время держит скрипт.
 * 3. Попытка вверх, которая не удалась, удваивает ожидание: туда-сюда не дёргаемся.
 * Замера видеокарты нет — судим по ровным кадрам, скрипт вычитаем.
 */
const TARGET = 1 / 60, WINDOW = 40, SETTLE = 12, STEP = 0.08, MAX = 16;
/** Одна заминка — не перегруз: длиннее этого кадр в среднем не считается. */
const LONG = TARGET * 2.2;

export type Wish = 'none' | 'scale' | 'lower' | 'higher';

export class Governor {
  scale = 0.84;
  /** Ниже этой доли не опускаемся: дальше снижаем качество. */
  floor = 0.6;
  private n = 0; private sum = 0; private real = 0; private js = 0; private skip = SETTLE;
  private good = 0; private wait = 2.5; private quick = 1.5; private byGpu = false; private since = 1e9; private bad = 0; private topped = 0; private lift = 20;
  private readonly lo = new Float64Array(MAX); private readonly hi = new Float64Array(MAX); private seen = 0;

  /** Забыть измерения: сменили качество, вернулись из фона, идёт загрузка. */
  reset(scale = this.scale): void { this.scale = scale; this.good = this.bad = this.topped = 0; this.rest(); }
  private rest(): void { this.n = this.sum = this.real = this.js = this.seen = 0; this.skip = SETTLE; }

  /** Замер видеокарты, секунды: в lo кадр ещё не был готов, в hi уже был. */
  gpu(lo: number, hi: number): void { if (this.skip > 0 || this.seen >= MAX) return; put(this.lo, this.seen, lo); put(this.hi, this.seen, hi); this.seen++; }

  /** dt — настоящее время между кадрами, js — секунды работы скрипта в нём. */
  push(dt: number, js: number): Wish {
    if (dt > 0.25) { this.rest(); return 'none'; }
    if (this.skip > 0) { this.skip--; return 'none'; }
    this.n++; this.sum += Math.min(dt, LONG); this.real += dt; this.js += js;
    if (this.n < WINDOW) return 'none';
    const took = this.real, mean = this.sum / this.n, busy = this.js / this.n, known = this.seen >= 3, mid = this.seen >> 1, lo = this.lo[mid]!, hi = this.hi[mid]!;
    this.n = this.sum = this.real = this.js = this.seen = 0; this.since += took;
    const slow = mean > TARGET * 1.12, even = mean <= TARGET * 1.04, full = known ? lo > TARGET * 0.6 : busy < TARGET * 0.5;
    if (slow && full) {
      this.good = this.topped = 0; this.bad++;
      if (this.since < 8) { if (this.byGpu) this.quick = Math.min(60, this.quick * 2); else this.wait = Math.min(120, this.wait * 2); this.since = 1e9; }
      // Чуть-чуть не успели — ждём подтверждения, сильно — снижаем сразу.
      if (this.bad < 2 && (mean < TARGET * 1.4 || this.scale <= this.floor + 1e-3)) return 'none';
      if (this.scale <= this.floor + 1e-3) { this.bad = 0; this.lift = Math.min(600, this.lift * 3); return 'lower'; }
      const k = Math.max(1, Math.min(3, Math.round((1 - Math.sqrt(TARGET / mean)) / STEP)));
      this.scale = Math.max(this.floor, tidy(this.scale - STEP * k)); this.rest();
      return 'scale';
    }
    this.bad = 0;
    if (this.scale < 1) {
      // Запас большой — поднимаемся сразу на несколько шагов: каждая смена размера заново заводит буферы.
      let next = 1, easy = false;
      for (let k = 3; k > 0 && !easy; k--) { next = Math.min(1, tidy(this.scale + STEP * k)); easy = known && hi * (next / this.scale) ** 2 < TARGET * 0.75; }
      if (!easy && !even) { this.good = 0; return 'none'; }
      this.good += took;
      if (this.good < (easy ? this.quick : this.wait)) return 'none';
      this.good = 0; this.since = 0; this.byGpu = easy; this.scale = next; this.rest();
      return 'scale';
    }
    if (!even) return 'none';
    this.topped += took;
    if (this.topped < this.lift) return 'none';
    this.topped = 0;
    return 'higher';
  }
}
/** Без хвоста 0.9999…: он стоил бы лишней смены размера. */
const tidy = (v: number): number => Math.round(v * 100) / 100;
/** Вставка по порядку: середина списка — это и есть типичный кадр. */
function put(a: Float64Array, n: number, v: number): void { let i = n; while (i > 0 && a[i - 1]! > v) { a[i] = a[i - 1]!; i--; } a[i] = v; }
