/** Пятнадцать связок: что видно в мире, когда двое ответили друг другу. У каждой свой знак (scores.ts, sign): свет вагона, фонари, окна, засовы, чужие или сам напарник. Пар и искры — добавка из партитуры. Описания — docs/heroes.md. */
import { Vector3 } from 'three';
import heroes from '@data/heroes.json';
import type { Art } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import { relay } from './gleam.ts';
import type { Hero } from './hero.ts';
import { calm, SCORES, sign, type Cue, type Sign } from './scores.ts';
import { car } from './train.ts';
import { Kind } from '../net/proto.gen.ts';
import type { Rolling } from './trainview.ts';

const RELAY = 13, QUEUE = 108;
/** left — сколько ещё действовать; late — вошли посреди: конец узнаём по Fx. */
interface Run { n: number; t: number; next: number; loop: number; a: number; b: number; long: number; late: boolean }
export interface Hands { /** Губы и рука человека в мире: 0 — я, 1 — напарник. */ mouth(side: 0 | 1, at: Vector3, way: Vector3): boolean; palm(side: 0 | 1, at: Vector3): boolean; /** Место свиста в мире; не знаем — нет. */ call(at: Vector3): boolean; /** Все засовы вагона разом. */ bolts(frame: number): void }
export class Duets {
  private run: Run | null = null; private done = 0; private readonly p = new Vector3(); private readonly v = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  /** Что связка делает с миром прямо сейчас. */ readonly now: Sign = calm(); private foggy = false;
  constructor(private readonly art: Art, private readonly beings: Beings, private readonly roll: Rolling, private readonly hero: Hero, private readonly eyes: Eyes, private readonly who: Hands) {}
  get n(): number { return this.run?.n ?? 0; } get t(): number { return this.run?.t ?? 0; } get low(): 0 | 1 { return (this.run?.a ?? 0) as 0 | 1; }
  /** a — сторона младшего номера пары, b — старшего: 0 я, 1 напарник. */
  start(n: number, a: 0 | 1, b: 0 | 1): void { const d = heroes.pairs[n - 1]; if (d) { this.run = { n, t: 0, next: 0, loop: 0, a, b, long: d.duration, late: false }; this.done = n; } }
  /** Связка уже идёт, а начала мы не видели: обрыв или вход посреди. Долгое видно сразу, начало не повторяем. */
  join(n: number, a: 0 | 1, b: 0 | 1): void {
    if (n !== this.done && !this.run) { const s = SCORES[n - 1]; this.done = n; if (s) this.run = { n, t: 9, next: s.beats.length, loop: 0, a, b, long: 1e9, late: true }; }
    if (!n) { this.done = this.run && !this.run.late ? this.run.n : 0; if (this.run?.late && this.run.long > 1e8) this.run.long = this.run.t + 0.4; }
  }
  stop(): void { this.run = null; this.done = 0; this.settle(); }
  /** Плафон: знак связки держится в вагонах, где стоят свои; оба на земле — во всём поезде, его окна видны из леса. */
  lamp(v: Seen): number {
    const r = this.run; if (!r) return 1; const f = v.e.frame, m = this.beings.mate?.e.frame ?? 0, h = this.hero.frame; if (!f || ((h || m) && f !== h && f !== m)) return 1;
    if (r.n === RELAY) return relay(r.t, v.lampNo + (f % 2) * 2, r.long - r.t);
    const z = f === h ? this.hero.z : f === m ? this.beings.mate!.e.z : 0; return f === 1 || (z < 0 ? 1 : 0) === v.lampNo ? this.now.near : this.now.away;
  }
  update(dt: number): void {
    const r = this.run; if (!r) return; r.t += dt; const s = SCORES[r.n - 1]!; sign(r.n, r.t, r.long - r.t, this.now);
    while (r.next < s.beats.length && s.beats[r.next]![0] <= r.t) { const b = s.beats[r.next++]!; this.play(b[1], b[2], r); }
    const e = s.every; if (e && !r.late) while (r.t >= e.from + r.loop * e.step && e.from + r.loop * e.step < r.long) { r.loop++; if (e.cue !== 'coal' || r.t < 2.2) this.play(e.cue, e.side, r); }
    if (this.now.fog > 0 || this.foggy) { this.foggy = this.now.fog > 0; const a = this.hero.frame, b = this.beings.mate?.e.frame ?? 0; for (let f = 2; f <= 3; f++) this.roll.fog(f, f === a || f === b || (!a && !b) ? this.now.fog : 0); }
    if (r.t > r.long + 0.5) { this.run = null; this.settle(); }
  }
  private settle(): void { sign(0, 0, 0, this.now); if (this.foggy) { this.foggy = false; this.roll.fog(2, 0); this.roll.fog(3, 0); } }
  private play(cue: Cue, side: 0 | 1 | 2, r: Run): void { if (side !== 1) this.cue(cue, r.a as 0 | 1, r); if (side !== 0) this.cue(cue, r.b as 0 | 1, r); }
  private cue(c: Cue, side: 0 | 1, r: Run): void {
    const fx = this.art.fx, p = this.p, m = this.beings.mate, frame = side ? m?.e.frame ?? 0 : this.hero.frame, z = side ? m?.e.z ?? 0 : this.hero.z; if (side && !m) return;
    if (c === 'breath') { if (this.who.mouth(side, p, this.v)) fx.burst(side ? 'huff' : 'sigh', p, this.v); return; }
    if (c === 'glass' || c === 'ring') { if (frame > 1) this.roll.shiver(frame, z, c === 'ring' ? 0.5 : 1.1, 3.5); if (c === 'glass') return; }
    if (c === 'board') { this.hiss(frame, side); return; }
    if (c === 'halt' || c === 'row') { let k = 0; if (c === 'halt') for (let i = 0; i < r.next - 1; i++) if (SCORES[r.n - 1]!.beats[i]![1] === 'halt') k++; this.queue(c === 'halt' ? k : -1); return; }
    if (c === 'bolts') { if (frame) this.who.bolts(frame); return; }
    if (c === 'knock') { const o = this.beings.mate?.e.frame ?? 0, h = this.hero.frame; this.roll.knock(h, 4.5); if (o !== h) this.roll.knock(o, 4.5); this.eyes.shake(0.4); if (frame > 1) this.roll.shiver(frame, z, 2, 9); if (this.who.palm(r.b as 0 | 1, p)) fx.burst('tick', p, this.up); return; }
    if (c === 'shed') { if (this.who.call(p) && !this.roofed(p)) { p.y -= 1.2; fx.burst('stir', p, this.up); p.y += 4.6; fx.burst('shed', p, this.v.set(0, -1, 0)); } return; }
    if (!this.who.palm(side, p)) return; if (side === 0) p.addScaledVector(this.eyes.dir, 0.25);
    if (c === 'coal') { if (!this.who.call(this.v)) return; this.v.y -= 1.2; const k = Math.min(1, r.t / 0.5); p.lerp(this.v, k); p.y += Math.sin(k * Math.PI) * 0.9; fx.burst('coal', p, this.up); return; }
    fx.burst(c === 'warm' ? (side ? 'warmth' : 'waft') : 'tick', p, this.up); if (c === 'strike' && !side) this.eyes.shake(0.12);
  }
  /** Очередь (связка 8): чужие встают по одному, из-под ног летит сор, изо рта пар; −1 — выдохнул весь ряд. */
  private queue(k: number): void {
    const l = this.beings.list; for (let i = 0, n = 0; i < l.length; i++) { const v = l[i]!; if (v.kind !== Kind.monster || !v.root || v.e.fx !== QUEUE) continue; if (k >= 0 && n++ !== k) continue;
      const s = Math.sin(v.e.wyaw), c = Math.cos(v.e.wyaw); if (k >= 0) this.art.fx.burst('halt', this.p.set(v.x, v.y + 0.12, v.z), this.up); this.art.fx.burst('gasp', this.p.set(v.x + s * 0.3, v.y + 1.5, v.z + c * 0.3), this.v.set(s * 0.6, 0.7, c * 0.6)); }
  }
  /** Точка внутри вагона: дождя и веток там нет. */
  private roofed(p: Vector3): boolean { for (let f = 1; f < this.roll.groups.length; f++) { const d = car(f), g = this.roll.groups[f]; if (!d || !g) continue; const q = this.roll.inside(f, this.v.copy(p)); if (Math.abs(q.x) < d.half + 0.2 && Math.abs(q.z) < d.len / 2 && q.y > 0 && q.y < d.roof + 1.5) return true; } return false; }
  /** Пар вдоль обоих бортов, от головы вагона к хвосту; на земле стелется у самых ног. */
  private hiss(frame: number, side: 0 | 1): void {
    const g = this.roll.groups[frame], d = car(frame); if (!frame || !g || !d) { const m = this.beings.mate; if (side) this.p.set(m!.x, m!.y + 0.3, m!.z); else this.p.copy(this.eyes.pos).addScaledVector(this.eyes.dir, 1.6).setY(this.hero.at.y + 0.3); this.art.fx.burst('creep', this.p, this.up); return; }
    if (side && frame === this.hero.frame) return; // оба в одном вагоне: борт один
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { this.p.set(s * (d.half + 0.12), d.floor + 0.2, 3.6 - i * 2.4).applyMatrix4(g.matrix); this.v.set(s, 0.55, -0.3).transformDirection(g.matrix); this.art.fx.burst('vent', this.p, this.v); }
  }
}
