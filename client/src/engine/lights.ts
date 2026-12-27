/** Отбор света: сколько бы огней ни горело, в шейдере их ровно четыре. Смена плавная, гаснет один — разгорается другой. */
import { Vector3 } from 'three';
import type { PointLight } from './types.ts';

export const SLOTS = 4;
/** Занявший место уступает его, только если соперник заметнее на треть: иначе на границе лампы мигают. */
const KEEP = 1.33;
const FADE = 0.4;

export interface Slot { src: PointLight | null; /** 0–1 */ fade: number; pos: Vector3; color: number; range: number; /** уже с мерцанием и плавностью */ power: number; base: number; flicker: number; phase: number }

const wave = (t: number, p: number) => 0.5 * Math.sin(t * 11.3 + p) + 0.3 * Math.sin(t * 6.7 + p * 1.7) + 0.2 * Math.sin(t * 23.9 + p * 2.3);

export class LightPicker {
  readonly list: PointLight[] = [];
  readonly slots: Slot[] = Array.from({ length: SLOTS }, (_, i) => ({ src: null, fade: 0, pos: new Vector3(0, -999, 0), color: 0xffffff, range: 1, power: 0, base: 0, flicker: 0, phase: i * 2.1 }));
  /** Огонь для тумана: место и радиус уже плавные. */
  readonly fire = { pos: new Vector3(0, -999, 0), range: 0, color: 0xffffff, power: 0 };
  private from: Slot | null = null;
  private fireFade = 0;
  private top: (PointLight | null)[] = Array.from({ length: SLOTS }, () => null);
  private rank = new Float64Array(SLOTS);

  add(l: PointLight): void { if (!this.list.includes(l)) this.list.push(l); }
  remove(l: PointLight): void {
    const i = this.list.indexOf(l);
    if (i >= 0) this.list.splice(i, 1);
    for (const s of this.slots) if (s.src === l) s.src = null;
  }

  private score(l: PointLight, at: Vector3): number {
    if (l.intensity <= 0 || l.range <= 0) return 0;
    const dx = l.pos.x - at.x, dy = l.pos.y - at.y, dz = l.pos.z - at.z;
    return (l.intensity * l.range) / (1 + (dx * dx + dy * dy + dz * dz) / (l.range * l.range));
  }

  update(dt: number, at: Vector3, time: number): void {
    const { top, rank, slots, list } = this;
    top.fill(null); rank.fill(0);
    for (let i = 0; i < list.length; i++) {
      const l = list[i]!;
      let s = this.score(l, at);
      if (s <= 0) continue;
      for (let k = 0; k < SLOTS; k++) if (slots[k]!.src === l) s *= KEEP;
      for (let k = 0; k < SLOTS; k++) if (s > rank[k]!) {
        for (let m = SLOTS - 1; m > k; m--) { rank[m] = rank[m - 1]!; top[m] = top[m - 1]!; }
        rank[k] = s; top[k] = l; break;
      }
    }
    for (let k = 0; k < SLOTS; k++) {
      const s = slots[k]!, l = s.src, on = l !== null && top.includes(l);
      s.fade = Math.min(1, Math.max(0, s.fade + (on ? dt : -dt) / FADE));
      if (!on && s.fade === 0) s.src = null;
    }
    // Новичок ждёт, пока освободится место: лампа никогда не прыгает зажжённой.
    for (let k = 0; k < SLOTS; k++) {
      const l = top[k];
      if (!l) continue;
      let free: Slot | null = null, has = false;
      for (let m = 0; m < SLOTS; m++) { const s = slots[m]!; if (s.src === l) has = true; else if (s.src === null && s.fade === 0 && !free) free = s; }
      if (!has && free) { free.src = l; free.fade = Math.min(1, dt / FADE); }
    }
    let best: Slot | null = null, most = 0;
    for (let k = 0; k < SLOTS; k++) {
      const s = slots[k]!, l = s.src;
      if (l) { s.pos.copy(l.pos); s.color = l.color; s.range = l.range; s.base = l.intensity; s.flicker = l.flicker ?? 0; }
      const f = s.fade * s.fade * (3 - 2 * s.fade);
      s.power = s.base * f * (1 + s.flicker * 0.3 * wave(time, s.phase));
      if (s.flicker > 0 && s.fade > 0) { const r = this.score2(s, at) * (s === this.from ? KEEP : 1); if (r > most) { most = r; best = s; } }
    }
    if (this.from !== best) { this.fireFade = Math.max(0, this.fireFade - dt / FADE); if (this.fireFade === 0) this.from = best; }
    else if (best) this.fireFade = Math.min(1, this.fireFade + dt / FADE);
    const f = this.fire, s = this.from;
    if (s && this.fireFade > 0) {
      f.pos.copy(s.pos); f.color = s.color; f.range = s.range * this.fireFade * Math.sqrt(s.fade); f.power = s.power * this.fireFade;
    } else { f.range = 0; f.power = 0; }
  }

  private score2(s: Slot, at: Vector3): number {
    const dx = s.pos.x - at.x, dz = s.pos.z - at.z;
    return (s.base * s.range * s.fade) / (1 + (dx * dx + dz * dz) / (s.range * s.range));
  }
}
