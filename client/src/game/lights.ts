/** Свет игры: костры, фонари героев и «вместе светлее». Движку отдаём готовые лампы, шейдерам — ближайший огонь и тех, кто мнёт траву. */
import { Vector3 } from 'three';
import type { Engine, PointLight } from '../engine/types.ts';
import { shared } from '../engine/shared.ts';
import { B } from './data.ts';
import { ease } from './math.ts';

export class Lamp implements PointLight {
  readonly pos = new Vector3(0, -99, 0);
  color = 0xffa45c; intensity = 0; range = 1; flicker = 0.25;
  goal = 0; reach = 1;
  on = false;
  constructor(private readonly e: Engine) {}
  /** Плавно к goal и reach; погасшую лампу у движка забираем. */
  update(dt: number): void {
    const k = ease(4, dt);
    this.intensity += (this.goal - this.intensity) * k; this.range += (this.reach - this.range) * k;
    const lit = this.goal > 0 || this.intensity > 0.02;
    if (lit !== this.on) { this.on = lit; if (lit) this.e.light(this); else this.e.unlight(this); }
  }
  dispose(): void { if (this.on) this.e.unlight(this); this.on = false; }
}

/** Фонарь героя: радиус задаёт сервер (Value, десятые метра), рядом с другом круг больше и теплее. */
export function lantern(l: Lamp, value: number, torch: boolean, together: boolean, down: boolean): void {
  const r = value > 0 ? value / 10 : together ? B.light.together : B.light.alone;
  l.reach = Math.max(3, r * 1.5);
  l.goal = down ? 1.2 : 2.6 + r * 0.75 + (torch ? 2 : 0);
  l.color = together ? 0xffa858 : 0xff9548;
  l.flicker = torch ? 0.35 : 0.14;
}

const fire = shared.uFire.value, walkers = shared.uWalkers.value;
/** Ближайший огонь собираем заново каждый кадр: begin → offer… → end. */
export const nearFire = {
  best: 1e9, x: 0, y: -999, z: 0, w: 0,
  begin() { this.best = 1e9; this.w = 0; },
  offer(d2: number, x: number, y: number, z: number, r: number) { if (r > 0.1 && d2 < this.best) { this.best = d2; this.x = x; this.y = y; this.z = z; this.w = r; } },
  end(dt: number) {
    // Прыжок к другому огню прячем: сначала гаснет старый, потом загорается новый.
    const same = Math.abs(fire.x - this.x) + Math.abs(fire.z - this.z) < 0.5;
    if (!same && fire.w < 0.3) { fire.x = this.x; fire.y = this.y; fire.z = this.z; }
    if (same) fire.y = this.y;
    fire.w += ((same ? this.w : 0) - fire.w) * ease(same ? 5 : 14, dt);
  },
};
/** 0 — всегда свой герой: по нему же растворяются близкие деревья. 1 — напарник, дальше монстры. */
export const walk = {
  n: 0,
  begin() { this.n = 2; walkers[1]!.w = 0; },
  set(i: number, x: number, y: number, z: number, r: number) { walkers[i]!.set(x, y, z, r); },
  offer(x: number, y: number, z: number, r: number) { if (this.n < walkers.length) walkers[this.n++]!.set(x, y, z, r); },
  end() { for (let i = this.n; i < walkers.length; i++) walkers[i]!.w = 0; },
};
