/** Что вещи попутчиков делают с миром: свет, пар, движение. Жест начинается по событию, а держится по Ent.fx: вошёл посреди — видишь продолжение, а не жест заново. */
import { Quaternion, Vector3, type Group, type Object3D } from 'three';
import { GIFTS, glowing } from '../art/gifts.ts';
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
import { revive } from './scores.ts';
import { bound, dynamo, ember, PUFFS, SHUT, shy, sway, tint } from './gleam.ts';
import type { Rolling } from './trainview.ts';

export const STOKER = 1, RANGER = 2, MEDIC = 3, SIGNAL = 4, WARDEN = 5, RIDER = 6;
const EMBER = 0xff7a2e, COPPER = 0xff7430, BLOOD = 0xd8301c, LINEN = 0xf3eee0, BEAM = 0xf6ecd4, TORCH = 0xf3ead2;
/** Номера связок, у которых свет у рук особый. */ const TRAIL = 1, FLASH = 3, ECHO = 6, QUEUE = 8, LAMP = 10, WARD = 11, PULSE = 12;
const sec = (who: number): number => heroes.heroes[who - 1]!.duration, NARROW = 0.32, WIDE = heroes.heroes[SIGNAL - 1]!.cone! / NARROW, CLEARING = 107;
/** Стоит или идёт на своих ногах: руки свободны. Висящему за поручень ладонь к глазам не поднять. */
const FREE = new Set<number>([Anim.idle, Anim.walk, Anim.stare, Anim.stunned, Anim.flee]);
/** Кого манок держит за уши: идёт на звук или стоит к нему лицом. */
const HEARS = (fx: number): boolean => fx === RANGER || fx === 108;
/** Один из двоих: я или напарник. */
interface Bearer { lamp: Lamp; /** секунд от жеста */ t: number; who: number; puff: number; fx: number; /** сколько ещё широкий луч, с */ beam: number; wide: number; /** бинт на запястье */ tied: boolean; /** уклонился: секунд назад */ slip: number; /** какие засовы уже заперты, по биту */ bolt: number; /** второй пульс спас: секунд назад */ saved: number; /** где свет задержался (связка 14) */ spot: Vector3 }
interface Vector3Like { x: number; y: number; z: number }
interface Tip { tip?(out: Vector3): boolean; wrap?(on: boolean): void }
export class Gifts {
  private readonly pair: readonly [Bearer, Bearer]; private readonly p = new Vector3(); private readonly up = new Vector3(0, 1, 0);
  constructor(private readonly engine: Engine, private readonly net: Net, private readonly art: Art, private readonly beings: Beings, private readonly roll: Rolling, private readonly hero: Hero, private readonly eyes: Eyes, private readonly hands: Tip) {
    const one = (): Bearer => { const lamp = new Lamp(engine); lamp.color = 0xff7a2e; lamp.range = 3.4; lamp.flicker = 0.35; lamp.key = 4; return { lamp, t: Infinity, who: 0, puff: 0, fx: 0, beam: 0, wide: 0, tied: false, slip: 9, bolt: 0, saved: 9, spot: new Vector3() }; }; this.pair = [one(), one()];
    this.duets = new Duets(art, beings, roll, hero, eyes, { mouth: (i, at, way) => this.mouth(i, at, way), palm: (i, at) => { if (i && !this.beings.mate) return false; this.palm(i, at); return true; }, call: (at) => this.called(at), bolts: (f) => { const l = this.roll.latches.get(f === 1 ? 2 : f); if (l) for (let i = 0; i < l.list.length; i++) this.bolt(f === 1 ? 2 : f, i); this.eyes.shake(0.25); } });
    beings.lampKs.push(this.lampK);
  }
  private readonly duets: Duets; private readonly lampK = (v: Seen): number => this.duets.lamp(v);
  /** Жест начался: 0 — мой, 1 — напарника. */
  start(side: 0 | 1, who: number): void { const b = this.pair[side]; b.t = 0; b.who = who; b.puff = 0; b.bolt = 0; if (who === SIGNAL) b.beam = sec(SIGNAL); }
  /** Связка: на просеке динамо светит ещё столько же от ответа. */
  answer(n: number, a: 0 | 1, b: 0 | 1): void { this.duets.start(n, a, b); const d = heroes.pairs[n - 1]; if (d && 100 + n === CLEARING) for (const b of this.pair) if (b.who === SIGNAL) b.beam = Math.max(b.beam, d.duration); }
  /** Репетиция: каждая вещь в тех же материалах, что на поясе у напарника, у моих глаз и в моей руке, когда светится. Иначе первое нажатие собирает шейдеры посреди игры. */
  private shown = false; stage(to: Group): () => Object3D[] {
    const art = this.art; if (this.shown || !art.createHeld) return () => []; this.shown = true; const held: Object3D[] = [], lit: Object3D[] = []; for (const id of GIFTS) if (id) { const v = art.createHeld(id), u = art.createHeld(id), m = art.createProp(id).root; held.push(v, u); lit.push(u, m); to.add(m); }
    return () => { for (const o of lit) glowing(o); return held; };
  }
  /** Шейдеры собраны у всех шести, а сетки и картинки нужны двоим: остальное с видеокарты снимаем, на айпаде каждый мегабайт на счету. Сменился человек — его вещь зальётся сама, собирать уже нечего. Прежний напарник ещё кадр-другой на сцене со старой вещью, поэтому снимаем и тогда, когда вышла новая фигура. */
  private worn = -1; private figure: unknown = null; private spare(): void {
    const s = this.net.state; let mine = 0, other = 0; for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id === s.me) mine = m.who; else other = m.who; } const now = mine * 8 + other, view = this.beings.mate?.partner ?? null; if (!this.shown || (now === this.worn && view === this.figure)) return;
    this.worn = now; this.figure = view; this.art.rest?.(GIFTS.filter((id, i) => id && i !== mine && i !== other), []);
  }
  /** Во сколько раз луч шире обычного: полуугол 0,32 → 0,5. */
  cone(side: 0 | 1): number { return (1 + (WIDE - 1) * this.pair[side].wide) * (1 + 0.35 * this.duets.now.wide); }
  /** Связка ведёт и фонари: во сколько раз ярче и какого цвета мой луч. */ get beam(): number { return this.duets.now.beam; } get beamTint(): number { return tint(BEAM, COPPER, this.duets.now.copper); }
  /** Сервер отказал: жеста не было. */
  cancel(): void { const b = this.pair[0]; b.t = Infinity; b.beam = 0; }
  update(dt: number): void {
    this.spare(); const s = this.net.state; for (let i = 0; i < 2; i++) {
      const b = this.pair[i]!, e = i ? this.beings.mate?.e : s.entities.get(s.me); b.t += dt; b.slip += dt; b.saved += dt; b.fx = e?.fx ?? 0; if (!e) b.t = Infinity;
      b.beam = Math.max(0, b.beam - dt); if (b.fx === SIGNAL && b.beam <= 0) { b.beam = 0.5; b.t = Infinity; } // вошёл посреди: жеста не видел, луч уже широкий
      b.wide = dynamo(b.who === SIGNAL ? b.t : Infinity, b.beam); const tied = bound(b.tied, b.fx); if (tied !== b.tied) { b.tied = tied; if (i) (this.beings.mate?.partner as Tip | null | undefined)?.wrap?.(tied); else this.hands.wrap?.(tied); }
      if (b.who === RANGER && b.puff === 0 && b.t >= 0.25 && b.t < 1) { b.puff = 1; if (this.mouth(i as 0 | 1, this.p, this.v)) this.art.fx.burst(i ? 'huff' : 'sigh', this.p, this.v); }
      if (b.who === RIDER && b.puff === 0 && b.t >= 0.12 && b.t < 1) { b.puff = 1; if (this.mouth(i as 0 | 1, this.p, this.v)) this.art.fx.burst(i ? 'huff' : 'sigh', this.p, this.v); }
      if (e && b.who === WARDEN && b.t < 4) this.bolts(b, e.frame, i);
      const now = this.duets.now, n = this.duets.n, low = i === this.duets.low, live = b.fx === STOKER, own = e && (live || b.who === STOKER) ? ember(b.t, live) : 0, pairs = e ? low ? now.low : now.high : 0, late = e ? now.trail : 0, alive = e ? revive(b.saved) : 0, hot = Math.max(own, pairs, late, alive);
      if (hot > 0) { b.lamp.color = alive > 0 ? BLOOD : late > 0 ? TORCH : pairs < own ? EMBER : n === FLASH ? COPPER : n === ECHO || n === LAMP || n === WARD || n === QUEUE ? LINEN : n === PULSE ? BLOOD : EMBER; b.lamp.range = n === QUEUE && pairs > own ? 7 : late > 0 || n === FLASH ? 4.5 : 3.4; }
      // Своя лампа в полуметре от глаз: на улице она светит в туман перед лицом, поэтому слабее, чем у напарника.
      if (hot > 0 || b.lamp.on) {
        this.palm(i, this.p); let f = e?.frame ?? 0, k = i ? f ? 2.6 : 3.4 : f ? 3.6 : 1.3;
        if (late > 0) { k = 2.2; this.linger(b, i, dt); } else if (n === TRAIL && low && pairs > 0 && this.called(this.v)) { const w = Math.min(1, this.duets.t / 0.5); this.v.y -= 1.1; this.p.lerp(this.v, w); if (w > 0.5) f = this.call.frame; k += (4.5 - k) * w; } // жар ушёл на место свиста
        else if (n === QUEUE && pairs > own) { if (f) { k *= i ? 0.1 : 0.9; b.lamp.range = 4.5; } else k *= 2.4; } // искра бьёт на всю очередь; в вагоне стены рядом, и там щёлкает сам свет
        // Знак только у меня, а я себя не вижу: свет стоит впереди, над верхним краем кадра, и ложится на друга. В кадре лампе нельзя: в тумане вокруг неё висит светлый комок.
        if (!i && !f && (alive > 0 || (n !== TRAIL && pairs > 0 && (low ? now.high : now.low) === 0))) { const yaw = this.hero.wyaw; this.p.set(this.eyes.pos.x + Math.sin(yaw) * 0.9, this.eyes.pos.y + 0.9, this.eyes.pos.z + Math.cos(yaw) * 0.9); if (n !== QUEUE) k = 6; b.lamp.range = Math.max(b.lamp.range, 5); }
        if (alive > 0) { k *= f ? 2.4 : 1.6; b.lamp.range = 5; } // тёмно-красный сам по себе тусклый
        this.shine(b.lamp, f, k * hot, dt); }
      if (own > 0 && b.who === STOKER && b.puff < PUFFS.length && b.t >= PUFFS[b.puff]!) { this.palm(i, this.p); if (b.t < SHUT + 0.3) this.art.fx.burst(i ? 'warmth' : 'waft', i ? this.v.copy(this.p).addScaledVector(this.up, 0.1) : this.v.copy(this.p).addScaledVector(this.eyes.dir, 0.25), this.up); b.puff++; }
    }
    const m = this.beings.mate, lamp = m?.lamp; this.beings.beamK = this.duets.now.beam; if (lamp) { lamp.angle = 0.34 * this.cone(1); lamp.color = tint(TORCH, COPPER, this.duets.now.copper); }
    this.latches(); this.resume(); this.dodge(); this.duets.update(dt); this.heads(); this.squint();
  }
  /** Лампа вещи живёт в осях вагона: свет салона на неё места не жалеет, а сквозь стену она не светит. */
  private shine(l: Lamp, frame: number, goal: number, dt: number): void {
    const g = frame ? this.roll.groups[frame] : undefined; l.parent = g; l.pos.copy(this.p); if (g) g.worldToLocal(l.pos.sub(this.engine.origin)); l.goal = goal; l.update(dt, 16);
  }
  /** Связка по Ent.fx: событие мы могли не застать. */
  private resume(): void { const [a, b] = this.pair, fx = a.fx > 100 ? a.fx : b.fx > 100 ? b.fx : 100, n = fx > 115 ? 0 : fx - 100, d = heroes.pairs[n - 1]; let mine = 0; if (d) { const s = this.net.state; for (let i = 0; i < s.mates.length; i++) if (s.mates[i]!.id === s.me) mine = s.mates[i]!.who; } const low = d && d.a !== mine ? 1 : 0; this.duets.join(n, low, low ? 0 : 1); }
  /** Связка 14: свет не гаснет там, откуда увели луч, а догоняет его секунду. */
  private linger(b: Bearer, i: number, dt: number): void {
    const m = this.beings.mate, l = m?.lamp; if (i === 0) this.v.copy(this.eyes.pos).addScaledVector(this.eyes.dir, 2.6); else if (l) this.v.copy(l.pos).addScaledVector(l.dir, 2.6); else return;
    if (b.spot.distanceToSquared(this.v) > 64) b.spot.copy(this.v); b.spot.lerp(this.v, 1 - Math.exp(-dt * 1.6)); this.p.copy(b.spot);
  }
  /** Место свиста в мире. */
  private called(out: Vector3): boolean { const c = this.call, g = c.frame ? this.roll.groups[c.frame] : undefined; if (!c.x && !c.z) return false; out.set(c.x, c.y, c.z); if (g) out.applyMatrix4(g.matrix); return true; }
  /** Губы и куда дует: свист виден на морозе коротким выдохом. */
  private mouth(i: 0 | 1, out: Vector3, way: Vector3): boolean {
    if (i === 0) { way.copy(this.eyes.dir); const yaw = this.hero.wyaw, c = Math.cos(yaw), n = Math.sin(yaw); out.copy(this.eyes.pos).addScaledVector(way, 1); out.x += c * 0.3; out.z -= n * 0.3; out.y -= 0.14; way.x += c * 0.45; way.z -= n * 0.45; way.y += 0.4; way.normalize(); return true; }
    const m = this.beings.mate; if (!m) return false; const yaw = m.e.wyaw; const n = Math.sin(yaw), c = Math.cos(yaw); /* вбок и вверх, мимо лица: видно и спереди, и со спины, над плечом */ way.set(n * 0.35 + c * 0.55, 0.75, c * 0.35 - n * 0.55); out.set(m.x + n * 0.16 + c * 0.2, m.y + 1.5, m.z + c * 0.16 - n * 0.2); way.normalize(); return true;
  }
  /** Засовы: от головы вагона к хвосту, по паре окон каждые 0,24 с. Пруток падает в скобы, с них же искры, стекло вздрагивает и держит. */
  private bolts(b: Bearer, frame: number, i: number): void {
    const f = frame === 1 ? 2 : frame, l = this.roll.latches.get(f); if (!l || !frame) { if (b.bolt === 0 && b.t > 0.3) { b.bolt = 1; this.palm(i, this.p); if (!i) this.p.addScaledVector(this.eyes.dir, 0.12); this.art.fx.burst('tick', this.p, this.up); } return; }
    for (let k = 0; k < l.list.length; k++) if ((b.bolt & (1 << k)) === 0 && b.t >= l.when(k)) { b.bolt |= 1 << k; this.bolt(f, k); if (!i) this.eyes.shake(0.05); }
  }
  /** Один засов встал на место. */
  private bolt(f: number, k: number): void {
    const l = this.roll.latches.get(f)!, q = l.list[k]!, g = this.roll.groups[f]!; l.set(k, true); if (q.axis === 2) this.roll.shiver(f, q.z, 2.2, 0.9);
    for (const s of [-1, 1]) { this.p.set(q.x + q.nx * 0.04, q.y, q.z + q.nz * 0.04); this.p.setComponent(q.axis, this.p.getComponent(q.axis) + s * q.reach); this.art.fx.burst('bolt', this.p.applyMatrix4(g.matrix), this.v.set(q.nx, 0.5, q.nz).transformDirection(g.matrix)); }
  }
  /** Заперто, пока вещь или связка 11 действуют; потом засовы сами отходят. После обрыва они уже стоят закрытыми. */
  private latches(): void {
    for (const [f, l] of this.roll.latches) {
      let hold = 0; for (let i = 0; i < 2; i++) { const b = this.pair[i]!, at = i ? this.beings.mate?.e.frame ?? 0 : this.hero.frame; if (!at || (at === 1 ? 2 : at) !== f) continue; if (b.who === WARDEN && b.t < 4) hold = Math.max(hold, 1); else if (b.fx === WARDEN || this.duets.n === WARD) hold = 2; }
      if (hold !== 1) for (let k = 0; k < l.list.length; k++) if (l.list[k]!.shut !== hold > 0 && !(this.duets.n === WARD && this.duets.t < 1)) l.set(k, hold > 0, hold > 0);
    }
  }
  /** Защита сработала (What.ability, held): коротко и там, где удар. what — 3 бинт, 5 засов, 6 уход, 12 второй пульс. */
  held(what: number, side: 0 | 1 | -1, frame: number, at: Vector3Like | null): void {
    const fx = this.art.fx; if (at) this.p.set(at.x, at.y, at.z); else if (side >= 0) this.palm(side, this.p); else return;
    // Бинт принял удар: клочья ваты у руки, их видит и напарник.
    if (what === MEDIC) { if (side >= 0) { this.palm(side, this.p); if (!side) this.p.addScaledVector(this.eyes.dir, 0.35); fx.burst(side ? 'lint' : 'fluff', this.p, this.up); } if (side === 0) this.eyes.shake(0.2); }
    else if (what === WARDEN) { const g = this.roll.groups[frame]; if (!g) return; fx.burst('dust', this.p); fx.burst('tick', this.p, this.up); this.roll.shiver(frame, g.worldToLocal(this.v.copy(this.p).sub(this.engine.origin)).z, 1.8, 0.9); }
    else if (side === -1) return;
    else if (what === RIDER) this.pair[side].slip = 0;
    else { this.pair[side].saved = 0; if (this.mouth(side, this.p, this.v)) fx.burst(side ? 'huff' : 'sigh', this.p, this.v); if (side === 0) this.eyes.shake(0.35); }
  }
  /** Старая точка манка: burst — шипит грелка, echo — свист сам собой, на траве только пар. */
  far(burst: boolean, at: Vector3Like): void { this.p.set(at.x, at.y - (burst ? 0.7 : 0), at.z); if (burst) { this.art.fx.burst('blaze', this.p, this.up); } else this.art.fx.burst('breath', this.p, this.up); }
  /** Ушёл от удара: тело качнулось в сторону и вернулось. Ноги стоят, где стояли: дело не прервано. */
  private dodge(): void { const [a, b] = this.pair; this.eyes.lean = sway(a.slip); const k = sway(b.slip), m = this.beings.mate?.root; if (k && m) { m.rotation.z += k * 0.42; m.position.x -= Math.cos(m.rotation.y) * k * 0.22; m.position.z += Math.sin(m.rotation.y) * k * 0.22; } const up = this.duets.now.chest; if (up && m) { m.rotation.x -= up * 0.16; } }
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
    const c = this.call, all = this.duets.now.heads; if (!c.on && !all) return; let any = false; const l = this.beings.list;
    for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind !== Kind.monster || !v.root || !(HEARS(v.e.fx) || (all && FREE.has(v.e.anim & 127)))) continue; any = true;
      const m = v.actor as MonsterView | null; if (!m?.look) continue; if (all < 0) { m.look(this.p.set(0, 0.35, 0.7)); continue; } // очередь: стоят, опустив головы
      if (!this.called(this.p)) continue; this.p.sub(this.engine.origin); v.root.updateWorldMatrix(true, false);
      this.p.sub(v.root.getWorldPosition(this.v)).applyQuaternion(v.root.getWorldQuaternion(this.q).invert()); m.look(this.p); }
    if (!any && this.pair[0].t > 8 && this.pair[1].t > 8) c.on = false;
  }
  /** Кому светит в лицо, тот прикрывается: 28, 107, 113, 114. */
  private squint(): void { const l = this.beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind === Kind.monster) (v.actor as MonsterView | null)?.shade?.(FREE.has(v.e.anim & 127) ? shy(v.e.fx) : 0); } }
  private readonly v = new Vector3();
  dispose(): void { const l = this.beings.lampKs, i = l.indexOf(this.lampK); if (i >= 0) l.splice(i, 1); for (const b of this.pair) b.lamp.dispose(); }
}
