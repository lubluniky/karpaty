/** Ночные события (Fx 20–28) и всё, как чужие терпят свет: вид идёт за Ent.fx, поэтому после обрыва он тот же. Таблица — data/STATE.md. Своих ламп на это одна, у сундука, света в кадре от неё не прибавляется: мест у движка столько же. */
import { Vector3 } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim, Kind } from '../net/proto.gen.ts';
import type { Art, Audio, MonsterView } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import { drum, sag, shy, steady } from './gleam.ts';
import type { Eyes } from './camera.ts';
import { Lamp } from './lamps.ts';
import type { Rolling } from './trainview.ts';

interface Mark { id: number; fx: number; t: number; /** сколько ударов уже было */ beat: number; seen: number }
/** Стоит или идёт на своих ногах: руки свободны. Висящему за поручень ладонь к глазам не поднять. */
const FREE = new Set<number>([Anim.idle, Anim.walk, Anim.stare, Anim.stunned, Anim.flee]);
/** Как часто дребезжит, с: те же паузы, что в audio/heroes.ts. */
const EVERY: Record<number, number> = { 20: 2.6, 21: 3.4, 22: 3.1 }, ONCE = new Set([25, 27, 28]);
export class Night {
  private readonly marks = new Map<number, Mark>(); private readonly lid: Lamp; private readonly p = new Vector3(); private readonly up = new Vector3(0, 1, 0); private n = 0; private live = false; private age = 0;
  constructor(engine: Engine, private readonly art: Art, private readonly audio: Audio, private readonly beings: Beings, private readonly roll: Rolling, private readonly eyes: Eyes) { this.lid = new Lamp(engine); this.lid.range = 1.7; this.lid.key = 2; }
  /** Во сколько раз лампа ярче своей обычной силы. Зовёт beings.ts, пока ставит плафон. */
  lamp(v: Seen): number { const m = this.marks.get(v.id); return !m ? 1 : m.fx === 26 ? sag(m.t, v.id) : m.fx === 27 ? steady(m.t) : 1; }
  /** Связь вернулась или началась глава: что уже идёт, звучит дальше, а разовых ударов прошлого не повторяем. */
  forget(): void { this.age = 0; }
  update(dt: number, open: boolean): void {
    if (open !== this.live) { this.live = open; if (open) this.age = 0; } this.age += dt; this.n++; let chest: Seen | null = null; const l = this.beings.list;
    for (let i = 0; i < l.length; i++) {
      const v = l[i]!, fx = v.e.fx; if (v.kind === Kind.monster) (v.actor as MonsterView | null)?.shade?.(FREE.has(v.e.anim & 127) ? shy(fx) : 0);
      const night = fx >= 20 && fx <= 28; let m = this.marks.get(v.id); if (!night) { if (m) { this.marks.delete(v.id); this.audio.night?.(0, this.at(v)); } continue; }
      if (!m) this.marks.set(v.id, m = { id: v.id, fx: 0, t: 0, beat: -1, seen: 0 }); m.seen = this.n;
      if (m.fx !== fx) { const late = this.age < 0.5; m.fx = fx; m.t = late ? 1e3 : 0; m.beat = -1; if (!late || !ONCE.has(fx)) this.audio.night?.(fx, this.at(v)); if (fx === 25 && !late) this.strike(v); }
      m.t += dt; if (fx === 21 || fx === 22) { if (!chest || v.d2 < chest.d2) chest = v; } if (v.d2 < 400) this.show(v, m);
    }
    if (this.marks.size) for (const m of this.marks.values()) if (m.seen !== this.n) this.marks.delete(m.id); this.box(chest, dt);
  }
  /** Середина вещи в мире: у окна и лампы это и есть её место. */
  private at(v: Seen): { x: number; y: number; z: number } { return { x: v.x, y: v.y, z: v.z }; }
  private show(v: Seen, m: Mark): void {
    const every = EVERY[m.fx], e = v.e; if (every) {
      const k = Math.floor(m.t / every), t = m.t % every, shake = drum(t); if (v.prop && v.root) { v.root.rotation.z += Math.sin(t * 71) * 0.012 * shake; v.root.rotation.x += Math.sin(t * 57 + 1) * 0.008 * shake; }
      if (k !== m.beat && m.t < 900) { m.beat = k; this.p.set(v.x, v.y + (m.fx === 20 ? 0.9 : 0.12), v.z); this.art.fx.burst(m.fx === 21 ? 'puff' : 'tick', this.p, this.up); } return;
    }
    if (m.fx === 23 || m.fx === 24) {
      // 23: пятно растёт от ладони до полуметра; 24: сжимается в точку. Стекло сохнет само, мы только подпитываем середину.
      const k = Math.floor(m.t / 0.35); if (k === m.beat) return; m.beat = k; const r = m.fx === 23 ? Math.min(0.24, 0.07 + m.t * 0.018) : Math.max(0.05, 0.2 - m.t * 0.05); this.roll.breath(e.frame, e.x, e.y - 0.06, e.z, r, m.fx === 23 ? 0.95 : 0.7);
      if (m.fx === 23 && k % 7 === 3) this.roll.shiver(e.frame, e.z, 0.35, 0.5); return;
    }
    if (m.fx === 26) { const k = Math.floor(m.t / 1.9); if (k !== m.beat) { m.beat = k; if (k > 0) { this.p.set(v.x, v.y - 0.12, v.z); this.art.fx.burst('tick', this.p); } } }
  }
  /** Рама приняла удар: стекло вздрогнуло, с дерева слетела пыль, вблизи это чувствуется и телом. */
  private strike(v: Seen): void { const e = v.e; this.roll.shiver(e.frame, e.z, 1.6, 0.8); this.p.set(v.x, v.y + 0.3, v.z); this.art.fx.burst('dust', this.p, this.up); if (v.d2 < 25) this.eyes.shake(0.22); }
  /** Отсвет на крышке ближнего сундука: в салоне тёплый, как от лампы, в мастерской холодный, на скобе. */
  private box(v: Seen | null, dt: number): void {
    const l = this.lid, m = v && this.marks.get(v.id); if (v && m) { const e = v.e; l.parent = this.roll.groups[e.frame]; l.color = m.fx === 21 ? 0xffb066 : 0xa9c8f2; l.pos.set(e.x - Math.sign(e.x) * 0.34, e.y + 0.42, e.z); l.goal = 0.75 + 0.6 * drum(m.t % EVERY[m.fx]!) + 0.15 * Math.sin(m.t * 1.7); } else l.goal = 0;
    if (l.goal || l.on) l.update(dt, 7);
  }
  dispose(): void { this.lid.dispose(); this.marks.clear(); }
}
