/** Как лежит упавший: куда головой, где в тесном вагоне и под каким наклоном на земле. Только картинка: место для сервера прежнее, тело рядом с ним не дальше шага. */
import type { Object3D } from 'three';
import type { NetEntity } from '../net/types.ts';
import { clamp, ease } from './math.ts';

/** От пояса до макушки и до ступней, метры; полширины тела. */
export const HALF = 0.75; const WIDE = 0.28;
/** Поднимается 1,1 с (RISE в art/actor.ts): первую половину ещё лежит там, где лежал. */
const UP = 1.1, STAY = 0.5;
const turn = (from: number, to: number): number => { const d = to - from; return Math.atan2(Math.sin(d), Math.cos(d)); };

export interface Spot { x: number; z: number; /** 0 — вдоль вагона, 1 — поперёк, −1 — как упал. */ across: number }
/** Свободный пол вагона f у точки. Кабина и площадки коротки вдоль, проход между лавками узок поперёк. */
export function floor(f: number, x: number, y: number, z: number, out: Spot): Spot {
  out.x = x; out.z = z; out.across = -1; if (!f) return out;
  if (y > 3) { out.across = 0; out.x = clamp(x, -0.4, 0.4); return out; }
  if (f === 1) { if (z < -0.9) { out.across = 1; out.x = 0; out.z = clamp(z, -2.15, -1.8); } return out; }
  if (Math.abs(z) > 4.35) { out.across = 1; out.x = 0; out.z = Math.sign(z) * 4.76; return out; }
  out.across = 0; out.x = clamp(x, -0.1, 0.1); out.z = clamp(z, -3.4, 3.4); return out;
}

export class Bed {
  private lies = false; private k = 0; private up = 0; private yaw = 0; private lx = 0; private lz = 0; private f = -1; private sx = 0; private sz = 0; private rx = 0; private rz = 0; private dy = 0;
  private readonly s: Spot = { x: 0, z: 0, across: -1 };
  /** Лежит или ещё поднимается. */ get on(): boolean { return this.lies || this.up > 0; }
  /** Насколько стоит: 1 — на ногах, 0 — лежит. */ get stands(): number { return 1 - this.k; }
  reset(): void { this.lies = false; this.k = this.up = this.sx = this.sz = this.rx = this.rz = this.dy = 0; this.f = -1; }
  /** Место r уже стоит на точке существа. height — земля под ногами, null в вагоне. first — только что появился: укладывать не на глазах, а сразу. */
  place(r: Object3D, e: NetEntity, down: boolean, height: ((x: number, z: number) => number) | null, dt: number, first: boolean): void {
    const dx = e.x - this.lx, dz = e.z - this.lz, l = Math.hypot(dx, dz), same = this.f === e.frame; this.lx = e.x; this.lz = e.z; this.f = e.frame;
    if (down) { if (!this.lies) { this.lies = true; this.yaw = e.yaw; } else if (same && l > 0.1 * dt && l < 0.5) this.yaw = Math.atan2(dx, dz); this.up = UP; } // тащат за ворот: головой туда, куда едет
    else { this.lies = false; if (this.up > 0) this.up -= dt; }
    const low = down || this.up > STAY; if (!low && this.k < 0.01) { this.k = 0; r.rotation.set(0, e.yaw, 0); return; }
    const now = first || !same ? 1 : 0; this.k += ((low ? 1 : 0) - this.k) * (now || ease(low ? 6 : 7, dt));
    const s = floor(e.frame, e.x, e.y, e.z, this.s); let to = this.yaw;
    if (s.across >= 0) { const a = s.across * Math.PI / 2; to = Math.abs(turn(to, a)) <= Math.PI / 2 ? a : a + Math.PI; }
    if (!low) to = e.yaw; const yaw = r.rotation.y + turn(r.rotation.y, to) * (now || ease(low ? 5 : 8, dt));
    const q = now || ease(6, dt); this.sx += (s.x - e.x - this.sx) * q; this.sz += (s.z - e.z - this.sz) * q; r.position.x += this.sx * this.k; r.position.z += this.sz * this.k;
    // На откосе тело лежит по земле, а не висит ногами в воздухе.
    let rx = 0, rz = 0, dy = 0;
    if (height) {
      const n = Math.sin(yaw), c = Math.cos(yaw), x = r.position.x, z = r.position.z, a = height(x + n * HALF, z + c * HALF), b = height(x - n * HALF, z - c * HALF), i = height(x + c * WIDE, z - n * WIDE), j = height(x - c * WIDE, z + n * WIDE);
      rx = clamp(-Math.atan2(a - b, HALF * 2), -0.7, 0.7); rz = clamp(Math.atan2(i - j, WIDE * 2), -0.7, 0.7); dy = clamp(Math.max((a + b) / 2, (i + j) / 2, height(x, z)) - height(x, z), 0, 0.3);
    }
    const g = now || ease(8, dt); this.rx += (rx - this.rx) * g; this.rz += (rz - this.rz) * g; this.dy += (dy - this.dy) * g;
    r.rotation.set(this.rx * this.k, yaw, this.rz * this.k); r.position.y += this.dy * this.k;
  }
}
