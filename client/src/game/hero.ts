/** Свой герой от первого лица. Живёт в координатах своей системы отсчёта: мир или вагон. Движение считает клиент, сервер проверяет разумность. */
import { Anim } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import { HERO } from './data.ts';
import { clamp, ease, lerp, smooth, turn } from './math.ts';
import { CARS, TRAIN, car, pushOutside, slideInside, toLocal, toWorld, type Ladder, type Pose, type Step, type V3 } from './train.ts';

export const WALK = 3.2, RUN = 5.4, EYE = 1.62, LOW = 1.0, SAT = 1.15; // SAT — глаза сидящего, то же число у сервера: data/chapters/ch3.json, inspector.eye
const R = 0.32, NEAR = 0.7, /** Поезд стоит, м/с. */ STAND = 0.3;
/** Полы построек: пока мир без них, стоим на земле. */
type Floors = Omit<World, 'slide' | 'floor'> & { slide(x: number, z: number, dx: number, dz: number, r: number, out: { x: number; z: number }, y?: number): void; floor?(x: number, z: number, y: number): number };
export type HopKind = 'board' | 'alight' | 'cross' | 'climb' | 'descend';
/** Что можно сделать ногами прямо сейчас: подсказка для умной кнопки. */
export interface Leap { kind: HopKind; frame: number; x: number; y: number; z: number; roof: boolean; /** Лестница, по которой лезем, и смотрят ли прямо на неё или на люк: тогда она главнее двери рядом. */ rail: Ladder | null; sure: boolean }

export class Hero {
  frame = 0; x = 0; y = 0; z = 0;
  /** Взгляд в системе отсчёта frame. pitch > 0 — вверх. */
  yaw = 0; pitch = 0;
  vx = 0; vz = 0; private vy = 0;
  speed = 0; roof = false;
  /** 0 стоит, 1 присел. */
  crouch = 0; down = false; /** Руки заняты вдвоём одним делом: ноги стоят, напарник не толкает. */ still = false;
  /** Сидит на лавке, 0–1, и куда она смотрит. */ sit = 0; sitYaw = 0;
  /** Подошвы и взгляд в мире на этот кадр. */
  readonly at: V3 = { x: 0, y: 0, z: 0 }; wyaw = 0;
  anim: number = Anim.idle; beat = 0;
  way = 0; water = 0; tired = false; breath = 0;
  /** Толчок при приземлении, 0–1: просадка камеры. */
  thud = 0;
  /** Прыжок на подножку, лестница, переход через сцепку: 0–1 или −1. */
  hop = -1; private hopTime = 0.5; private hopKind: HopKind = 'board'; private readonly from: V3 = { x: 0, y: 0, z: 0 }; private readonly goal: V3 = { x: 0, y: 0, z: 0 }; private arc = 0; private goalRoof = false; private was = 0; private shaft: readonly [number, number] | null = null;
  private bench: { x: number; z: number } | null = null; private back = 0; private leanOut = 0; private ground = 0;
  readonly leap: Leap = { kind: 'board', frame: 0, x: 0, y: 0, z: 0, roof: false, rail: null, sure: false }; canLeap = false;
  private busyLeft = 0; private busyAnim = 0; private slow = 1;
  private readonly to = { x: 0, z: 0 }; private readonly l: V3 = { x: 0, y: 0, z: 0 };
  /** Напарник: от него мягко отодвигаемся. */
  other: { frame: number; x: number; z: number } | null = null;
  onHop: ((k: HopKind) => void) | null = null; onLand: ((power: number) => void) | null = null;

  place(frame: number, x: number, y: number, z: number, yaw: number, poses: readonly Pose[], world: World | null): void {
    this.frame = frame; this.x = x; this.z = z; this.yaw = yaw; this.pitch = 0; this.vx = this.vz = this.vy = this.speed = 0; this.hop = -1; this.shaft = null; this.busyLeft = 0;
    const d = car(frame); this.roof = !!d && y > d.roof - 0.4; this.ground = d || !world ? 0 : world.height(x, z);
    this.y = d ? (this.roof ? d.roof : d.floor) : this.ground + Math.max(0, y);
    this.sync(poses);
  }
  /** Все ли числа — числа. */
  get sound(): boolean { return Number.isFinite(this.x + this.y + this.z + this.yaw + this.pitch + this.crouch + this.thud + this.breath + this.way + this.speed + this.at.x + this.at.y + this.at.z); }
  /** Забыть накопленное, кроме места: после поломки в нём могут быть не числа. */
  reset(): void { this.crouch = this.thud = this.breath = this.way = this.water = this.speed = this.leanOut = 0; this.canLeap = false; }
  play(anim: number, time: number, slow = 0.6): void { this.busyAnim = anim; this.busyLeft = time; this.slow = slow; this.beat++; }
  keep(anim: number, time: number): void { if (this.busyAnim !== anim || this.busyLeft <= 0) this.play(anim, time, 1); else this.busyLeft = time; }
  /** Лезем, держась руками: 1 вверх, -1 вниз, 0 — руки свободны. */
  get rung(): number { return this.hop < 0 ? 0 : this.hopKind === 'climb' ? 1 : this.hopKind === 'board' ? 2 : this.hopKind === 'descend' ? -1 : 0; }
  get busy(): boolean { return this.busyLeft > 0 || this.hop >= 0; }

  private sync(poses: readonly Pose[]): void {
    const p = this.frame ? poses[this.frame] : undefined;
    if (p) { toWorld(p, this.x, this.y, this.z, this.at); this.wyaw = this.yaw + p.yaw; } else { this.at.x = this.x; this.at.y = this.y; this.at.z = this.z; this.wyaw = this.yaw; }
  }

  /** Лезут через люк в потолке: он открыт. */
  get hatch(): boolean { return this.hop >= 0 && this.shaft !== null; }
  /** Смотрит ли герой на лестницу или в люк над ней: луч взгляда проходит рядом с тетивой не дальше far. */
  private eyes(q: Ladder, floor: number, far: number): boolean {
    const dx = q.x - this.x, dz = q.z - this.z, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), t = dx * fx + dz * fz, eye = this.y + EYE - (EYE - LOW) * this.crouch, up = Math.tan(this.pitch);
    if (Math.hypot(dx, dz) < far && t > 0.05 && Math.abs(dx * fz - dz * fx) < 0.3) { const y = eye + up * t - floor; if (y > -0.2 && y < 2.5) return true; }
    if (!q.shaft || this.pitch < 0.35) return false; const k = (floor + 2.25 - eye) / up; return k < far + 0.4 && Math.hypot(this.x + fx * k - q.shaft[0], this.z + fz * k - q.shaft[1]) < 0.5;
  }
  /** К поезду ли герой: смотрит в его сторону (до 70° от ступеней) или пятится к нему, и ещё полторы секунды после. Кто стоит лицом к лесу, тому посадку не предлагаем. x, z — от героя до места в вагоне, по осям вагона. */
  private toward(x: number, z: number, yaw: number, wx: number, wz: number, push: number): boolean {
    const l = Math.hypot(x, z), c = Math.cos(yaw), n = Math.sin(yaw), a = this.yaw - yaw; if (l < 0.2 || (Math.sin(a) * x + Math.cos(a) * z) / l > 0.34) return true;
    if (push > 0.1 && ((wx * c - wz * n) * x + (wx * n + wz * c) * z) / l > 0.3) { this.back = 1.5; return true; } return this.back > 0;
  }
  /** Сделать то, что предложено в leap. */
  jump(poses: readonly Pose[]): void { if (this.canLeap && this.hop < 0) this.go(this.leap, poses); }
  private go(q: Leap, poses: readonly Pose[]): void {
    const a = this.frame ? poses[this.frame] : undefined, b = q.frame ? poses[q.frame] : undefined;
    this.sync(poses);
    if (b) toLocal(b, this.at.x, this.at.y, this.at.z, this.from); else { this.from.x = this.at.x; this.from.y = this.at.y; this.from.z = this.at.z; }
    this.yaw += (a?.yaw ?? 0) - (b?.yaw ?? 0);
    if (!q.frame) this.ground = q.y;
    this.was = this.frame; this.frame = q.frame; this.goal.x = q.x; this.goal.y = q.y; this.goal.z = q.z; this.goalRoof = q.roof; this.hopKind = q.kind; this.shaft = q.rail?.shaft ?? null;
    this.x = this.from.x; this.y = this.from.y; this.z = this.from.z; this.vx = this.vz = this.vy = 0;
    this.hopTime = q.kind === 'climb' || q.kind === 'descend' ? (this.shaft ? 1.5 : 1.15) : q.kind === 'cross' ? 0.42 : 0.52; this.arc = q.kind === 'board' ? 0.18 : q.kind === 'cross' ? 0.1 : 0.05;
    this.hop = 0; this.canLeap = false; this.beat++; this.onHop?.(q.kind);
  }
  private set(kind: HopKind, frame: number, x: number, y: number, z: number, roof = false, rail: Ladder | null = null, sure = false): void { const q = this.leap; q.rail = rail; q.sure = sure; q.kind = kind; q.frame = frame; q.x = x; q.y = y; q.z = z; q.roof = roof; this.canLeap = true; }

  update(dt: number, it: Intents, world: World, poses: readonly Pose[], trainSpeed: number, net: Net): void {
    const s = net.state, self = s.self, me = s.entities.get(s.me), down = this.down = !!me && (me.state & 2) !== 0;
    this.yaw -= it.lookX; this.pitch = clamp(this.pitch + it.lookY, -1.45, 1.45);
    this.busyLeft = Math.max(0, this.busyLeft - dt); this.thud = Math.max(0, this.thud - dt * 3.2);
    // Тащит сервер: ноги не наши, смотреть можно. Догоняем его место мягко, обратно выходим с того же места.
    if (s.led && me) {
      if (me.frame !== this.frame) { const a = this.frame ? poses[this.frame] : undefined, b = me.frame ? poses[me.frame] : undefined; this.sync(poses); if (b) { toLocal(b, this.at.x, this.at.y, this.at.z, this.l); this.x = this.l.x; this.y = this.l.y; this.z = this.l.z; } else { this.x = this.at.x; this.y = this.at.y; this.z = this.at.z; } this.yaw += (a?.yaw ?? 0) - (b?.yaw ?? 0); this.frame = me.frame; }
      this.hop = -1; this.busyLeft = 0; this.canLeap = false; this.vx = this.vz = this.vy = 0; this.crouch += (1 - this.crouch) * ease(6, dt); const k = ease(10, dt), d = car(me.frame); this.ground = d ? 0 : world.height(me.x, me.z);
      const px = this.x, pz = this.z; this.x += (me.x - this.x) * k; this.z += (me.z - this.z) * k; this.y += (this.ground + me.y - this.y) * k; this.roof = !!d && me.y > d.roof - 0.4; this.speed = Math.min(3, Math.hypot(this.x - px, this.z - pz) / Math.max(dt, 1e-3)); this.anim = me.anim; this.sync(poses); return;
    }
    // Сел на лавку: глаза ниже и впереди спинки. Лавку называет сервер, она у сидящего в target.
    const seat = me && me.target ? s.entities.get(me.target) : undefined, sits = !!seat && !!this.frame && seat.frame === this.frame && s.types[seat.type] === 'bench';
    if (sits) this.sitYaw = seat.yaw; this.sit += ((sits ? 1 : 0) - this.sit) * ease(8, dt); this.bench = sits ? seat : null;
    const wantLow = down || sits || (it.crouch && this.hop < 0) ? 1 : 0; this.crouch += (wantLow - this.crouch) * ease(down ? 3.5 : 11, dt);

    if (this.hop >= 0) { this.fly(dt); this.sync(poses); this.ground = world.height(this.at.x, this.at.z); this.send(net, down, poses); return; }

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); let wx = fx * it.moveY - fz * it.moveX, wz = fz * it.moveY + fx * it.moveX;
    const push = this.still ? 0 : Math.min(1, Math.hypot(wx, wz)); if (push > 0.001) { const l = Math.hypot(wx, wz); wx /= l; wz /= l; }
    if (self.stamina <= 1) this.tired = true; else if (self.stamina > 18) this.tired = false;
    const run = it.sprint && !this.tired && it.moveY > 0.3 && this.crouch < 0.5 && !down;
    let speed = push < 0.05 || down ? 0 : (run ? RUN : WALK * clamp(push * 1.1, 0.3, 1) * (it.moveY < -0.2 ? 0.8 : 1)) * (self.speed > 0 ? self.speed / 100 : 1);
    speed *= (1 - 0.5 * this.crouch) * (1 - 0.45 * clamp(this.water / 0.8, 0, 1)); if (this.busyLeft > 0) speed *= this.slow;
    this.breath = clamp(this.breath + (run ? dt / 7 : -dt / 9), 0, 1);
    const e = ease(speed > 0 ? 10 : 13, dt); this.vx += (wx * speed - this.vx) * e; this.vz += (wz * speed - this.vz) * e;
    if (speed === 0 && Math.abs(this.vx) + Math.abs(this.vz) < 0.04) this.vx = this.vz = 0;

    // Напарник не стена, в проходе разойтись можно, но в лицо друг другу не встаём.
    const o = this.other; if (o && o.frame === this.frame && !down && !this.still) { const dx = this.x - o.x, dz = this.z - o.z, q = Math.hypot(dx, dz); if (q < NEAR) { const k = (1 - q / NEAR) * 9 * dt, l = q > 0.02 ? 1 / q : 0; this.vx += (l ? dx * l : 1) * k * 2.4; this.vz += (l ? dz * l : 0) * k * 2.4; } }
    const ox = this.x, oz = this.z; this.canLeap = false;
    if (this.frame === 0) this.outside(dt, world, poses, trainSpeed, wx, wz, push); else this.inside(dt, world, poses, trainSpeed, wx, wz, push);
    if (this.hop < 0) {
      const step = Math.hypot(this.x - ox, this.z - oz), real = dt > 0 ? step / dt : 0; this.speed += (Math.min(real, 8) - this.speed) * ease(16, dt); this.way += Math.min(step, 0.5) / (this.speed > 4.2 ? 1.6 : 1.25); // в шагах, а не в метрах: смена ходьбы на бег не перескакивает через шаги
    }
    this.sync(poses); this.send(net, down, poses);
  }

  private outside(dt: number, world: World, poses: readonly Pose[], v: number, wx: number, wz: number, push: number): void {
    const to = this.to; (world as Floors).slide(this.x, this.z, this.vx * dt, this.vz * dt, R, to, this.y); const hit = pushOutside(poses, to, this.y + 0.4, R);
    if (hit || world.walkable(to.x, to.z)) { this.x = to.x; this.z = to.z; }
    this.water = world.water(this.x, this.z);
    this.ground = world.height(this.x, this.z); const ground = (world as Floors).floor?.(this.x, this.z, this.y) ?? this.ground;
    if (this.y > ground + 0.25 || this.vy < 0) {
      this.vy -= 12 * dt; this.y += this.vy * dt;
      if (this.y <= ground) { this.land(-this.vy); this.y = ground; this.vy = 0; }
    } else this.y += (ground - this.y) * ease(20, dt);
    // Подножка рядом: на стоящий поезд заходим сами, на ходу — по кнопке.
    let best = 1e9; this.back = Math.max(0, this.back - dt);
    for (let f = 1; f <= CARS; f++) {
      const p = poses[f], d = car(f); if (!p || !d || Math.abs(p.x - this.x) + Math.abs(p.z - this.z) > 13) continue;
      toLocal(p, this.x, this.y, this.z, this.l);
      for (let i = 0; i < d.steps.length; i++) {
        const q = d.steps[i]!, k = Math.hypot(this.l.x - q.x, this.l.z - q.z); if (k > Math.max(q.r + 0.35, Math.abs(v) > 0.5 ? TRAIN.board.reach : 0) || k > best || !(Math.abs(v) > 0.5 || this.toward(q.to[0] - this.l.x, q.to[1] - this.l.z, p.yaw, wx, wz, push))) continue;
        best = k; this.set('board', f, q.to[0], d.floor, q.to[1]);
        const c = Math.cos(p.yaw), n = Math.sin(p.yaw), side = -Math.sign(q.x), lx = wx * c - wz * n;
        this.leanOut = lx * side;
      }
      if (best > 1e8) for (let i = 0; i < d.ladders.length; i++) { const q = d.ladders[i]!; if (!q.shaft && Math.hypot(this.l.x - q.x, this.l.z - q.z) < q.r + 0.5 && this.toward(q.top[0] - this.l.x, q.top[1] - this.l.z, p.yaw, wx, wz, push)) { best = 5; this.set('climb', f, q.top[0], d.roof, q.top[1], true, q); this.leanOut = 0; } }
    }
    if (this.canLeap && this.leap.kind === 'board' && Math.abs(v) < 1.2 && push > 0.3 && this.leanOut > 0.55) this.go(this.leap, poses);
  }

  private inside(dt: number, world: World, poses: readonly Pose[], v: number, wx: number, wz: number, push: number): void {
    const f = this.frame, d = car(f)!, to = this.to;
    // Сидящего держим на его месте, у окна или у прохода: столкновения вытолкнули бы его в боковину лавки.
    const b = push < 0.05 ? this.bench : null, k = ease(12, dt);
    if (b) { to.x = this.x + (Math.sign(b.x) * (Math.abs(this.x) > 0.72 ? 0.93 : 0.51) - this.x) * k; to.z = this.z + (b.z - this.z) * k; } else slideInside(f, this.x, this.z, this.vx * dt, this.vz * dt, this.roof, to);
    this.x = to.x; this.z = to.z; this.water = 0;
    this.y += ((this.roof ? d.roof : d.floor) - this.y) * ease(20, dt);
    if (this.roof) {
      let near = 1.2; for (let i = 0; i < d.ladders.length; i++) { const q = d.ladders[i]!, k = Math.hypot(this.x - q.top[0], this.z - q.top[1]); if (k < near) { near = k; this.set('descend', f, q.foot?.[0] ?? clamp(q.x, -0.7, 0.7), d.floor, q.foot?.[1] ?? clamp(q.z, d.rooms[d.rooms.length - 1]!.z[0] + 0.3, d.rooms[0]!.z[1] - 0.3), false, q); } }
      this.across(f, poses, wz, push, true); return;
    }
    let side: Step | null = null;
    // В кабине сходят только из самого проёма: рядом, у регулятора, кнопка не должна ссаживать машиниста.
    const gap = f === 1 ? 0.3 : 0.55;
    for (let i = 0; i < d.steps.length; i++) { const q = d.steps[i]!; if (Math.abs(this.z - q.to[1]) < gap && Math.abs(this.x - q.to[0]) < 0.42) { side = q; break; } }
    if (side) {
      const out = Math.sign(side.x), p = poses[f]!; toWorld(p, side.x + out * 0.35, 0, side.z, this.l);
      // На ходу несёт вперёд вместе с поездом.
      const carry = clamp(v, -TRAIN.maxSpeed, TRAIN.maxSpeed) * 0.35, x = this.l.x + Math.sin(p.yaw) * carry, z = this.l.z + Math.cos(p.yaw) * carry; this.set('alight', 0, x, world.height(x, z), z);
      // Кабина на стоянке: идёшь в открытый проём — выходишь ногами. Спиной не вываливаемся, на ходу только кнопка.
      // В вагонах сход всегда по кнопке: у ручного тормоза шаг в сторону не должен ронять на насыпь.
      if (f === 1 && Math.abs(v) < STAND && push > 0.3 && Math.abs(this.x) > 0.86 && Math.abs(this.z - side.to[1]) < 0.16 && wx * out > 0.5 && wx * Math.sin(this.yaw) + wz * Math.cos(this.yaw) > -0.1) { this.go(this.leap, poses); return; }
    }
    // Вплотную лестница предлагается сама. Издали — тому, кто смотрит на неё или на люк: такой взгляд главнее схода с подножки. Торцевая стена между салоном и площадкой лестницу прячет.
    for (let i = 0; i < d.ladders.length; i++) { const q = d.ladders[i]!; if (Math.abs(this.z) < 4.3 !== (q.shaft !== undefined)) continue; const sure = this.eyes(q, d.floor, 1.7); if (sure || (!this.canLeap && Math.hypot(this.x - q.x, this.z - q.z) < 0.95)) this.set('climb', f, q.top[0], d.roof, q.top[1], true, q, sure); }
    this.across(f, poses, wz, push, false);
  }
  /** Через сцепку в соседний вагон: идём в торец — перешагиваем сами. */
  private across(f: number, poses: readonly Pose[], wz: number, push: number, roof: boolean): void {
    const d = car(f)!, rooms = d.rooms, dir = Math.sign(wz), n = f - dir, o = car(n); if (!o || !poses[n] || push < 0.3 || Math.abs(wz) < 0.6) return;
    const end = roof ? d.len / 2 - 0.35 : dir > 0 ? rooms[0]!.z[1] - 0.2 : -rooms[rooms.length - 1]!.z[0] - 0.2;
    if (dir * this.z < end || (!roof && Math.abs(this.x) > 0.6)) return;
    const far = dir > 0 ? o.rooms[o.rooms.length - 1]!.z[0] + 0.45 : o.rooms[0]!.z[1] - 0.45, z = roof ? -dir * (o.len / 2 - 0.6) : far;
    this.set('cross', n, roof ? clamp(this.x, -0.6, 0.6) : clamp(this.x, -0.12, 0.12), roof ? o.roof : o.floor, z, roof); this.go(this.leap, poses);
  }

  private fly(dt: number): void {
    this.hop = Math.min(1, this.hop + dt / this.hopTime); const t = this.hop, a = this.from, b = this.goal, up = this.hopKind === 'climb', slow = up || this.hopKind === 'descend';
    // По лестнице сначала вверх, потом вперёд; прыжок — дугой.
    const h = slow ? smooth(up ? 0.6 : 0, up ? 1 : 0.4, t) : smooth(0, 1, t), y = slow ? smooth(up ? 0 : 0.3, up ? 0.8 : 1, t) : smooth(0, this.hopKind === 'board' ? 0.75 : 1, t);
    const px = this.x, pz = this.z, s = this.shaft; this.y = lerp(a.y, b.y, y) + Math.sin(Math.PI * t) * this.arc;
    // Через люк: сперва встать под него, потом прямо вверх или вниз, и только потом шагнуть в сторону, иначе голова идёт сквозь потолок.
    if (s) { const i = smooth(0, 0.22, t), o = smooth(0.84, 1, t); this.x = lerp(lerp(a.x, s[0], i), b.x, o); this.z = lerp(lerp(a.z, s[1], i), b.z, o); this.y = lerp(a.y, b.y, smooth(0.14, 0.86, t)); } else { this.x = lerp(a.x, b.x, h); this.z = lerp(a.z, b.z, h); }
    this.speed = Math.min(4, Math.hypot(this.x - px, this.z - pz) / Math.max(dt, 1e-3));
    if (t >= 1) { this.hop = -1; this.shaft = null; this.roof = this.goalRoof; this.land(this.hopKind === 'alight' ? 3.4 : 2); }
  }
  private land(v: number): void { this.thud = Math.max(this.thud, clamp(v / 7, 0, 1)); this.onLand?.(v); }

  private send(net: Net, down: boolean, poses: readonly Pose[]): void {
    this.anim = down ? Anim.down : this.busyLeft > 0 ? this.busyAnim : this.speed > (WALK + RUN) / 2 ? Anim.run : this.crouch > 0.5 ? Anim.crouch : this.speed > 0.3 ? Anim.walk : Anim.idle;
    // Напарнику показываем, что сидим или лезем. Свои руки узнают об этом иначе: rung и своё место.
    const show = (!down && Math.abs(this.rung) === 1 ? Anim.climb : !down && this.busyLeft <= 0 && this.bench ? Anim.sit : this.anim) | (this.beat & 1) << 7;
    // В воздухе за бортом сервер ещё не считает нас пассажиром: пока не дотянулись, называем прежнее место.
    const d = this.hop >= 0 ? car(this.frame) : undefined;
    if (d && (Math.abs(this.x) > d.half + 0.7 || Math.abs(this.z) > d.len / 2 + 0.8 || this.y < -0.5)) {
      const p = this.was ? poses[this.was] : undefined, l = this.l; if (p) toLocal(p, this.at.x, this.at.y, this.at.z, l); else { l.x = this.at.x; l.y = clamp(this.at.y - this.ground, 0, 3); l.z = this.at.z; }
      net.sendMove(this.was, l.x, l.y, l.z, this.wyaw - (p?.yaw ?? 0), this.pitch, show); return;
    }
    // В мире высота считается от земли, в вагоне — от рельса.
    net.sendMove(this.frame, this.x, this.frame ? this.y : Math.max(0, this.y - this.ground), this.z, this.yaw, this.pitch, show);
  }
  /** Довернуть взгляд к цели: помощь прицелу на касании. */
  aim(yaw: number, pitch: number, k: number): void { this.yaw += turn(this.yaw, yaw) * k; this.pitch += (pitch - this.pitch) * k; }
}
