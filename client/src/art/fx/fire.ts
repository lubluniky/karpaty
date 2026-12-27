/** Огонь как вещь в мире: топка, костёр, факел, фонарь. Рисуют его общие Flames, Coals и Particles. */
import { Matrix4, Object3D, Vector3 } from 'three';
import { shared } from '../../engine/shared.ts';
import type { Fx } from './system.ts';

export interface FireLight { pos: Vector3; color: number; intensity: number; range: number }
export interface FireView {
  root: Object3D; light: FireLight;
  /** 0 угли, 1 маленький, 2 костёр, 3 большой; дробное можно */ setLevel(x: number): void;
  /** Ветер в м/с по миру. */ setWind(v: { x: number; z: number }): void;
  douse(): void; flare(): void; update(dt: number): void; dispose(): void;
}

export type FlameKind = 'torch' | 'lantern' | 'lamp' | 'furnace';
interface Preset { h: number; r: number; heat: number; freq: number; turb: number; alpha: number; li: number; range: number; spark: number; smoke: number; y: number }

// высота, радиус, жар, частота языков (на высоту огня), болтанка, плотность, сила света, дальность, искр/с, дыма/с, подъём
const FIRE: Preset[] = [
  { h: 0.17, r: 0.13, heat: 0.45, freq: 0.7, turb: 0.8, alpha: 0.7, li: 2.2, range: 5, spark: 1.2, smoke: 0.8, y: 0.05 },
  { h: 0.66, r: 0.21, heat: 0.95, freq: 0.85, turb: 0.9, alpha: 1, li: 9, range: 9, spark: 5, smoke: 1.4, y: 0.03 },
  { h: 1.38, r: 0.40, heat: 1.05, freq: 1.05, turb: 1, alpha: 1, li: 22, range: 14, spark: 15, smoke: 2.2, y: 0.03 },
  { h: 2.35, r: 0.62, heat: 1.12, freq: 1.25, turb: 1.05, alpha: 1, li: 48, range: 21, spark: 34, smoke: 3.4, y: 0.03 },
];
const SMALL: Record<FlameKind, Preset> = {
  torch: { h: 0.52, r: 0.115, heat: 1, freq: 0.75, turb: 0.95, alpha: 1, li: 7, range: 9, spark: 4, smoke: 0.5, y: 0 },
  lantern: { h: 0.17, r: 0.036, heat: 1.1, freq: 0.5, turb: 0.45, alpha: 0.95, li: 4, range: 8, spark: 0.4, smoke: 0, y: 0 },
  lamp: { h: 0.11, r: 0.022, heat: 1.1, freq: 0.45, turb: 0.35, alpha: 0.95, li: 2, range: 5, spark: 0, smoke: 0, y: 0 },
  furnace: { h: 0.60, r: 0.15, heat: 0.52, freq: 1.5, turb: 1.5, alpha: 0.62, li: 0, range: 1, spark: 3, smoke: 0, y: 0 },
};
const KEYS = Object.keys(FIRE[0]!) as (keyof Preset)[];
/** Плавный шум по времени для дрожи света. */
const wave = (t: number, s: number) => Math.sin(t * 7.3 + s) * 0.4 + Math.sin(t * 13.7 + s * 2.3) * 0.28 + Math.sin(t * 23.9 + s * 4.1) * 0.18 + Math.sin(t * 2.9 + s * 1.7) * 0.4;

export class Fire implements FireView {
  readonly root = new Object3D();
  readonly light: FireLight = { pos: new Vector3(), color: 0xff8a3a, intensity: 0, range: 10 };
  /** Для Flames: место, размеры, ветер. */
  readonly at = new Vector3(); readonly coalM = new Matrix4();
  h = 0; r = 0; heat = 0; freq = 1; turb = 1; alpha = 1; wx = 0; wz = 0; coal = 0;
  readonly seed: number;
  /** Огонь едет в вагоне: номер его системы отсчёта и ось. Частицы родятся в ней же. */ frame = 0; carrier: Object3D | null = null;
  private readonly own = new Vector3(); private inv = new Matrix4();
  private p: Preset; private lvl: number; private goal: number; private t: number;
  private lit = 1; private litGoal = 1; private boost = 0; private wind = { x: 0, z: 0 };
  private dueSpark = 0; private dueSmoke = 0; private pop = 1.5; private m = new Matrix4();
  constructor(private fx: Fx, level: number, private kind?: FlameKind) {
    this.seed = fx.particles.rnd() * 7; this.t = this.seed * 10; this.lvl = this.goal = kind ? 1 : level; this.p = { ...(kind ? SMALL[kind] : FIRE[0]!) };
    this.root.name = kind ?? 'fire'; if (!kind) this.blend(); this.coal = kind ? 0 : 1; fx.fires.push(this);
  }
  get hasCoals(): boolean { return !this.kind; }
  private blend(): void {
    const x = Math.max(0, Math.min(3, this.lvl)), i = Math.min(2, Math.floor(x)), f = x - i, a = FIRE[i]!, b = FIRE[i + 1]!;
    for (const k of KEYS) this.p[k] = a[k] + (b[k] - a[k]) * f;
  }
  setLevel(x: number): void { this.goal = x; this.litGoal = 1; }
  setWind(v: { x: number; z: number }): void { this.wind.x = v.x; this.wind.z = v.z; }
  douse(): void { if (this.litGoal) { this.litGoal = 0; for (let i = 0; i < 14; i++) this.puff(1.2); } }
  flare(): void { this.boost = 1; this.litGoal = 1; this.sparks(Math.min(70, 14 + this.p.spark * 2.2), 1.7); }
  private place(): Vector3 { return this.carrier ? this.own.copy(this.at).applyMatrix4(this.inv.copy(this.carrier.matrixWorld).invert()) : this.own.copy(this.at).add(shared.uOrigin.value); }
  private puff(k: number): void {
    const at = this.place();
    const q = this.fx.particles, a = q.rnd() * 6.283, d = q.rnd() * this.r * 0.7, s = Math.sqrt(this.p.h) * k;
    q.spawn('smoke', at.x + Math.cos(a) * d + this.wx * this.h * 0.7, at.y + this.h * (0.72 + q.rnd() * 0.3), at.z + Math.sin(a) * d + this.wz * this.h * 0.7, (q.rnd() - 0.5) * 0.2, 0.75 * s, (q.rnd() - 0.5) * 0.2, 0.75 * s, 1, -1e4, this.frame);
  }
  private sparks(n: number, k = 1): void {
    const q = this.fx.particles, at = this.place();
    for (let i = 0; i < n; i++) {
      const a = q.rnd() * 6.283, d = Math.sqrt(q.rnd()) * this.r, v = Math.sqrt(this.p.h) * k * (0.7 + q.rnd() * 1.3), side = (q.rnd() - 0.5) * 0.9;
      q.spawn(q.rnd() < 0.72 ? 'spark' : 'ember', at.x + Math.cos(a) * d, at.y + this.h * (0.08 + q.rnd() * 0.5), at.z + Math.sin(a) * d,
        Math.cos(a) * side * v * 0.6 + this.wind.x * 0.3, v * 1.25, Math.sin(a) * side * v * 0.6 + this.wind.z * 0.3, Math.max(0.5, Math.min(1.5, 0.75 + this.p.h * 0.22)), Math.min(1.3, 0.45 + this.p.h * 0.5), -1e4, this.frame);
    }
  }
  update(dt: number): void {
    const p = this.p; this.t += dt;
    if (this.lvl !== this.goal) { this.lvl += Math.max(-dt * 1.4, Math.min(dt * 1.4, this.goal - this.lvl)); if (!this.kind) this.blend(); }
    this.lit += Math.max(-dt * 2.6, Math.min(dt * 0.9, this.litGoal - this.lit));
    this.coal += (this.litGoal - this.coal) * Math.min(1, dt * (this.litGoal ? 1.5 : 0.35));
    this.boost = Math.max(0, this.boost - dt * 1.3);
    this.root.updateWorldMatrix(true, false); const e = this.root.matrixWorld.elements;
    const sc = Math.hypot(e[4]!, e[5]!, e[6]!), fl = wave(this.t, this.seed), b = this.boost * this.boost;
    this.at.set(e[12]!, e[13]! + p.y * sc, e[14]!);
    // У факела, лампы и топки уровень 0–1 — сколько горит: 0 погасло.
    const k = this.kind ? Math.max(0, Math.min(1.2, this.lvl)) : 1;
    this.h = p.h * sc * (0.35 + 0.65 * k) * (1 + fl * 0.045 + b * 0.55) * (0.25 + 0.75 * this.lit); this.r = p.r * sc * (1 + b * 0.18);
    this.heat = p.heat * this.lit * (1 + b * 0.35) * Math.min(1, k * 1.6); this.freq = p.freq; this.turb = p.turb; this.alpha = p.alpha;
    const gust = 0.75 + 0.25 * Math.sin(this.t * 0.9 + this.seed) + 0.15 * Math.sin(this.t * 2.3), lean = 0.13 / Math.sqrt(p.h + 0.35);
    this.wx = Math.max(-0.7, Math.min(0.7, this.wind.x * gust * lean)); this.wz = Math.max(-0.7, Math.min(0.7, this.wind.z * gust * lean));
    const l = this.light;
    l.pos.set(this.at.x + (wave(this.t * 0.7, 4) * 0.03 + this.wx * 0.4) * this.h, this.at.y + this.h * (0.42 + 0.03 * fl), this.at.z + (wave(this.t * 0.7, 9) * 0.03 + this.wz * 0.4) * this.h);
    l.intensity = p.li * k * sc * (1 + fl * 0.11 + b * 0.9) * (0.06 * this.coal + 0.94 * this.lit); l.range = p.range * sc * (1 + b * 0.25);
    if (!this.kind) { const s = p.r / 0.40 * 0.86 + 0.12; this.coalM.multiplyMatrices(this.root.matrixWorld, this.m.makeScale(s, s, s)); }
    if (this.lit > 0.4 && k > 0.05) {
      this.dueSpark += dt * p.spark * k * this.fx.rate; const n = Math.floor(this.dueSpark); if (n) { this.dueSpark -= n; this.sparks(n); }
      this.pop -= dt; if (this.pop < 0) { this.pop = 1.2 + this.fx.particles.rnd() * 3; if (p.spark > 1) this.sparks(3 + p.spark * 0.5, 1.45); }
      this.dueSmoke += dt * p.smoke * this.fx.rate; if (this.dueSmoke > 1) { this.dueSmoke -= 1; this.puff(1); }
    }
  }
  dispose(): void { const i = this.fx.fires.indexOf(this); if (i >= 0) this.fx.fires.splice(i, 1); this.root.removeFromParent(); }
}
