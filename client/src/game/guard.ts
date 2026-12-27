/** Страховка картинки: что бы ни сломалось, игра сама возвращает игрока на место, обновлять страницу руками не нужно.
 *  Лечит не чаще раза в 10 секунд и по нарастающей: поставить героя туда, где он был здоров → войти к серверу заново → обновить страницу.
 *  В консоль идёт только своя короткая причина: в тексте чужой ошибки может оказаться личное письмо. */
import type { Engine, System } from '../engine/types.ts';
import type { Net } from '../net/types.ts';

const REST = 10, /** столько секунд без жалоб, и лечение снова начинается с простого */ WELL = 40, KEY = 'karpaty.cure', NOONE = 'вошли, а себя в мире нет';
/** Что страховке видно в игре. */
export interface Body {
  readonly world: unknown; placed: boolean; /** Герой или камера — не числа. */ readonly astray: boolean; /** Кадров подряд, где игра упала, не дойдя до рук. */ readonly falls: number;
  /** Вернуть героя на последнее здоровое место. false — такого места нет. */ mend(): boolean;
}
export type Cure = 'place' | 'link' | 'page';
interface Hooks { reload?(): void; now?(): number; store?: Pick<Storage, 'getItem' | 'setItem'> | null }

export class Guard implements System {
  private since = 0; private why = ''; private last = -1e9; private was = ''; private tries = 0; private gone = false; private seen = -1e9;
  private readonly body: Body; private readonly net: Net; private readonly q: Hooks;
  constructor(body: Body, net: Net, q: Hooks = {}) { this.body = body; this.net = net; this.q = q; } // без сокращения: тесты гоняет сам Node
  private now(): number { return this.q.now?.() ?? performance.now() / 1000; }

  update(_dt: number, e: Pick<Engine, 'lost' | 'torn'>): void {
    const [why, wait] = this.ill(e), t = this.now(), gap = t - this.seen; this.seen = t; if (!why) { this.why = ''; return; }
    // Кадров не было долго: спали в фоне или видеокарту перезапускали. Что было за это время, не видели, срок считаем заново.
    // Кадр в одну-пять секунд — просто медленная машина: он идёт за секунду терпения, письма разбираем между кадрами. Обнулять и тут нельзя, иначе на медленных кадрах не вылечим никогда.
    if (gap > 5 || why !== this.why) { this.why = why; this.since = t; } else if (gap > 1) this.since += gap - 1;
    if (this.gone || t - this.since < wait || t - this.last < REST) return;
    if (t - this.last > WELL || why !== this.was) this.tries = 0;
    this.was = why; this.last = t; this.since = t; this.cure(why, this.tries++);
  }
  /** Чем болеет и сколько секунд это терпеть. */
  private ill(e: Pick<Engine, 'lost' | 'torn'>): [string, number] {
    const b = this.body, s = this.net.state;
    if (e.lost) return ['видеокарта не вернулась', 25]; // обычно раньше успевает сам движок: onLost
    if (!b.world || s.link !== 'open') return ['', 0];
    if (b.astray) return ['место героя — не число', 0];
    if (b.falls > 5) return ['кадр падает раз за разом', 0];
    if (e.torn > 5) return ['отрисовка падает раз за разом', 0];
    if (!b.placed && s.entities.has(s.me)) return ['герой без места', 2.5];
    if (!s.entities.has(s.me)) return [NOONE, 12]; // вошли, а нас в мире нет: иначе «Шукаємо твоє місце» висело бы вечно
    return ['', 0];
  }
  private cure(why: string, n: number): void {
    const card = why.startsWith('видеокарта') || why.startsWith('отрисовка'), page = card || n > 1 || (n > 0 && this.body.falls > 0);
    if (page && this.page()) { this.say(why, 'обновляю страницу'); this.gone = true; (this.q.reload ?? (() => location.reload()))(); return; }
    if (n < 1 && why !== NOONE && this.body.mend()) { this.say(why, 'возвращаю на место'); return; }
    this.say(why, 'вхожу заново'); this.body.placed = false; this.net.renew?.();
  }
  /** Можно ли обновить страницу: если прошлый раз был только что, обновление не помогает, а по кругу игру не увидеть. */
  private page(): boolean {
    try {
      const m = this.q.store === undefined ? sessionStorage : this.q.store, t = Date.now(); if (!m) return true;
      if (t - Number(m.getItem(KEY) ?? 0) < 60e3) return false; m.setItem(KEY, String(t)); return true;
    } catch { return true; }
  }
  private say(why: string, what: string): void { console.warn(`картинка сломалась: ${why}, ${what}`); }
}
