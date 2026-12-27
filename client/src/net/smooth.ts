/** Сглаживание чужого движения: показываем мир чуть в прошлом, между двумя известными точками. */
const N = 8;
export const TAU = Math.PI * 2;
export const TICK = 50;

const W = 60;
/**
 * Часы сервера по приходу снимков. Самый быстрый пакет ближе всего к правде, поэтому смотрим на лучший за
 * последние три секунды: пробка их не сбивает, а отставший сервер (мак заснул) поправляется сам.
 */
export class Clock {
  /** мс: время сервера минус местное */
  offset = 0;
  /** На сколько отстаём от сервера. */
  delay = 100;
  private s = new Float64Array(W);
  private n = 0;
  private i = 0;
  private known = false;
  reset(): void { this.known = false; this.n = this.i = 0; this.delay = 100; }
  sample(tick: number, now: number): void {
    const s = tick * TICK - now;
    this.s[this.i] = s;
    this.i = (this.i + 1) % W;
    this.n = Math.min(W, this.n + 1);
    let best = -Infinity;
    for (let k = 0; k < this.n; k++) best = Math.max(best, this.s[k]!);
    if (!this.known || Math.abs(best - this.offset) > 1000) { this.offset = best; this.known = true; }
    this.offset += (best - this.offset) * (best > this.offset ? 0.25 : 0.05);
    // Опоздание, обычное для этой сети: третье с конца за три секунды. Одна пробка отставания не прибавляет.
    let a = 0, b = 0, c = 0;
    for (let k = 0; k < this.n; k++) {
      const l = best - this.s[k]!;
      if (l > 400) continue; // это пробка, к ней не подстроиться
      if (l > a) { c = b; b = a; a = l; } else if (l > b) { c = b; b = l; } else if (l > c) c = l;
    }
    const want = Math.min(260, Math.max(100, TICK + 25 + c * 1.1));
    this.delay += (want - this.delay) * (want > this.delay ? 0.2 : 0.03);
  }
  private last = 0;
  private at = 0;
  /**
   * Время, которое сейчас на экране, мс сервера. Назад не идёт никогда, а поправку часов размазывает:
   * мир ускоряется или замедляется не больше чем на 8 %, глазом не видно. Далеко ушли (хост засыпал) — сильнее.
   */
  shown(now: number): number {
    const want = now + this.offset - this.delay, dt = now - this.at;
    this.at = now;
    const free = this.last + dt, off = want - free;
    const by = Math.min(0.5, 0.08 + Math.max(0, Math.abs(off) - 150) / 1000) * dt;
    if (off > 500 || off < -2000 || dt > 500 || dt < 0) this.last = want;
    else this.last = free + Math.max(-by, Math.min(by, off));
    return this.last;
  }
}

export interface Spot { x: number; y: number; z: number; yaw: number; pitch: number }
const tmp: Spot = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

/** Последние точки одного существа. */
export class Track {
  private t = new Float64Array(N);
  private x = new Float32Array(N);
  private z = new Float32Array(N);
  private y = new Float32Array(N);
  private a = new Float32Array(N);
  private p = new Float32Array(N);
  private n = 0;
  private head = 0;
  clear(): void { this.n = 0; }
  /** Время последней точки. */
  get last(): number { return this.t[this.head]!; }
  private put(t: number, x: number, y: number, z: number, yaw: number, pitch: number): void {
    this.head = (this.head + 1) % N;
    this.n = Math.min(N, this.n + 1);
    this.t[this.head] = t; this.x[this.head] = x; this.z[this.head] = z; this.y[this.head] = y; this.a[this.head] = yaw; this.p[this.head] = pitch;
  }
  push(t: number, x: number, y: number, z: number, yaw: number, pitch: number): void {
    const h = this.head;
    if (this.n > 0) {
      if (t <= this.t[h]! || Math.hypot(x - this.x[h]!, z - this.z[h]!) > 6) this.n = 0; // прыжок, а не шаг, или хост перезапустили и время пошло заново
      else if (t - this.t[h]! > TICK * 4.5) this.put(t - TICK, this.x[h]!, this.y[h]!, this.z[h]!, this.a[h]!, this.p[h]!); // стоял и пошёл
    }
    this.put(t, x, y, z, yaw, pitch);
  }
  /** Где оно было в момент t. */
  at(t: number, out: Spot): void {
    if (this.n === 0) return;
    let b = this.head;
    let a = b;
    for (let i = 1; i < this.n && this.t[a]! > t; i++) { b = a; a = (a - 1 + N) % N; }
    const span = this.t[b]! - this.t[a]!;
    const k = span > 0 ? Math.min(1, Math.max(0, (t - this.t[a]!) / span)) : 1;
    out.x = this.x[a]! + (this.x[b]! - this.x[a]!) * k;
    out.z = this.z[a]! + (this.z[b]! - this.z[a]!) * k;
    out.y = this.y[a]! + (this.y[b]! - this.y[a]!) * k;
    let d = this.a[b]! - this.a[a]!;
    d -= Math.round(d / TAU) * TAU;
    out.yaw = this.a[a]! + d * k;
    out.pitch = this.p[a]! + (this.p[b]! - this.p[a]!) * k;
  }
  /** Перешёл в другую систему: переписать прошлое так, будто он всегда был в ней. */
  rebase(f: (t: number, s: Spot) => void): void {
    for (let i = 0; i < this.n; i++) {
      const k = (this.head - i + N) % N;
      tmp.x = this.x[k]!; tmp.y = this.y[k]!; tmp.z = this.z[k]!; tmp.yaw = this.a[k]!;
      f(this.t[k]!, tmp);
      this.x[k] = tmp.x; this.y[k] = tmp.y; this.z[k] = tmp.z; this.a[k] = tmp.yaw;
    }
  }
}

const M = 32;
/** мс: столько поезд угадывается вперёд полным ходом, потом столько же мягко встаёт. */
const AHEAD = 1000;
function ahead(d: number): number {
  if (d <= AHEAD) return Math.max(-150, d);
  const k = Math.min(1, (d - AHEAD) / AHEAD);
  return AHEAD + AHEAD * (k - (k * k) / 2);
}
/** Где был поезд: s по времени. Чуть вперёд он угадывается по скорости, рывка при запоздавшем снимке нет. */
export class Rolling {
  get last(): number { return this.t[this.head]!; }
  /** Ход по слову хоста, м/с. */
  get pace(): number { return this.v[this.head]!; }
  private t = new Float64Array(M);
  private s = new Float64Array(M);
  private v = new Float32Array(M);
  private n = 0;
  private head = 0;
  /** Прежнее место поезда ничего не значит. */
  fresh = true;
  reset(): void { this.n = 0; }
  push(t: number, s: number, v: number): void {
    // Другая глава или другой хост. Пробка — не то и не другое: за неё поезд уходит не дальше, чем мог.
    if (!this.n || t <= this.t[this.head]! || Math.abs(s - this.s[this.head]!) > 30 + ((t - this.t[this.head]!) / 1000) * 20) { this.n = 0; this.fresh = true; }
    this.head = (this.head + 1) % M;
    this.n = Math.min(M, this.n + 1);
    this.t[this.head] = t; this.s[this.head] = s; this.v[this.head] = v;
  }
  at(t: number): number {
    if (!this.n) return 0;
    let b = this.head, a = b;
    for (let i = 1; i < this.n && this.t[a]! > t; i++) { b = a; a = (a - 1 + M) % M; }
    const span = this.t[b]! - this.t[a]!, d = t - this.t[a]!;
    if (span > 0 && d >= 0) return this.s[a]! + (this.s[b]! - this.s[a]!) * Math.min(1, d / span);
    return this.s[a]! + this.v[a]! * ahead(d) / 1000;
  }
}
/** Во время пробки поезд едет по догадке, а ошибку потом догоняет плавно: рывок виден всему вагону. */
export class Glide {
  private off = 0;
  private was = 0;
  private v = 0;
  private last = 0;
  at(real: number, dt: number, r: Rolling): number {
    const step = real - this.was, jump = step - this.v * dt, news = r.last !== this.last;
    this.was = real; this.last = r.last;
    if (r.fresh || dt <= 0) { this.off = this.v = 0; r.fresh = false; return real; }
    if (Math.abs(this.off) > 30) this.off = 0;
    // Скачок бывает только от новых точек; всё остальное — настоящий ход.
    // Дальше ждём хода, который назвал хост: на 15 кадрах новая точка есть в каждом, и по прежнему ходу скачком казался бы любой шаг.
    if (news && Math.abs(jump) > 0.15 + 3 * dt) { this.off -= jump; this.v = r.pace; }
    else this.v = step / dt;
    const by = Math.min(5, Math.abs(this.off) * 3) * dt;
    this.off = Math.abs(this.off) <= Math.max(by, 0.001) ? 0 : this.off - Math.sign(this.off) * by;
    return real + this.off;
  }
}
