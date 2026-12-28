/** Кнопка способности: что она знает сама, пока сервер не ответил. Без картинки, звука и чисел игры: всё это передают снаружи, поэтому правила проверяет press.test.ts. */

import { side } from '../ui/side.ts';

/** Сколько ждём ответа сервера на нажатие, с. Не ответил — будто и не нажимали. */
export const WAIT = 1.2;
export interface Heard { who: number; /** Десятые доли секунды, как в Self. */ cool: number; coolMax: number; /** Стою, на связи, окна закрыты: нажатие имеет смысл. */ free: boolean }

/** Перезарядка глазами игрока. Время считает сеть (self.cool убывает сам), здесь — отклик в тот же кадр и откат. */
export class Press {
  who = 0;
  /** 0 только что нажал, 1 готова. */ part = 1;
  /** Счётчики: выросло — случилось ещё раз. */ ready = 0; denied = 0;
  private wait = 0; private was = true; private known = false;
  /** Нажатие ушло, ответа ещё нет. */ get waits(): boolean { return this.wait > 0; }
  /** true — жест и просьбу пускаем сейчас. */
  push(h: Heard): boolean {
    if (!h.who || !h.free || this.wait > 0) return false;
    if (h.cool > 0) { this.denied++; return false; }
    this.wait = WAIT; this.part = 0; this.was = false; return true;
  }
  /** Сервер отказал: возвращаем как было. */
  refuse(): void { this.wait = 0; this.denied++; this.known = false; }
  update(dt: number, h: Heard): void {
    if (h.who !== this.who) { this.who = h.who; this.wait = 0; this.known = false; }
    if (this.wait > 0) { if (h.cool > 0) this.wait = 0; else if ((this.wait -= dt) > 0) { this.part = 0; return; } else { this.wait = 0; this.known = false; } }
    const on = h.cool <= 0; this.part = on || h.coolMax <= 0 ? on ? 1 : 0 : Math.max(0, Math.min(1, 1 - h.cool / h.coolMax));
    // Вошёл заново или откатили нажатие: вещь готова и так, отмашки за это нет.
    if (on && !this.was && this.known) this.ready++; this.was = on; this.known = true;
  }
}

/** Дальше этого чужую вещь не видно и не слышно, м. */
export const HEARD = 25;
/** С какой стороны от взгляда второй: -1 слева, 1 справа, 0 — он на виду. yaw — куда смотрю, dx и dz — до него, was — что показывали: у самого края знак не мигает. */
export function aside(yaw: number, dx: number, dz: number, was: number): number {
  const a = side(yaw, dx, dz), off = Math.abs(a);
  return off < (was ? 0.5 : 0.7) ? 0 : off > 2.8 && was ? was : a > 0 ? 1 : -1;
}

/** Связка действует: какая и сколько ей осталось. Начало знаем из письма combo, конец — по Fx: его сервер держит у обоих ровно до конца. */
export class Both {
  /** 1–15, 0 — связки нет. */ n = 0;
  /** Какая доля осталась, 1–0. Вошли посреди и начала не видели — полная до самого конца. */ part = 0;
  private long = 0; private t = 0; private seen = false;
  start(n: number, seconds: number): void { this.n = n; this.long = seconds; this.t = 0; this.seen = false; this.part = 1; }
  stop(): void { this.n = 0; this.part = 0; }
  /** fx — мой Ent.fx. Вернёт номер связки, которая кончилась в этот кадр. */
  update(dt: number, fx: number): number {
    const now = fx > 100 && fx <= 115 ? fx - 100 : 0; this.t += dt;
    if (now && now !== this.n && (!this.n || this.seen)) { this.start(now, 0); this.seen = true; }
    if (!this.n) return 0; if (now === this.n) this.seen = true;
    // Письмо обгоняет снимок с Fx на доли секунды; за секунду не пришёл — связки у нас нет.
    if (now !== this.n && (this.seen || this.t > 1)) { const was = this.n; this.stop(); return was; }
    this.part = this.long ? Math.max(0.02, 1 - this.t / this.long) : 1; return 0;
  }
}

/** Где двое: метры между ними по миру и на борту ли оба. */
export interface Apart { far: number; aboard: boolean }
/** Окно ответа: второй нажал свою вещь, и ещё несколько секунд моя даст связку. */
export class Reply {
  /** Чью вещь ещё слышно, 0 — окна нет. */ from = 0;
  private left = 0; private readonly seconds: number; private readonly metres: number;
  constructor(seconds: number, metres: number) { this.seconds = seconds; this.metres = metres; }
  /** Второй нажал. lag — сколько письмо идёт туда и обратно, с: сервер начал считать раньше и услышит позже. */
  hear(who: number, lag: number): void { this.from = who; this.left = this.seconds - Math.min(1, Math.max(0.1, lag)); }
  /** Ответили, упал один из двоих, ушёл второй, новая глава, обрыв. */
  shut(): void { this.from = 0; this.left = 0; }
  /** Сколько окна осталось, 0–1. */ get part(): number { return Math.max(0, this.left / this.seconds); }
  update(dt: number): void { if (this.left > 0 && (this.left -= dt) <= 0) this.shut(); }
  near(a: Apart): boolean { return a.aboard || a.far <= this.metres; }
  /** «Почти»: второй достал вещь где-то рядом, а ответить нечем — моя ещё стынет или он в паре шагов дальше, чем надо. */
  almost(a: Apart, ready: boolean): boolean { return this.from > 0 && !this.calls(a, ready) && (a.aboard || a.far <= HEARD); }
  /** Пора ли звать «ответь»: окно открыто, моя вещь готова, второй достаточно близко. */
  calls(a: Apart, ready: boolean): boolean { return this.from > 0 && ready && this.near(a); }
}
