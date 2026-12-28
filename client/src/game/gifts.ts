/** Что вещи попутчиков делают с миром: свет, пар, движение. Жест начинается по событию, а держится по Ent.fx: вошёл посреди — видишь продолжение, а не жест заново. */
import { Quaternion, Vector3 } from 'three';
import type { Engine } from '../engine/types.ts';
import type { Net } from '../net/types.ts';
import heroes from '@data/heroes.json';
import { Anim, Kind } from '../net/proto.gen.ts';
import type { Art, MonsterView } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { Lamp } from './lamps.ts';
import { Duets } from './duets.ts';
import { bound, dynamo, ember, flare, PUFFS, SHUT, shy, sway } from './gleam.ts';
import type { Rolling } from './trainview.ts';

export const STOKER = 1, RANGER = 2, MEDIC = 3, SIGNAL = 4, WARDEN = 5, RIDER = 6;
const EMBER = 0xff7a2e, COPPER = 0xe08a45, LINEN = 0xf3eee0;
const sec = (who: number): number => heroes.heroes[who - 1]!.duration, NARROW = 0.32, WIDE = heroes.heroes[SIGNAL - 1]!.cone! / NARROW, CLEARING = 107, FLARE = 103, LAMPLIT = 110;
/** Стоит или идёт на своих ногах: руки свободны. Висящему за поручень ладонь к глазам не поднять. */
const FREE = new Set<number>([Anim.idle, Anim.walk, Anim.stare, Anim.stunned, Anim.flee]);
/** Кого манок держит за уши: идёт на звук или стоит к нему лицом. */
const HEARS = (fx: number): boolean => fx === RANGER || fx === 108;
/** Один из двоих: я или напарник. */
interface Bearer { lamp: Lamp; /** секунд от жеста */ t: number; who: number; puff: number; fx: number; /** сколько ещё широкий луч, с */ beam: number; wide: number; /** бинт на запястье */ tied: boolean; /** секунд от вспышки связки */ flash: number; /** уклонился: секунд назад */ slip: number; /** сколько окон уже заперто */ bolt: number }
interface Vector3Like { x: number; y: number; z: number }
interface Tip { tip?(out: Vector3): boolean; wrap?(on: boolean): void }
export class Gifts {
  private readonly pair: readonly [Bearer, Bearer]; private readonly p = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  constructor(private readonly engine: Engine, private readonly net: Net, private readonly art: Art, private readonly beings: Beings, private readonly roll: Rolling, private readonly hero: Hero, private readonly eyes: Eyes, private readonly hands: Tip) {
    const one = (): Bearer => { const lamp = new Lamp(engine); lamp.color = 0xff7a2e; lamp.range = 3.4; lamp.flicker = 0.35; lamp.key = 4; return { lamp, t: Infinity, who: 0, puff: 0, fx: 0, beam: 0, wide: 0, tied: false, flash: 9, slip: 9, bolt: 0 }; }; this.pair = [one(), one()];
    this.duets = new Duets(art, beings, roll, hero, eyes, { mouth: (i, at, way) => this.mouth(i, at, way), palm: (i, at) => { if (i && !this.beings.mate) return false; this.palm(i, at); return true; } });
    beings.lampKs.push(this.lampK);
  }
  private readonly duets: Duets; private readonly lampK = (v: Seen): number => this.duets.lamp(v);
  /** Жест начался: 0 — мой, 1 — напарника. */
  start(side: 0 | 1, who: number): void { const b = this.pair[side]; b.t = 0; b.who = who; b.puff = 0; b.bolt = 0; if (who === SIGNAL) b.beam = sec(SIGNAL); }
  /** Связка: на просеке динамо светит ещё столько же от ответа. */
  answer(n: number, a: 0 | 1, b: 0 | 1): void { this.duets.start(n, a, b); if (n < 6 && n !== 5) this.pair[a].flash = 0; if (n === FLARE - 100) this.pair[b].flash = 0; const d = heroes.pairs[n - 1]; if (d && 100 + n === CLEARING) for (const b of this.pair) if (b.who === SIGNAL) b.beam = Math.max(b.beam, d.duration); }
  /** Во сколько раз луч шире обычного: полуугол 0,32 → 0,5. */
  cone(side: 0 | 1): number { return (1 + (WIDE - 1) * this.pair[side].wide) * (1 + 0.22 * this.duets.wide); }
  /** Сервер отказал: жеста не было. */
  cancel(): void { const b = this.pair[0]; b.t = Infinity; b.beam = 0; }
  update(dt: number): void {
    const s = this.net.state; for (let i = 0; i < 2; i++) {
      const b = this.pair[i]!, e = i ? this.beings.mate?.e : s.entities.get(s.me); b.t += dt; b.flash += dt; b.slip += dt; b.fx = e?.fx ?? 0; if (!e) b.t = Infinity;
      b.beam = Math.max(0, b.beam - dt); if (b.fx === SIGNAL && b.beam <= 0) { b.beam = 0.5; b.t = Infinity; } // вошёл посреди: жеста не видел, луч уже широкий
      b.wide = dynamo(b.who === SIGNAL ? b.t : Infinity, b.beam); const tied = bound(b.tied, b.fx); if (tied !== b.tied) { b.tied = tied; if (i) (this.beings.mate?.partner as Tip | null | undefined)?.wrap?.(tied); else this.hands.wrap?.(tied); }
      if (b.who === RANGER && b.puff === 0 && b.t >= 0.25 && b.t < 1) { b.puff = 1; if (this.mouth(i as 0 | 1, this.p, this.v)) this.art.fx.burst(i ? 'breath' : 'sigh', this.p, this.v); }
      if (b.who === RIDER && b.puff === 0 && b.t >= 0.12 && b.t < 1) { b.puff = 1; if (this.mouth(i as 0 | 1, this.p, this.v)) this.art.fx.burst(i ? 'breath' : 'sigh', this.p, this.v); }
      if (e && b.who === WARDEN && b.t < 4) this.bolts(b, e.frame, i);
      const live = b.fx === STOKER, own = e && (live || b.who === STOKER) ? ember(b.t, live) : 0, lit = b.fx === LAMPLIT && b.tied ? 0.34 : 0, hot = e ? Math.max(own, 1.3 * flare(b.flash), lit) : 0; if (hot > 0) { b.lamp.color = own < hot && b.fx === FLARE ? COPPER : lit === hot ? LINEN : EMBER; b.lamp.range = lit === hot ? 2 : 3.4; }
      // Своя лампа в полуметре от глаз: на улице она светит в туман перед лицом, поэтому слабее, чем у напарника.
      if (hot > 0 || b.lamp.on) { this.palm(i, this.p); this.shine(b.lamp, e?.frame ?? 0, (i ? e?.frame ? 2.6 : 3.4 : e?.frame ? 3.6 : 1.3) * hot, dt); }
      if (own > 0 && b.who === STOKER && b.puff < PUFFS.length && b.t >= PUFFS[b.puff]!) { if (b.t < SHUT + 0.3) this.art.fx.burst(i ? 'warmth' : 'waft', i ? this.v.copy(this.p).addScaledVector(this.up, 0.1) : this.v.copy(this.p).addScaledVector(this.eyes.dir, 0.25), this.up); b.puff++; }
      if (b.who === MEDIC && b.puff === 0 && b.t >= 0.45 && b.t < 1 && e) { b.puff = 1; this.palm(i, this.p); if (!i) this.p.addScaledVector(this.eyes.dir, 0.2); this.art.fx.burst('lint', this.p, this.up); }
    }
    const lamp = this.beings.mate?.lamp; if (lamp) lamp.angle = 0.34 * this.cone(1);
    this.dodge(); this.duets.update(dt); this.heads(); this.squint();
  }
  /** Лампа вещи живёт в осях вагона: свет салона на неё места не жалеет, а сквозь стену она не светит. */
  private shine(l: Lamp, frame: number, goal: number, dt: number): void {
    const g = frame ? this.roll.groups[frame] : undefined; l.parent = g; l.pos.copy(this.p); if (g) g.worldToLocal(l.pos.sub(this.engine.origin)); l.goal = goal; l.update(dt, 16);
  }
  /** Губы и куда дует: свист виден на морозе коротким выдохом. */
  private mouth(i: 0 | 1, out: Vector3, way: Vector3): boolean {
    if (i === 0) { way.copy(this.eyes.dir); out.copy(this.eyes.pos).addScaledVector(way, 0.7); out.y -= 0.24; return true; }
    const m = this.beings.mate; if (!m) return false; const yaw = m.e.wyaw; way.set(Math.sin(yaw), 0.1, Math.cos(yaw)); out.set(m.x, m.y + 1.55, m.z).addScaledVector(way, 0.18); return true;
  }
  /** Засовы: от головы вагона к хвосту, по окну каждые 0,13 с. Стекло у каждого вздрагивает и держит, с рамы летит пыль. */
  private bolts(b: Bearer, frame: number, i: number): void {
    const l = this.roll.sills(frame === 1 ? 2 : frame), f = frame === 1 ? 2 : frame, g = this.roll.groups[f]; if (!g || !frame) { if (b.bolt === 0 && b.t > 0.3) { b.bolt = 1; this.palm(i, this.p); if (!i) this.p.addScaledVector(this.eyes.dir, 0.12); this.art.fx.burst('tick', this.p, this.up); } return; }
    while (b.bolt < l.length && b.t >= 0.25 + b.bolt * 0.13) { const w = l.length - 1 - b.bolt++, q = l[w]!; this.roll.shiver(f, q.z, 2.2, 0.9); this.p.set(q.x - Math.sign(q.x) * 0.07, q.y + q.h * 0.42, q.z).applyMatrix4(g.matrix); this.art.fx.burst('bolt', this.p, this.v.set(-Math.sign(q.x), 0.4, 0).transformDirection(g.matrix)); if (!i && b.bolt % 4 === 1) this.eyes.shake(0.09); }
  }
  /** Защита сработала (What.ability, held): коротко и там, где удар. what — 3 бинт, 5 засов, 6 уход, 12 второй пульс. */
  held(what: number, side: 0 | 1 | -1, frame: number, at: Vector3Like | null): void {
    const fx = this.art.fx; if (at) this.p.set(at.x, at.y, at.z); else if (side >= 0) this.palm(side, this.p); else return;
    if (what === MEDIC) { if (side >= 0) this.palm(side, this.p); if (side === 0) this.p.addScaledVector(this.eyes.dir, 0.15); fx.burst('lint', this.p, this.up); if (side === 0) this.eyes.shake(0.12); }
    else if (what === WARDEN) { const g = this.roll.groups[frame]; if (!g) return; fx.burst('dust', this.p); this.roll.shiver(frame, g.worldToLocal(this.v.copy(this.p).sub(this.engine.origin)).z, 1.8, 0.9); }
    else if (side === -1) return;
    else if (what === RIDER) this.pair[side].slip = 0;
    else { if (this.mouth(side, this.p, this.v)) fx.burst(side ? 'breath' : 'sigh', this.p, this.v); if (side === 0) this.eyes.shake(0.35); }
  }
  /** Старая точка манка: burst — шипит грелка, echo — свист сам собой, на траве только пар. */
  far(burst: boolean, at: Vector3Like): void { this.p.set(at.x, at.y - (burst ? 0.7 : 0), at.z); if (burst) { this.art.fx.burst('vent', this.p, this.up); this.art.fx.burst('warmth', this.p, this.up); } else this.art.fx.burst('breath', this.p, this.up); }
  /** Ушёл от удара: тело качнулось в сторону и вернулось. Ноги стоят, где стояли: дело не прервано. */
  private dodge(): void { const [a, b] = this.pair; this.eyes.lean = sway(a.slip); const k = sway(b.slip), m = this.beings.mate?.root; if (k && m) { m.rotation.z += k * 0.3; m.position.x -= Math.cos(m.rotation.y) * k * 0.12; m.position.z += Math.sin(m.rotation.y) * k * 0.12; } }
  /** Где вещь: своя перед глазами, у напарника в ладони. Всё здесь в настоящих координатах, а матрицы движка сдвинуты на origin. */
  private palm(i: number, out: Vector3): void {
    if (i === 0) { if (this.hands.tip?.(out)) { out.add(this.engine.origin); return; } const e = this.eyes, yaw = this.hero.wyaw; out.copy(e.pos).addScaledVector(e.dir, 0.42); out.x -= Math.cos(yaw) * 0.12; out.z += Math.sin(yaw) * 0.12; out.y -= 0.22; return; }
    const m = this.beings.mate; if (!m) return; const o = m.partner?.socket?.('gift') ?? m.partner?.socket?.('hand_l'); if (o) { o.getWorldPosition(out).add(this.engine.origin); return; }
    const yaw = m.e.wyaw; out.set(m.x + Math.sin(yaw) * 0.32, m.y + 1.12, m.z + Math.cos(yaw) * 0.32);
  }
  /** Место свиста в осях вагона или земли: вагон едет, и точка едет с ним. */
  private readonly call = { on: false, frame: 0, x: 0, y: 0, z: 0 }; private readonly q = new Quaternion();
  whistle(frame: number, x: number, y: number, z: number): void { const c = this.call; c.on = true; c.frame = frame; c.x = x; c.y = y + 1.5; c.z = z; }
  /** Новая глава: где свистели, больше не знаем, и головы смотрят как обычно. */
  forget(): void { this.call.on = false; this.duets.stop(); for (const b of this.pair) { b.t = Infinity; b.beam = 0; } }
  /** Кто идёт на звук, смотрит туда, а не на нас: beings.ts только что повернул голову к камере, здесь её отпускаем. */
  private heads(): void {
    const c = this.call; if (!c.on) return; let any = false; const l = this.beings.list;
    for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind !== Kind.monster || !HEARS(v.e.fx) || !v.root) continue; any = true;
      const m = v.actor as MonsterView | null; if (!m?.look) continue; this.p.set(c.x, c.y, c.z); const g = c.frame ? this.roll.groups[c.frame] : undefined; if (g) g.localToWorld(this.p); else this.p.sub(this.engine.origin); v.root.updateWorldMatrix(true, false);
      this.p.sub(v.root.getWorldPosition(this.v)).applyQuaternion(v.root.getWorldQuaternion(this.q).invert()); m.look(this.p); }
    if (!any && this.pair[0].t > 8 && this.pair[1].t > 8) c.on = false;
  }
  /** Кому светит в лицо, тот прикрывается: 28, 107, 113, 114. */
  private squint(): void { const l = this.beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind === Kind.monster) (v.actor as MonsterView | null)?.shade?.(FREE.has(v.e.anim & 127) ? shy(v.e.fx) : 0); } }
  private readonly v = new Vector3();
  dispose(): void { const l = this.beings.lampKs, i = l.indexOf(this.lampK); if (i >= 0) l.splice(i, 1); for (const b of this.pair) b.lamp.dispose(); }
}
