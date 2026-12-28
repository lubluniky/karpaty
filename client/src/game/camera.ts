/** Глаза: место героя в его системе отсчёта, поверх — покачивание, просадка и испуг. Тряска поезда приходит вместе с вагоном, прицел относительно вагона стоит. */
import { Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { EYE, LOW, SAT, type Hero } from './hero.ts';
import { clamp, ease, lerp } from './math.ts';

/** Голова сидящего впереди спинки, метры: место на лавке сервер называет по самой спинке. */
export const SEAT = 0.26;

export class Eyes {
  readonly pos = new Vector3(); readonly dir = new Vector3(0, 0, 1);
  /** Настройки: обзор по вертикали в градусах, покачивание, тряска. */
  fov = 70; bob = 1; shakes = true;
  /** Сдвиг рук за взглядом, радианы: их читает hands.ts. */
  lagYaw = 0; lagPitch = 0; phase = 0; sway = 0;
  /** Толчок вагона, радианы: больше нуля — откидывает к хвосту, куда бы герой ни смотрел. С выключенной тряской его нет. */
  kick = 0; /** Уклонился: −1…1, голову уводит вбок и заваливает. С выключенной тряской нет и его. */ lean = 0; private readonly tip = new Quaternion();
  private trauma = 0; private t = 0; private wide = 0; private roll = 0; private eye = EYE; private w = 1; private h = 1; private lastYaw = 0; private lastPitch = 0; private shown = 0; private prone = 0;
  private readonly q = new Quaternion(); private readonly look = new Quaternion(); private readonly v = new Vector3();
  private readonly cam: PerspectiveCamera;
  constructor(cam: PerspectiveCamera) { this.cam = cam; cam.near = 0.05; }
  shake(power: number): void { if (this.shakes) this.trauma = Math.min(1, this.trauma + power); }
  resize(w: number, h: number): void { this.w = w; this.h = h; this.shown = 0; }

  /** Забыть всё накопленное: после поломки в нём могут быть не числа. */
  reset(): void { this.kick = this.lean = this.lagYaw = this.lagPitch = this.phase = this.sway = this.trauma = this.t = this.wide = this.roll = this.lastYaw = this.lastPitch = this.shown = 0; }
  /** group — вагон, в котором стоит герой, или null на земле. */
  update(dt: number, h: Hero, group: Object3D | null): void {
    this.t += dt;
    const step = clamp(h.speed / 5.4, 0, 1), run = h.speed > 4.2 ? 1 : 0; this.phase = h.way * Math.PI;
    this.sway += ((h.hop < 0 ? step : 0) - this.sway) * ease(8, dt);
    const b = this.bob * this.sway, up = Math.sin(this.phase * 2) * 0.03 * b * (1 + run * 0.5), side = Math.sin(this.phase) * 0.022 * b;
    this.prone += ((h.down ? 1 : 0) - this.prone) * ease(h.down ? 3.2 : 5, dt); // упавший оседает на землю, а не проваливается
    this.eye = lerp(lerp(EYE, lerp(LOW, SAT, h.sit), h.crouch), 0.52, this.prone) - h.thud * h.thud * 0.22 + Math.sin(this.t * 1.7) * 0.004 * (1 + h.breath * 3);
    const st = h.vx * -Math.cos(h.yaw) + h.vz * Math.sin(h.yaw); this.roll += (-st * 0.0042 - this.roll) * ease(7, dt);
    let rx = h.pitch, ry = h.yaw, rz = this.roll + this.prone * 0.13 + Math.sin(this.phase) * 0.0035 * b;
    const lean = this.shakes ? this.lean : 0; rz += lean * 0.075;
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma, t = this.t * 29; rx += a * 0.05 * (Math.sin(t * 1.13) + Math.sin(t * 0.61 + 2)) * 0.6; ry += a * 0.05 * (Math.sin(t * 0.97 + 1) + Math.sin(t * 0.53 + 4)) * 0.6; rz += a * 0.06 * Math.sin(t * 0.83 + 3);
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
    }
    // three смотрит в −Z, а yaw 0 — это +Z.
    const c = this.cam; c.rotation.set(rx, ry + Math.PI, rz, 'YXZ'); this.look.copy(c.quaternion);
    this.v.set(h.x - Math.cos(h.yaw) * (side - lean * 0.11), h.y + this.eye + up, h.z + Math.sin(h.yaw) * (side - lean * 0.11));
    if (h.sit > 0.01) { this.v.x += Math.sin(h.sitYaw) * SEAT * h.sit; this.v.z += Math.cos(h.sitYaw) * SEAT * h.sit; }
    const kick = this.shakes ? this.kick : 0; this.v.z -= group ? kick * 0.9 : 0; // голову ведёт вместе с плечами: до четырёх сантиметров
    if (group) { c.position.copy(this.v).applyMatrix4(group.matrix); this.q.copy(group.quaternion); c.quaternion.copy(this.q).multiply(this.tip.set(-Math.sin(kick / 2), 0, 0, Math.cos(kick / 2))).multiply(this.look); }
    else c.position.copy(this.v);
    this.pos.copy(c.position); this.dir.set(0, 0, -1).applyQuaternion(c.quaternion);

    // Руки отстают от взгляда и догоняют.
    const dy = h.yaw - this.lastYaw, dp = h.pitch - this.lastPitch; this.lastYaw = h.yaw; this.lastPitch = h.pitch;
    if (Math.abs(dy) < 1) { this.lagYaw = clamp(this.lagYaw + dy, -0.12, 0.12); this.lagPitch = clamp(this.lagPitch + dp, -0.09, 0.09); }
    const k = ease(9, dt); this.lagYaw -= this.lagYaw * k; this.lagPitch -= this.lagPitch * k;

    // Широкий экран телефона при 70° по вертикали дал бы рыбий глаз: по горизонтали держим не больше 100°.
    this.wide += ((h.speed > 4.4 ? 1 : 0) - this.wide) * ease(4, dt);
    const max = 2 * Math.atan(Math.tan(50 * Math.PI / 180) / (this.w / this.h)) * 180 / Math.PI, fov = Math.min(this.fov, max * this.fov / 70) + this.wide * 3.5;
    if (Math.abs(fov - this.shown) > 0.02) { this.shown = fov; c.fov = fov; c.aspect = this.w / this.h; c.updateProjectionMatrix(); }
  }
}
