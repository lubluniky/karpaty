/** Камера от третьего лица: мягкая, держится над землёй, сама доворачивает по ходу, если её не трогают. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import type { Hero } from './hero.ts';
import { clamp, ease, lerp, turn } from './math.ts';

const REST = 0.33, LOW = -0.12, HIGH = 1.15;

export class FollowCamera {
  yaw = 0; pitch = REST;
  /** 0–1: сколько рядом опасности и сколько уюта у огня. */
  combat = 0; cosy = 0;
  private dist = 6; private clear = 1;
  private free = 0;
  private readonly at = new Vector3(); private readonly look = new Vector3();
  private lagX = 0; private lagZ = 0;
  private trauma = 0; private t = 0; private started = false;
  /** Настройка «тряска» из интерфейса. */
  shakes = true;

  constructor(private readonly cam: PerspectiveCamera) { cam.rotation.order = 'YXZ'; }

  /** Поставить сразу за спину, без полёта через карту. */
  snap(h: Hero): void { this.yaw = h.yaw; this.pitch = REST; this.started = false; this.trauma = 0; this.clear = 1; }
  shake(power: number): void { if (this.shakes) this.trauma = Math.min(1, this.trauma + power); }

  resize(w: number, h: number): void {
    this.cam.aspect = w / h;
    // Телефон: экран мал и широк, вертикальный угол больше, чтобы земля под ногами и враги сзади были видны.
    this.cam.fov = Math.min(w, h) < 500 ? 56 : 48;
    this.cam.updateProjectionMatrix();
  }

  update(dt: number, h: Hero, it: Intents, world: World): void {
    this.t += dt;
    const turned = Math.abs(it.lookX) + Math.abs(it.lookY) > 1e-4;
    // lookX > 0 — вправо, lookY > 0 — вверх
    this.yaw -= it.lookX; this.pitch = clamp(this.pitch - it.lookY, LOW, HIGH);
    this.free = turned ? 0 : this.free + dt;
    if (this.free > 1.1 && h.speed > 1 && !h.dodging) {
      // Чем сильнее вбок, тем быстрее; навстречу камере не доворачиваем, иначе она кружит.
      const off = turn(this.yaw, Math.atan2(h.vx, h.vz)), side = Math.sin(off);
      const wake = Math.min(1, (this.free - 1.1) / 1.2);
      if (Math.abs(off) < 2.5) this.yaw += side * wake * dt * (0.9 + h.speed * 0.13) * (1 - this.combat * 0.6);
      this.pitch += (REST + this.combat * 0.1 - this.pitch) * ease(0.6 * wake, dt);
    }
    const want = lerp(lerp(5.9, 4.7, this.cosy * (1 - this.combat)), 8.2, this.combat) + clamp(h.speed - 4.2, 0, 2.3) * 0.25;
    this.dist += (want - this.dist) * ease(1.8, dt);

    // Взгляд чуть опережает бег.
    this.lagX += (h.vx * 0.16 - this.lagX) * ease(2.6, dt); this.lagZ += (h.vz * 0.16 - this.lagZ) * ease(2.6, dt);
    const px = h.x + this.lagX, py = h.y + h.lift + 1.42, pz = h.z + this.lagZ;
    if (!this.started) { this.at.set(px, py, pz); this.dist = want; this.started = true; }
    this.at.x += (px - this.at.x) * ease(15, dt); this.at.z += (pz - this.at.z) * ease(15, dt); this.at.y += (py - this.at.y) * ease(7, dt);

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), bx = -Math.sin(this.yaw) * cp, bz = -Math.cos(this.yaw) * cp;
    // Холм между глазом и героем: идём вдоль луча и укорачиваем его там, где он входит в землю.
    let clear = 1;
    for (let i = 2; i <= 8; i++) {
      const d = this.dist * i / 8, y = this.at.y + sp * d;
      if (y < world.height(this.at.x + bx * d, this.at.z + bz * d) + 0.3) { clear = Math.max(0.3, (i - 1) / 8); break; }
    }
    this.clear += (clear - this.clear) * ease(clear < this.clear ? 14 : 2.2, dt);
    const d = this.dist * this.clear, c = this.cam.position;
    c.set(this.at.x + bx * d, this.at.y + sp * d, this.at.z + bz * d);
    const floor = world.height(c.x, c.z) + 0.45 + world.water(c.x, c.z);
    if (c.y < floor) c.y = floor;

    this.look.set(this.at.x, this.at.y + 0.42, this.at.z);
    const dx = this.look.x - c.x, dy = this.look.y - c.y, dz = this.look.z - c.z;
    let ry = Math.atan2(-dx, -dz), rx = Math.atan2(dy, Math.hypot(dx, dz)), rz = 0;
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma, t = this.t * 31;
      rx += a * 0.045 * (Math.sin(t * 1.13) + Math.sin(t * 0.61 + 2)) * 0.6;
      ry += a * 0.045 * (Math.sin(t * 0.97 + 1) + Math.sin(t * 0.53 + 4)) * 0.6;
      rz = a * 0.05 * Math.sin(t * 0.83 + 3);
      c.y += a * 0.09 * Math.sin(t * 1.31);
      this.trauma = Math.max(0, this.trauma - dt * 1.7);
    }
    this.cam.rotation.set(rx, ry, rz);
  }

  /** Стартовый экран: медленно кружим вокруг точки. */
  orbit(dt: number, x: number, z: number, world: World, r = 8.5): void {
    this.t += dt;
    const a = 0.7 + Math.sin(this.t * 0.05) * 0.6, c = this.cam.position, y = world.height(x, z);
    c.set(x + Math.sin(a) * r, 0, z + Math.cos(a) * r);
    c.y = Math.max(world.height(c.x, c.z) + world.water(c.x, c.z) + 0.7, y + 1.9);
    this.cam.rotation.set(Math.atan2(y + 1.5 - c.y, r), a, 0);
    this.started = false;
  }
}
