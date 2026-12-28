/** Пятнадцать связок: что видно в мире, когда двое ответили друг другу. Каждая — короткая партитура: в такой-то миг у такого-то пар, искра, дрожь стекла. Долгое (луч, бинт, позы чужих) ведут gifts.ts и nightfx.ts по Ent.fx. Описания — docs/heroes.md. */
import { Vector3 } from 'three';
import heroes from '@data/heroes.json';
import type { Art } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import { relay } from './gleam.ts';
import type { Hero } from './hero.ts';
import { SCORES, type Cue } from './scores.ts';
import { car } from './train.ts';
import type { Rolling } from './trainview.ts';

const RELAY = 13;
interface Run { n: number; t: number; next: number; loop: number; a: number; b: number; long: number }
export interface Hands { /** Губы и рука человека в мире: 0 — я, 1 — напарник. */ mouth(side: 0 | 1, at: Vector3, way: Vector3): boolean; palm(side: 0 | 1, at: Vector3): boolean }
export class Duets {
  private run: Run | null = null; private readonly p = new Vector3(); private readonly v = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  constructor(private readonly art: Art, private readonly beings: Beings, private readonly roll: Rolling, private readonly hero: Hero, private readonly eyes: Eyes, private readonly who: Hands) {}
  /** a — сторона младшего номера пары, b — старшего: 0 я, 1 напарник. */
  start(n: number, a: 0 | 1, b: 0 | 1): void { const d = heroes.pairs[n - 1]; if (d) this.run = { n, t: 0, next: 0, loop: 0, a, b, long: d.duration }; }
  stop(): void { this.run = null; }
  /** Плафон вагона f, no — который: в связке 13 щёлкают там, где стоят свои. */
  lamp(v: Seen): number { const r = this.run; if (!r || r.n !== RELAY || r.t > r.long + 0.1) return 1; const f = v.e.frame, m = this.beings.mate; return f && (f === this.hero.frame || f === m?.e.frame) ? relay(r.t, v.lampNo + (f % 2) * 2, r.long - r.t) : 1; }
  /** На земле та же связка раздвигает лучи фонарей. */
  get wide(): number { const r = this.run; return r && r.n === RELAY ? Math.min(1, r.t / 0.2) * Math.min(1, Math.max(0, (r.long - r.t) / 0.4)) : 0; }
  update(dt: number): void {
    const r = this.run; if (!r) return; r.t += dt; const s = SCORES[r.n - 1]!;
    while (r.next < s.beats.length && s.beats[r.next]![0] <= r.t) { const b = s.beats[r.next++]!; this.play(b[1], b[2], r); }
    const e = s.every; if (e) while (r.t >= e.from + r.loop * e.step && e.from + r.loop * e.step < r.long) { r.loop++; this.play(e.cue, e.side, r); }
    if (r.t > r.long + 0.5) this.run = null;
  }
  private play(cue: Cue, side: 0 | 1 | 2, r: Run): void { if (side !== 1) this.cue(cue, r.a as 0 | 1); if (side !== 0) this.cue(cue, r.b as 0 | 1); }
  private cue(c: Cue, side: 0 | 1): void {
    const fx = this.art.fx, p = this.p, m = this.beings.mate, frame = side ? m?.e.frame ?? 0 : this.hero.frame; if (side && !m) return;
    if (c === 'breath') { if (this.who.mouth(side, p, this.v)) fx.burst(side ? 'breath' : 'sigh', p, this.v); return; }
    if (c === 'glass' || c === 'ring') { if (frame > 1) this.roll.shiver(frame, side ? m!.e.z : this.hero.z, c === 'ring' ? 0.5 : 1.1, 3.5); if (c === 'glass') return; }
    if (c === 'board') { this.hiss(frame, side); return; }
    if (!this.who.palm(side, p)) return; if (side === 0) p.addScaledVector(this.eyes.dir, 0.25);
    fx.burst(c === 'warm' ? (side ? 'warmth' : 'waft') : c === 'dust' ? 'lint' : 'tick', p, this.up); if (c === 'strike' && !side) this.eyes.shake(0.12);
  }
  /** Пар вдоль обоих бортов, от головы вагона к хвосту; на земле — у самых ног. */
  private hiss(frame: number, side: 0 | 1): void {
    const g = this.roll.groups[frame], d = car(frame); if (!frame || !g || !d) { const m = this.beings.mate; if (side) this.p.set(m!.x, m!.y + 0.35, m!.z); else this.p.copy(this.eyes.pos).addScaledVector(this.eyes.dir, 1.6).setY(this.hero.at.y + 0.3); this.art.fx.burst('vent', this.p, this.up); return; }
    if (side && frame === this.hero.frame) return; // оба в одном вагоне: борт один
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { this.p.set(s * (d.half + 0.12), d.floor + 0.2, 3.6 - i * 2.4).applyMatrix4(g.matrix); this.v.set(s, 0.55, -0.3).transformDirection(g.matrix); this.art.fx.burst('vent', this.p, this.v); }
  }
}
