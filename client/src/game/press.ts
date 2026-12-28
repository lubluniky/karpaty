/** Кнопка способности: что она знает сама, пока сервер не ответил. Без картинки, звука и чисел игры: всё это передают снаружи, поэтому правила проверяет press.test.ts. */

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
  /** Пора ли звать «ответь»: окно открыто, моя вещь готова, второй достаточно близко. */
  calls(a: Apart, ready: boolean): boolean { return this.from > 0 && ready && this.near(a); }
}
