/** Тень с той стороны, откуда сейчас ударят. Начинается вместе со звуком знака: играют и без звука. */
import { svg } from './dom.ts';
import { AHEAD } from './side.ts';

interface Slot { g: SVGGElement; id: number; from: (() => number) | null; power: number; k: number; left: number; tail: number; deg: number; op: number }
export interface Strike { from(id: number, at: () => number, power: number, seconds: number, tail?: number): void; update(dt: number): void }

export function createStrike(root: Element): Strike {
  // Квадрат растянут на весь экран, поэтому тень ложится по краю и на iPhone, и на iPad.
  const one = '<g opacity="0"><rect x="-2" y="-2" width="4" height="4" fill="url(#strike-g)"/></g>';
  const box = svg(`<svg viewBox="-1 -1 2 2" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="strike-g" gradientUnits="userSpaceOnUse" cx="0" cy="-1.42" r="1.12"><stop offset=".3" stop-color="#4a0805" stop-opacity=".96"/><stop offset=".62" stop-color="#4a0805" stop-opacity=".6"/><stop offset="1" stop-color="#4a0805" stop-opacity="0"/></radialGradient></defs>${one}${one}${one}</svg>`, 'strike');
  root.prepend(box);
  const slots: Slot[] = [...box.querySelectorAll('g')].map((g) => ({ g, id: 0, from: null, power: 0, k: 0, left: 0, tail: 0, deg: NaN, op: 0 }));
  return {
    from(id, at, power, seconds, tail = 0) {
      let s = slots[0]!;
      for (const q of slots) { if (q.from && q.id === id) { s = q; break; } if (q.left + q.tail < s.left + s.tail) s = q; }
      s.id = id; s.from = at; s.power = power; s.left = seconds; s.tail = tail;
    },
    update(dt) {
      for (const s of slots) {
        if (!s.from) continue;
        // Ударил и стоит за спиной: слабая тень держится, пока к нему не повернулись.
        if (s.left > 0) s.left -= dt; else s.tail -= dt;
        const want = s.left > 0 ? s.power : s.tail > 0 && Math.abs(s.from()) > AHEAD ? s.power * 0.5 : 0;
        s.k += (want - s.k) * Math.min(1, dt * (want > s.k ? 14 : 4));
        if (want === 0 && s.tail <= 0 && s.k < 0.02) { s.from = null; s.k = 0; }
        // Игрок оборачивается, и тень едет вместе с чужим: видно, что повернулся туда.
        const deg = s.from ? Math.round(s.from() * 180 / Math.PI / 3) * 3 : s.deg, op = Math.round(s.k * 25) / 25;
        if (deg !== s.deg) { s.deg = deg; s.g.setAttribute('transform', `rotate(${deg})`); }
        if (op !== s.op) { s.op = op; s.g.setAttribute('opacity', String(op)); }
      }
    },
  };
}
