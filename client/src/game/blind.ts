/** Видеокарта отняла картинку. Экран со словами встаёт сразу и стоит не до возврата карты, а до ровных кадров: после возврата игра ещё секунды
 *  собирает шейдеры и дёргается. Всё это время хост держит мир обоих (Do.pause, n: 2 — картинки нет, 3 — снова есть; server/internal/rules/act.go). */
export const PRESS = 15e3; // столько ждём сами, потом даём кнопку; движок открывает страницу заново чуть позже (engine/index.ts, lose)
const CALM = 1000, /** Хуже этого кадр не считаем ровным, даже если раньше игра шла гладко, мс. */ ROUGH = 120, /** После возврата дольше не держим: слабому планшету ровнее не станет. */ ENOUGH = 30e3;
export interface BlindHooks { /** 0 — экрана нет, 1 — слова, 2 — слова и кнопка. */ show(k: 0 | 1 | 2): void; tell(n: 2 | 3): void; /** Обычный кадр этой игры, мс. */ usual(): number; now?(): number; later?(f: () => void, ms: number): unknown }

export class Blind {
  on = false; private has = false; private at = 0; private calm = 0; private last = 0; private limit = ROUGH; private turn = 0;
  private readonly q: BlindHooks;
  constructor(q: BlindHooks) { this.q = q; } // без сокращения: тесты гоняет сам Node
  private now(): number { return this.q.now?.() ?? performance.now(); }

  lose(): void {
    this.has = false; this.calm = 0; if (this.on) return;
    this.on = true; this.limit = Math.max(ROUGH, this.q.usual() * 2.5); this.q.show(1); this.q.tell(2);
    const n = ++this.turn; (this.q.later ?? setTimeout)(() => { if (this.on && n === this.turn) this.q.show(2); }, PRESS);
  }
  regain(): void { if (!this.on) return; this.has = true; this.at = this.now(); this.calm = this.last = 0; }
  /** Каждый кадр игры. */
  frame(): void {
    if (!this.on || !this.has) return; const t = this.now(), gap = this.last ? t - this.last : 0; this.last = t;
    if (gap > this.limit) this.calm = 0; else this.calm += gap;
    if (this.calm < CALM && t - this.at < ENOUGH) return;
    this.on = false; this.q.tell(3); this.q.show(0);
  }
  /** Связь поднялась заново: хост о картинке уже не помнит. */
  again(): void { if (this.on) this.q.tell(2); }
}
