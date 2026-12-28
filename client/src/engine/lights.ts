/** Отбор света: сколько бы огней ни горело, в шейдере их всегда поровну. Смена плавная, гаснет один — разгорается другой. */
import { Vector3, type Texture } from 'three';
import type { Light } from './types.ts';

/** Занявший место уступает его, только если соперник заметнее на треть: иначе на границе лампы мигают. */
const KEEP = 1.33;
const FADE = 0.35;
/** Точечная лампа с key ждать не может: вещь в руке светит две секунды, и треть секунды на смену мест — это пропущенный жест. */
const HASTE = 3;

/** Источник вместе с местом в координатах сцены. */
export interface Lit { l: Light; pos: Vector3; dir: Vector3; /** заметность в этом кадре. Поле, а не ответ функции: иначе V8 кладёт в кучу по числу на лампу */ s: number }
export interface Slot {
  src: Lit | null; /** 0–1 */ fade: number; /** уже с мерцанием, группой и плавностью */ power: number;
  pos: Vector3; dir: Vector3; color: number; range: number; base: number; flicker: number; angle: number; soft: number; baked: boolean; hand: boolean; cookie: Texture | null; sun: boolean; phase: number;
}

const wave = (t: number, p: number) => 0.5 * Math.sin(t * 11.3 + p) + 0.3 * Math.sin(t * 6.7 + p * 1.7) + 0.2 * Math.sin(t * 23.9 + p * 2.3);
export const near = (a: Lit, at: Vector3): void => {
  const l = a.l, power = l.intensity * (l.glow ? l.glow.level : 1);
  a.s = power > 0 && l.range > 0 ? ((power * l.range) / (1 + a.pos.distanceToSquared(at) / (l.range * l.range))) * (l.kind === 'point' ? 1 + (l.key ?? 0) : 1) : 0;
};
export const rank = (a: Lit): void => { a.s = a.l.kind === 'spot' && a.l.intensity > 0 ? (a.l.key ?? 0) : 0; };

export class Picker {
  readonly slots: Slot[];
  private readonly kind: Light['kind'];
  private readonly score: (a: Lit, at: Vector3) => void;
  private readonly top: (Lit | null)[];
  private readonly marks: Float64Array;

  constructor(count: number, kind: Light['kind'], score: (a: Lit, at: Vector3) => void) {
    this.kind = kind; this.score = score; this.top = Array.from({ length: count }, () => null); this.marks = new Float64Array(count);
    this.slots = Array.from({ length: count }, (_, i) => ({ src: null, fade: 0, power: 0, pos: new Vector3(0, -999, 0), dir: new Vector3(0, 0, 1), color: 0xffffff, range: 1, base: 0, flicker: 0, angle: 0.4, soft: 0.4, baked: false, hand: false, cookie: null, sun: false, phase: i * 2.1 }));
  }

  /** Лучший в прошлом update. */
  get best(): Lit | null { return this.top[0]!; }
  drop(a: Lit): void { for (const s of this.slots) if (s.src === a) s.src = null; }

  /** skip — тот, кого сейчас держит другой отбор. */
  update(dt: number, list: Lit[], at: Vector3, time: number, skip: Lit | null): void {
    const { top, marks, slots } = this, n = slots.length;
    top.fill(null); marks.fill(0);
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (a.l.kind !== this.kind || a === skip) continue;
      this.score(a, at); let s = a.s;
      if (s <= 0) continue;
      for (let k = 0; k < n; k++) if (slots[k]!.src === a) s *= KEEP;
      for (let k = 0; k < n; k++) if (s > marks[k]!) {
        for (let m = n - 1; m > k; m--) { marks[m] = marks[m - 1]!; top[m] = top[m - 1]!; }
        marks[k] = s; top[k] = a; break;
      }
    }
    let rush = 1;
    for (let k = 0; k < n; k++) { const a = top[k]; if (!a || a.l.kind !== 'point' || !a.l.key) continue; let has = false; for (let m = 0; m < n; m++) if (slots[m]!.src === a && slots[m]!.fade === 1) has = true; if (!has) rush = HASTE; }
    for (let k = 0; k < n; k++) {
      const s = slots[k]!, on = s.src !== null && top.includes(s.src);
      s.fade = Math.min(1, Math.max(0, s.fade + ((on ? dt : -dt) * rush) / FADE));
      if (!on && s.fade === 0) s.src = null;
    }
    // Новичок ждёт, пока освободится место: лампа никогда не прыгает зажжённой.
    for (let k = 0; k < n; k++) {
      const a = top[k];
      if (!a) continue;
      let free: Slot | null = null, has = false;
      for (let m = 0; m < n; m++) { const s = slots[m]!; if (s.src === a) has = true; else if (s.src === null && s.fade === 0 && !free) free = s; }
      if (!has && free) { free.src = a; free.fade = Math.min(1, dt / FADE); }
    }
    for (let k = 0; k < n; k++) {
      const s = slots[k]!;
      if (s.src) {
        const l = s.src.l;
        s.pos.copy(s.src.pos); s.dir.copy(s.src.dir); s.color = l.color; s.range = l.range; s.base = l.intensity * (l.glow ? l.glow.level : 1);
        s.flicker = l.flicker ?? 0; s.angle = l.angle ?? 0.4; s.soft = l.soft ?? 0.5; s.baked = l.baked ?? false; s.hand = l.hand ?? false; s.cookie = l.cookie ?? null; s.sun = l.sun ?? false;
      }
      s.power = s.base * s.fade * s.fade * (3 - 2 * s.fade) * (1 + s.flicker * 0.3 * wave(time, s.phase));
    }
  }
}
