/** Свой герой. Движение целиком считает клиент: сервер получает готовое место и только проверяет разумность. */
import { Anim } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import { B } from './data.ts';
import { clamp, ease, turn } from './math.ts';

export const WALK = 4.2, RUN = 6.5;
const R = B.hero.r, DODGE = B.hero.dodge, DODGE_LEN = 3.1;

/** Что мешает пройти помимо мира: костры, стены, ящики. */
export interface Solids { push(p: { x: number; z: number }, r: number): void }

export class Hero {
  x = 0; y = 0; z = 0; yaw = 0; lift = 0;
  vx = 0; vz = 0;
  /** Настоящая скорость после столкновений, м/с. */
  speed = 0;
  /** Наклон корпуса вперёд и вбок, радианы: вес при разгоне и повороте. */
  lean = 0; roll = 0;
  anim: number = Anim.idle;
  /** Растёт, когда то же движение начато заново. */
  beat = 0;
  /** Пройдено метров, по ним считаются шаги. */
  way = 0;
  water = 0;
  dodgeLeft = 0;
  private dodgeWait = 0; private dodgeYaw = 0;
  private busyLeft = 0; private busyAnim = 0; private rooted = false; private slow = 1;
  private faceLeft = 0; private faceYaw = 0;
  private tired = false;
  private readonly to = { x: 0, z: 0 };
  onDodge: ((yaw: number) => void) | null = null;

  place(x: number, z: number, yaw: number, world: World | null): void {
    this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vz = this.speed = this.lean = this.roll = 0;
    this.dodgeLeft = this.busyLeft = this.faceLeft = 0;
    this.y = world ? world.height(x, z) : 0;
  }
  /** Занять тело движением на время. slow — какая доля шага остаётся. */
  play(anim: number, time: number, slow = 0.15): void {
    this.busyAnim = anim; this.busyLeft = time; this.slow = slow; this.beat++;
  }
  face(x: number, z: number, time = 0.35): void {
    if (Math.hypot(x - this.x, z - this.z) < 0.05) return;
    this.faceYaw = Math.atan2(x - this.x, z - this.z); this.faceLeft = time;
  }
  get busy(): boolean { return this.busyLeft > 0 || this.dodgeLeft > 0; }
  get dodging(): boolean { return this.dodgeLeft > 0; }

  update(dt: number, it: Intents, camYaw: number, world: World, solids: Solids, net: Net): void {
    const self = net.state.self, entity = net.state.entities.get(net.state.me);
    const down = !!entity && (entity.state & 8) !== 0;
    this.rooted = down;
    this.busyLeft = Math.max(0, this.busyLeft - dt); this.faceLeft = Math.max(0, this.faceLeft - dt); this.dodgeWait = Math.max(0, this.dodgeWait - dt);
    // куда просят идти, в осях мира
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    let wx = fx * it.moveY - fz * it.moveX, wz = fz * it.moveY + fx * it.moveX;
    const push = Math.min(1, Math.hypot(wx, wz));
    if (push > 0.001) { const l = Math.hypot(wx, wz); wx /= l; wz /= l; }
    if (self.stamina <= 1) this.tired = true; else if (self.stamina > 14) this.tired = false;
    const k = self.speed > 0 ? self.speed / 100 : 1;
    const wet = 1 - 0.45 * clamp(this.water / 0.9, 0, 1);
    let speed = 0;
    if (push > 0.05 && !down) speed = (it.sprint && !this.tired ? RUN : WALK * clamp(push * 1.15, 0.35, 1)) * k * wet;
    if (this.busyLeft > 0) speed *= this.slow;

    if (it.dodge && !down && this.dodgeLeft <= 0 && this.dodgeWait <= 0 && self.stamina >= B.hero.dodgeCost * 0.5) {
      this.dodgeYaw = push > 0.1 ? Math.atan2(wx, wz) : this.yaw + (push > 0.1 ? 0 : Math.PI);
      this.dodgeLeft = DODGE; this.dodgeWait = B.hero.dodgeCooldown; this.busyLeft = 0; this.beat++;
      this.onDodge?.(this.dodgeYaw);
    }
    if (this.dodgeLeft > 0) {
      const p = this.dodgeLeft / DODGE, v = DODGE_LEN / DODGE * (0.45 + 1.1 * p) * k;
      this.dodgeLeft = Math.max(0, this.dodgeLeft - dt);
      this.vx = Math.sin(this.dodgeYaw) * v; this.vz = Math.cos(this.dodgeYaw) * v;
    } else {
      // Разворот гасит ход: тело сначала поворачивается, потом разгоняется.
      const want = Math.atan2(wx, wz), off = speed > 0 ? Math.abs(turn(this.yaw, want)) : 0;
      if (off > 1.2 && this.busyLeft <= 0) speed *= 0.55;
      const e = ease(speed > 0 ? 9 : 12, dt);
      this.vx += (wx * speed - this.vx) * e; this.vz += (wz * speed - this.vz) * e;
      if (speed === 0 && Math.hypot(this.vx, this.vz) < 0.05) this.vx = this.vz = 0;
      const before = this.yaw;
      if (this.faceLeft > 0) this.yaw += turn(this.yaw, this.faceYaw) * ease(22, dt);
      else if (speed > 0) this.yaw += clamp(turn(this.yaw, want) * ease(12, dt), -11 * dt, 11 * dt);
      const spin = turn(before, this.yaw) / Math.max(dt, 1e-3);
      this.roll += (clamp(-spin * this.speed * 0.006, -0.16, 0.16) - this.roll) * ease(8, dt);
    }
    if (this.rooted) this.vx = this.vz = 0;
    const ox = this.x, oz = this.z;
    const dx = this.vx * dt, dz = this.vz * dt;
    if (dx !== 0 || dz !== 0) {
      world.slide(ox, oz, dx, dz, R, this.to);
      solids.push(this.to, R);
      if (world.walkable(this.to.x, this.to.z)) { this.x = this.to.x; this.z = this.to.z; }
    }
    const step = Math.hypot(this.x - ox, this.z - oz), real = dt > 0 ? step / dt : 0;
    const gain = (real - this.speed) / Math.max(dt, 1e-3);
    this.lean += (clamp(gain * 0.006 + real * 0.012, -0.14, 0.2) - this.lean) * ease(9, dt);
    this.speed += (real - this.speed) * ease(18, dt);
    this.way += step;
    this.water = world.water(this.x, this.z);
    const ground = world.height(this.x, this.z);
    this.y += (ground - this.y) * ease(Math.abs(ground - this.y) > 1.5 ? 60 : 22, dt);

    this.anim = down ? Anim.down : this.dodgeLeft > 0 ? Anim.dodge : this.busyLeft > 0 ? this.busyAnim
      : this.water > 0.95 ? Anim.swim : this.speed > (WALK + RUN) / 2 ? Anim.run : this.speed > 0.35 ? Anim.walk : Anim.idle;
    net.sendMove(this.x, this.z, this.yaw, this.anim | (this.beat & 1) << 7, this.lift);
  }
}
