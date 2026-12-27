/** Дыхание паровоза: белый пар ударов из трубы в такт колёсам (сам дым рисует game/steam.ts), продувка цилиндров на трогании, свисток, предохранительный клапан. Ничего своего не рисует, только кормит Particles. */
import { Vector3, type Object3D } from 'three';
import { shared } from '../../engine/shared.ts';
import type { Fx } from './system.ts';

/** Места в осях паровоза; колесо 0,35 м, четыре выхлопа на оборот (locoext/MOTION.md). */
const STACK = [0, 3.60, 2.92] as const, COCKS = [[0.66, 0.30, 2.05], [-0.66, 0.30, 2.05], [0.66, 0.30, 2.62], [-0.66, 0.30, 2.62]] as const, WHISTLE = [-0.32, 3.62, -0.55] as const, VALVE = [0.0, 2.95, 0.35] as const;
const WHEELS = [1.55, 0.50, -0.55, -1.60].flatMap((z) => [[0.40, 0.06, z - 0.12] as const, [-0.40, 0.06, z - 0.12] as const]);
const BEAT = (2 * Math.PI * 0.35) / 4;

/** Выдох на трогании: из цилиндров вверх мимо окон кабины и из-под первого вагона мимо окон салона. */
const GASP = [[0.85, 0.6, 2.7], [-0.85, 0.6, 2.7], [1.35, 0.7, 0.3], [-1.35, 0.7, 0.3], [1.2, 0.5, -5.6], [-1.2, 0.5, -5.6], [1.2, 0.5, -9.2], [-1.2, 0.5, -9.2]] as const;

export class Steam {
  /** м/с со знаком */ speed = 0; /** 0–1 */ throttle = 0; fire = 0; pressure = 0; whistle = 0; brake = 0; /** Выдох, 0–1: игра ставит, здесь гаснет. */ gasp = 0;
  private path = 0; private beat = 0; private cock = 0; private hiss = 0; private toot = 0; private blow = 0; private grind = 0; private sigh = 0;
  private readonly p = new Vector3(); private readonly d = new Vector3();
  constructor(private readonly fx: Fx, private readonly loco: Object3D) {}
  /** Точка и направление из осей паровоза в настоящий мир; скорость паровоза частица получает в наследство. */
  private puff(kind: 'steam' | 'jet' | 'grit', at: readonly [number, number, number], vx: number, vy: number, vz: number, spread: number, size: number, life: number, keep: number): void {
    const q = this.fx.particles, e = this.loco.matrixWorld, r = () => (q.rnd() * 2 - 1) * spread; this.p.set(at[0] + r() * 0.05, at[1], at[2] + r() * 0.05).applyMatrix4(e).add(shared.uOrigin.value); this.d.set(vx + r(), vy + r() * 0.5, vz + r() + this.speed * keep); const l = this.d.length() || 1; this.d.transformDirection(e).multiplyScalar(l);
    q.spawn(kind, this.p.x, this.p.y, this.p.z, this.d.x, this.d.y, this.d.z, size * (0.8 + q.rnd() * 0.4), life);
  }
  update(dt: number): void {
    const v = Math.abs(this.speed), k = this.fx.rate, on = this.throttle > 0.03 && this.pressure > 0.03;
    // Выхлоп: на малом ходу редкие тяжёлые удары, на полном сливается в поток.
    this.path += v * dt; const b = Math.floor(this.path / BEAT);
    if (b !== this.beat) { this.beat = b; if (on) { const f = 0.45 + 0.55 * this.throttle, n = Math.max(1, Math.round((v < 4 ? 4 : 2) * k)); for (let i = 0; i < Math.min(2, n); i++) this.puff('steam', STACK, 0, (5.8 + i) * f, 0, 0.35, 1.5, 1.25, 0.75); } }
    // Трогается: кондуктор открыл продувку, пар стелется по обе стороны.
    if (on && v < 3.2) { this.cock += dt * 26 * k * (1 - v / 3.2); while (this.cock > 1) { this.cock -= 1; const c = COCKS[Math.floor(this.fx.particles.rnd() * 4) & 3]!, s = Math.sign(c[0]); this.puff(this.cock > 0.5 ? 'jet' : 'steam', c, s * 2.6, 0.15, 0.4, 0.35, 1.25, 1.2, 0.9); } }
    if (this.gasp > 0.03) { this.sigh += dt * 150 * k * this.gasp; this.gasp *= Math.exp(-dt / 0.7); while (this.sigh > 1) { this.sigh -= 1; const c = GASP[Math.floor(this.fx.particles.rnd() * 8) & 7]!, s = Math.sign(c[0]); this.puff('steam', c, s * 0.5, 3.4, 0, 0.6, 2.2, 1.3, 0.3); } }
    if (this.whistle > 0.05) { this.toot += dt * 34 * k * this.whistle; while (this.toot > 1) { this.toot -= 1; this.puff('jet', WHISTLE, 0, 4.6, 0, 0.35, 1.0, 1, 0.95); } }
    if (this.pressure > 0.93) { this.blow += dt * 40 * k; while (this.blow > 1) { this.blow -= 1; this.puff(this.blow > 0.4 ? 'jet' : 'steam', VALVE, 0, 6.5, 0, 0.40, 1.3, 1.2, 0.95); } }
    // Тормоз на ходу: колодки сыплют искрами назад по рельсу.
    if (this.brake > 0.25 && v > 1.5) { this.grind += dt * 90 * k * this.brake * Math.min(1, v / 8); while (this.grind > 1) { this.grind -= 1; const c = WHEELS[Math.floor(this.fx.particles.rnd() * 8) & 7]!; this.puff('grit', c, Math.sign(c[0]) * 0.5, 0.9, -Math.sign(this.speed) * 1.5, 0.9, 1, 1, 0.75); } }
    // Сальники всегда чуть парят.
    if (this.pressure > 0.1) { this.hiss += dt * 1.6 * k; if (this.hiss > 1) { this.hiss = 0; const s = this.fx.particles.rnd() < 0.5 ? 1 : -1; this.puff('steam', [s * 0.55, 0.5, 1.75], s * 0.4, 0.35, 0, 0.12, 0.6, 0.9, 0.95); } }
  }
}
