/** Сглаживание чужого движения: показываем мир чуть в прошлом, между двумя известными точками. */
const N = 8;
export const TAU = Math.PI * 2;
export const TICK = 50;

/** Часы сервера по приходу снимков. Самый быстрый пакет ближе всего к правде. */
export class Clock {
  /** мс: время сервера минус местное */
  offset = 0;
  /** На сколько отстаём от сервера. */
  delay = 100;
  private jitter = 0;
  private known = false;
  reset(): void { this.known = false; this.jitter = 0; this.delay = 100; }
  sample(tick: number, now: number): void {
    const s = tick * TICK - now;
    if (!this.known || Math.abs(s - this.offset) > 1000) { this.offset = s; this.known = true; return; }
    const late = this.offset - s;
    this.offset += late < 0 ? -late * 0.25 : -late * 0.01;
    this.jitter = Math.max(this.jitter * 0.99, late);
    const want = Math.min(260, Math.max(100, TICK + 25 + this.jitter * 1.2));
    this.delay += (want - this.delay) * (want > this.delay ? 0.2 : 0.01);
  }
  private last = 0;
  private at = 0;
  /**
   * Время, которое сейчас на экране, мс сервера. Назад не идёт никогда, а поправку часов размазывает:
   * мир ускоряется или замедляется не больше чем на 8 %, глазом не видно.
   */
  shown(now: number): number {
    const want = now + this.offset - this.delay, dt = now - this.at;
    this.at = now;
    const free = this.last + dt, off = want - free;
    if (Math.abs(off) > 500 || dt > 500 || dt < 0) this.last = want;
    else this.last = free + Math.max(-0.08 * dt, Math.min(0.08 * dt, off));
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
      if (Math.hypot(x - this.x[h]!, z - this.z[h]!) > 6) this.n = 0; // прыжок, а не шаг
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
/** Где был поезд: s по времени. Чуть вперёд он угадывается по скорости, рывка при запоздавшем снимке нет. */
export class Rolling {
  private t = new Float64Array(M);
  private s = new Float64Array(M);
  private v = new Float32Array(M);
  private n = 0;
  private head = 0;
  push(t: number, s: number, v: number): void {
    if (this.n && Math.abs(s - this.s[this.head]!) > 30) this.n = 0; // другая глава
    this.head = (this.head + 1) % M;
    this.n = Math.min(M, this.n + 1);
    this.t[this.head] = t; this.s[this.head] = s; this.v[this.head] = v;
  }
  at(t: number): number {
    if (!this.n) return 0;
    let b = this.head, a = b;
    for (let i = 1; i < this.n && this.t[a]! > t; i++) { b = a; a = (a - 1 + M) % M; }
    const span = this.t[b]! - this.t[a]!, d = t - this.t[a]!;
    if (span > 0) return this.s[a]! + (this.s[b]! - this.s[a]!) * Math.min(1, Math.max(0, d / span));
    return this.s[a]! + this.v[a]! * Math.min(150, Math.max(-150, d)) / 1000;
  }
}
