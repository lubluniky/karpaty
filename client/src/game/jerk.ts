/** Трогание и остановка телом: сцепки натягиваются от паровоза к хвосту, и каждый вагон дёргает в свой миг. Только картинка: в координаты и в сеть не попадает.
 *  Отсчёт общий со звуком сцепок (WAVE в audio/names.ts), поэтому лязг и толчок приходят вместе. */
import { WAVE } from '../audio/names.ts';
import { clamp } from './math.ts';

/** Наклон взгляда в пике, радианы (2,5°), и потолок, если толчки легли друг на друга (3°). */
export const TILT = 0.044, MOST = 0.052;
/** Туда и обратно, секунды; как быстро гаснет. Быстрой дрожи здесь нет нарочно: от неё мутит. */
const BACK = 0.75, FADE = 0.28;
const top = Math.atan(Math.PI * FADE / BACK), PEAK = Math.sin(top) * Math.exp(-top * BACK / Math.PI / FADE);
/** Сколько живёт толчок: свет под потолком качается дольше всех. */
const LONG = 7;

export class Jerk {
  private readonly on: { t: number; k: number }[] = [];
  /** k: 1 — тронулись, меньше нуля — встали: бросает вперёд. */
  go(k: number): void { if (this.on.length > 2) this.on.shift(); this.on.push({ t: 0, k }); }
  update(dt: number): void { for (let i = this.on.length - 1; i >= 0; i--) if ((this.on[i]!.t += dt) > LONG) this.on.splice(i, 1); }
  private sum(f: number, shape: (t: number) => number): number { let r = 0; for (const q of this.on) { const t = q.t - (WAVE[Math.max(0, f - 2)] ?? 0); if (t > 0) r += q.k * shape(t); } return r; }
  /** Наклон головы в вагоне f, радианы: больше нуля — откинуло назад, к хвосту. */
  tilt(f: number): number { return clamp(this.sum(f, pulse) * TILT, -MOST, MOST); }
  /** Насколько вагон отстал, пока сцепка не натянулась, метры. */
  lag(f: number): number { return this.sum(f, pulse) * 0.05; }
  /** Качание света под потолком, −1…1. */
  swing(f: number): number { return clamp(this.sum(f, (t) => Math.sin(t * 6.1) * Math.exp(-t / 1.7)), -1, 1); }
}
/** Один толчок высотой 1: резко туда, мягко обратно. */
function pulse(t: number): number { return Math.sin(Math.PI * t / BACK) * Math.exp(-t / FADE) / PEAK; }
