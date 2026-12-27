/** Измеритель: сырые времена каждого кадра. Память выделена заранее, в кадре новых объектов нет. */
import type { Engine } from '../engine/types.ts';

export interface Part { name: string; frames: number; fps: number; avg: number; p99: number; worst: number; js: number; js99: number; calls: number; tris: number; slow: number }

const sum = (a: Float32Array): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; };
export const quantile = (a: Float32Array, q: number): number => { if (!a.length) return 0; const b = a.slice().sort(); return b[Math.min(b.length - 1, Math.floor(b.length * q))]!; };

export class Meter {
  readonly gap: Float32Array; readonly js: Float32Array; private readonly calls: Uint16Array; private readonly tris: Uint32Array; private readonly leg: Uint8Array; private readonly at: Float32Array;
  n = 0; /** Какой отрезок пишем; −1 — не пишем. */ now = -1; dropped = 0;
  private last = 0; private readonly t0 = performance.now(); private readonly old: (dt: number) => void; private readonly engine: Engine;
  /** Зовётся перед каждым кадром, до игры. */
  before: ((dt: number) => void) | null = null;

  constructor(engine: Engine, seconds: number) {
    // Движок на 120 Гц рисует через раз, быстрее 95 кадров в секунду не бывает.
    const n = Math.ceil(seconds * 100) + 600; this.gap = new Float32Array(n); this.js = new Float32Array(n); this.calls = new Uint16Array(n); this.tris = new Uint32Array(n); this.leg = new Uint8Array(n); this.at = new Float32Array(n);
    this.engine = engine; this.old = engine.frame.bind(engine); engine.frame = this.frame;
  }
  private readonly frame = (dt: number): void => {
    const t = performance.now(), gap = this.last ? t - this.last : 0; this.last = t;
    this.before?.(dt); this.old(dt);
    if (this.now < 0 || !gap) return;
    if (this.n >= this.gap.length) { this.dropped++; return; }
    const i = this.n++, s = this.engine.stats; this.gap[i] = gap; this.js[i] = performance.now() - t; this.calls[i] = s.calls; this.tris[i] = s.tris; this.leg[i] = this.now; this.at[i] = (t - this.t0) / 1000;
  };
  private pick(name: string, ok: (i: number) => boolean): Part {
    let n = 0; for (let i = 0; i < this.n; i++) if (ok(i)) n++;
    const g = new Float32Array(n), j = new Float32Array(n); let calls = 0, tris = 0, slow = 0, k = 0;
    for (let i = 0; i < this.n; i++) if (ok(i)) { g[k] = this.gap[i]!; j[k++] = this.js[i]!; calls = Math.max(calls, this.calls[i]!); tris = Math.max(tris, this.tris[i]!); if (this.gap[i]! > 25) slow++; }
    const all = sum(g); return { name, frames: n, fps: all ? n * 1000 / all : 0, avg: n ? all / n : 0, p99: quantile(g, 0.99), worst: quantile(g, 1), js: n ? sum(j) / n : 0, js99: quantile(j, 0.99), calls, tris, slow };
  }
  whole(): Part { return this.pick('всё', () => true); }
  part(i: number, name: string): Part { return this.pick(name, (k) => this.leg[k] === i); }
  /** Кадры в секунду по минутам: видно, как устройство греется. */
  minutes(): number[] { const out: number[] = []; if (!this.n) return out; const from = this.at[0]!, last = Math.floor((this.at[this.n - 1]! - from) / 60); for (let m = 0; m <= last; m++) { const p = this.pick('', (i) => Math.floor((this.at[i]! - from) / 60) === m); if (p.frames > 300) out.push(p.fps); } return out; }
  stop(): void { this.now = -1; this.engine.frame = this.old; this.before = null; }
}
