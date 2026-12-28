/** Что вещи попутчиков делают с миром: свет, пар, движение. Жест начинается по событию, а держится по Ent.fx: вошёл посреди — видишь продолжение, а не жест заново. */
import { Quaternion, Vector3 } from 'three';
import type { Engine } from '../engine/types.ts';
import type { Net } from '../net/types.ts';
import heroes from '@data/heroes.json';
import { Kind } from '../net/proto.gen.ts';
import type { Art, MonsterView } from './art.ts';
import type { Beings } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { Lamp } from './lamps.ts';
import { smooth } from './math.ts';
import type { Rolling } from './trainview.ts';

export const STOKER = 1, RANGER = 2, MEDIC = 3, SIGNAL = 4;
const sec = (who: number): number => heroes.heroes[who - 1]!.duration, NARROW = 0.32, WIDE = heroes.heroes[SIGNAL - 1]!.cone! / NARROW, CLEARING = 107;
/** Кого манок держит за уши: идёт на звук или стоит к нему лицом. */
const HEARS = (fx: number): boolean => fx === RANGER || fx === 108;
/** Крышка грелки, с: когда откинулась и когда закрылась (clips.warmer_use в hands-gifts.json). Дальше светят прогретые дырочки. */
const OPEN = 0.22, SHUT = 0.88, PUFFS = [0.24, 0.42, 0.66];
/** Отсвет грелки 0–1. t — секунды от жеста (Infinity: жеста не видели), live — вещь ещё действует. */
export function ember(t: number, live: boolean): number {
  const rest = live ? 0.3 : 0; if (!Number.isFinite(t)) return rest; if (t < OPEN) return 0;
  const lid = smooth(OPEN, OPEN + 0.12, t) * (1 - smooth(SHUT - 0.1, SHUT + 0.25, t)); return Math.max(lid, rest * smooth(OPEN, SHUT, t), 0.3 * (1 - smooth(SHUT, 2.5, t)) * smooth(OPEN, SHUT, t));
}

/** Динамо 0–1: рычаг раскручивает луч за полсекунды толчками, в конце он так же мягко сужается. left — сколько ещё светит широко. */
export function dynamo(t: number, left: number): number {
  if (left <= 0) return 0; const up = Number.isFinite(t) ? smooth(0.1, 0.75, t) + 0.09 * Math.sin(t * 19) * smooth(0.1, 0.3, t) * (1 - smooth(0.5, 1.1, t)) : 1; return Math.max(0, Math.min(1, up)) * smooth(0, 0.45, left);
}
/** Один из двоих: я или напарник. */
interface Bearer { lamp: Lamp; /** секунд от жеста */ t: number; who: number; puff: number; fx: number; /** сколько ещё широкий луч, с */ beam: number; wide: number; /** сколько ещё бинт на запястье, с */ tied: number; wrapped: boolean }
interface Tip { tip?(out: Vector3): boolean; wrap?(on: boolean): void }
export class Gifts {
  private readonly pair: readonly [Bearer, Bearer]; private readonly p = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  constructor(engine: Engine, private readonly net: Net, private readonly art: Art, private readonly beings: Beings, private readonly roll: Rolling, private readonly hero: Hero, private readonly eyes: Eyes, private readonly hands: Tip) {
    const one = (): Bearer => { const lamp = new Lamp(engine); lamp.color = 0xff7a2e; lamp.range = 3.4; lamp.flicker = 0.35; return { lamp, t: Infinity, who: 0, puff: 0, fx: 0, beam: 0, wide: 0, tied: 0, wrapped: false }; }; this.pair = [one(), one()];
  }
  /** Жест начался: 0 — мой, 1 — напарника. */
  start(side: 0 | 1, who: number): void { const b = this.pair[side]; b.t = 0; b.who = who; b.puff = 0; if (who === SIGNAL) b.beam = sec(SIGNAL); }
  /** Связка: на просеке динамо светит ещё столько же от ответа, санитарный вагон — бинт обоим. */
  answer(n: number): void { const d = heroes.pairs[n - 1]; if (!d) return; for (const b of this.pair) { if (100 + n === CLEARING && b.who === SIGNAL) b.beam = Math.max(b.beam, d.duration); if (n === 11) b.tied = Math.max(b.tied, d.duration); } }
  /** Кому достался бинт. Пропустил первый удар — его больше нет. */
  tie(side: 0 | 1, on: boolean): void { this.pair[side].tied = on ? Math.max(this.pair[side].tied, sec(MEDIC)) : 0; }
  /** Во сколько раз луч шире обычного: полуугол 0,32 → 0,5. */
  cone(side: 0 | 1): number { return 1 + (WIDE - 1) * this.pair[side].wide; }
  /** Сервер отказал: жеста не было. */
  cancel(): void { const b = this.pair[0]; b.t = Infinity; b.beam = 0; }
  update(dt: number): void {
    const s = this.net.state; for (let i = 0; i < 2; i++) {
      const b = this.pair[i]!, e = i ? this.beings.mate?.e : s.entities.get(s.me); b.t += dt; b.fx = e?.fx ?? 0; if (!e) b.t = Infinity;
      b.beam = Math.max(0, b.beam - dt); if (b.fx === SIGNAL && b.beam <= 0) { b.beam = 0.5; b.t = Infinity; } // вошёл посреди: жеста не видел, луч уже широкий
      b.wide = dynamo(b.who === SIGNAL ? b.t : Infinity, b.beam); b.tied = Math.max(0, b.tied - dt); const tied = b.tied > 0; if (tied !== b.wrapped) { b.wrapped = tied; if (i) (this.beings.mate?.partner as Tip | null | undefined)?.wrap?.(tied); else this.hands.wrap?.(tied); }
      if (b.who === RANGER && b.puff === 0 && b.t >= 0.25 && b.t < 1) { b.puff = 1; this.mouth(i, this.p, this.v); this.art.fx.burst('breath', this.p, this.v); }
      const live = b.fx === STOKER, hot = e && (live || b.who === STOKER) ? ember(b.t, live) : 0;
      if (hot > 0 || b.lamp.on) { this.palm(i, this.p); this.shine(b.lamp, e?.frame ?? 0, 2.6 * hot, dt); }
      if (hot > 0 && b.who === STOKER && b.puff < PUFFS.length && b.t >= PUFFS[b.puff]!) { if (b.t < SHUT + 0.3) this.art.fx.burst('warmth', this.p, this.up); b.puff++; }
    }
    const lamp = this.beings.mate?.lamp; if (lamp) lamp.angle = 0.34 * this.cone(1);
    this.heads();
  }
  /** Лампа вещи живёт в осях вагона: свет салона на неё места не жалеет, а сквозь стену она не светит. */
  private shine(l: Lamp, frame: number, goal: number, dt: number): void {
    const g = frame ? this.roll.groups[frame] : undefined; l.parent = g; l.pos.copy(this.p); if (g) g.worldToLocal(l.pos); l.goal = goal; l.update(dt, 16);
  }
  /** Губы и куда дует: свист виден на морозе коротким выдохом. */
  private mouth(i: number, out: Vector3, way: Vector3): void {
    if (i === 0) { way.copy(this.eyes.dir); out.copy(this.eyes.pos).addScaledVector(way, 0.3); out.y -= 0.12; return; }
    const m = this.beings.mate; if (!m) return; const yaw = m.e.wyaw; way.set(Math.sin(yaw), 0.1, Math.cos(yaw)); out.set(m.x, m.y + 1.55, m.z).addScaledVector(way, 0.18);
  }
  /** Где вещь: своя перед глазами, у напарника в ладони. */
  private palm(i: number, out: Vector3): void {
    if (i === 0) { if (this.hands.tip?.(out)) return; const e = this.eyes, yaw = this.hero.wyaw; out.copy(e.pos).addScaledVector(e.dir, 0.42); out.x -= Math.cos(yaw) * 0.12; out.z += Math.sin(yaw) * 0.12; out.y -= 0.22; return; }
    const m = this.beings.mate; if (!m) return; const o = m.partner?.socket?.('gift') ?? m.partner?.socket?.('hand_l'); if (o) { o.getWorldPosition(out); return; }
    const yaw = m.e.wyaw; out.set(m.x + Math.sin(yaw) * 0.32, m.y + 1.12, m.z + Math.cos(yaw) * 0.32);
  }
  /** Место свиста в осях вагона или земли: вагон едет, и точка едет с ним. */
  private readonly call = { on: false, frame: 0, x: 0, y: 0, z: 0 }; private readonly q = new Quaternion();
  whistle(frame: number, x: number, y: number, z: number): void { const c = this.call; c.on = true; c.frame = frame; c.x = x; c.y = y + 1.5; c.z = z; }
  /** Новая глава: где свистели, больше не знаем, и головы смотрят как обычно. */
  forget(): void { this.call.on = false; for (const b of this.pair) { b.t = Infinity; b.beam = b.tied = 0; } }
  /** Кто идёт на звук, смотрит туда, а не на нас: beings.ts только что повернул голову к камере, здесь её отпускаем. */
  private heads(): void {
    const c = this.call; if (!c.on) return; let any = false; const l = this.beings.list;
    for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind !== Kind.monster || !HEARS(v.e.fx) || !v.root) continue; any = true;
      const m = v.actor as MonsterView | null; if (!m?.look) continue; this.p.set(c.x, c.y, c.z); const g = c.frame ? this.roll.groups[c.frame] : undefined; if (g) g.localToWorld(this.p); v.root.updateWorldMatrix(true, false);
      this.p.sub(v.root.getWorldPosition(this.v)).applyQuaternion(v.root.getWorldQuaternion(this.q).invert()); m.look(this.p); }
    if (!any && this.pair[0].t > 8 && this.pair[1].t > 8) c.on = false;
  }
  private readonly v = new Vector3();
  dispose(): void { for (const b of this.pair) b.lamp.dispose(); }
}
