/** Терпение на экране «Шукаємо твоє місце»: мир собран, а нас в нём ещё нет. По настоящим часам: на медленных кадрах dt обрезан, и восемь секунд тянулись минуту.
 *  12 с здесь же — игра входит заново сама: client.ts watch(), если связь молчит, и game/guard.ts, если связь есть, а нас нет. */
export const NOBODY = 8, BUTTON = 20;
export class Stuck {
  private from = -1; private readonly now: () => number;
  constructor(now: () => number = () => performance.now() / 1000) { this.now = now; }
  /** Каждый кадр: on — мы на этом экране. Возвращает, сколько секунд. */
  at(on: boolean): number { if (!on) { this.from = -1; return 0; } const t = this.now(); if (this.from < 0) this.from = t; return t - this.from; }
}
