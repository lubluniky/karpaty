/**
 * Живой не рисуется вплотную к глазам: камера внутри чужого видит рваные куски одежды, а не страх.
 * Где он стоит, решает сервер, и это не трогаем: здесь только сдвиг рисунка. Отодвигаем по его же стороне, упёрся в стену — чуть вбок.
 * Дальше MOST и быстрее шага не уходит: пропавший из вида чужой хуже близкого. Чего не хватило, добирает наклон корпуса, beings.ts keepFace.
 * Всё в осях его вагона (на земле — мира).
 */
import { ease, turn } from './math.ts';

/** До лица и груди, метры; дальше MOST от места по правилам рисунок не бывает; STEP — шаг, м/с. */
export const GAP = 0.8, MOST = 0.4, STEP = 1.6;
/** Сколько ещё отступить, если голова или руки ушли вперёд: иначе в выпаде лицо окажется в камере. */
const LEAN = 0.95, SPIN = 20, SIDES = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, 3.1] as const, /** дальше этого от своей стороны не уходит, радианы */ ASIDE = 1, /** ближе этого стороны уже нет: глаза стоят в нём, годится любая */ CORE = 0.15, STAY = 9;
/** Шаг тела до стены: из x, z на dx, dz. */
export type Slide = (x: number, z: number, dx: number, dz: number, out: { x: number; z: number }) => void;
const P = { x: 0, z: 0 };

export class Apart {
  /** Сдвиг рисунка. */
  x = 0; z = 0;
  /** Сторона от глаз, радианы, и какой обход стены выбран. */ private dir = 0; private side = 0; private lean = 0; private fresh = true;
  /** Глаза и сдвиг прошлого кадра и сколько рисунку можно пройти в этом. */ private px = 0; private pz = 0; private lx = 0; private lz = 0; private far = 0;
  reset(): void { this.x = this.z = this.dir = this.side = this.lean = 0; this.fresh = true; }

  /** ex, ez — глаза; x, z — место по правилам; yaw — куда он смотрит; lean — насколько лицо ближе к глазам, чем подошвы. */
  update(dt: number, ex: number, ez: number, x: number, z: number, yaw: number, lean: number, slide: Slide): void {
    const dx = x - ex, dz = z - ez, d = Math.hypot(dx, dz), k = this.fresh ? 1 : ease(30, dt);
    // Игрок сам идёт в него — он пятится и обходит быстрее него, иначе шагом. Появился вплотную — встаёт сразу.
    this.far = this.fresh ? MOST : STEP * dt + Math.min(0.3, Math.hypot(ex - this.px, ez - this.pz) * 2); this.px = ex; this.pz = ez; this.lx = this.x; this.lz = this.z;
    // Сторона. Вплотную она скачет от каждого сантиметра, поэтому держим прошлую; прошлой нет — он пришёл оттуда, куда у него спина. Обходит глаза по дуге, а не сквозь них.
    const to = d < 0.12 ? (this.fresh ? yaw + Math.PI : this.dir) : Math.atan2(dx, dz), w = turn(this.dir, to), most = SPIN * dt, late = !this.fresh && Math.abs(w) > most; this.dir = late ? this.dir + Math.sign(w) * most : to;
    this.lean += (Math.min(LEAN, Math.max(0, lean)) - this.lean) * (this.fresh ? 1 : ease(35, dt)); const need = GAP + this.lean; let tx = 0, tz = 0;
    if (d < need || late) {
      // Остаться на месте — тоже выход: лучше близко, чем за спиной.
      const far = Math.max(need, d); let best = Math.min(need, d) + (this.side === STAY ? 0.07 : 0), side = STAY;
      for (const a of SIDES) {
        this.put(ex, ez, x, z, this.dir + a, far, slide); const qx = P.x - ex, qz = P.z - ez, q = Math.hypot(qx, qz); if (d > CORE && Math.abs(turn(this.dir, Math.atan2(qx, qz))) > ASIDE || Math.hypot(P.x - x, P.z - z) > MOST + 0.02) continue;
        const mark = Math.min(need, q) - Math.abs(a) * 0.12 + (a === this.side ? 0.07 : 0); if (mark > best) { best = mark; side = a; tx = P.x - x; tz = P.z - z; }
      }
      this.side = side;
    } else this.side = 0;
    this.fresh = false; this.go(x, z, this.x + (tx - this.x) * k, this.z + (tz - this.z) * k, slide);
  }
  /** Отступить ещё на dx, dz от нынешнего рисунка в том же кадре. В out — новое место. */
  back(x: number, z: number, dx: number, dz: number, slide: Slide, out: { x: number; z: number }): void {
    const rx = x - this.x, rz = z - this.z; this.go(rx, rz, this.x + dx, this.z + dz, slide); out.x = rx + this.x; out.z = rz + this.z;
  }
  /** Сдвиг sx, sz: не длиннее MOST, не дальше шага от прошлого кадра, не сквозь стену. */
  private go(x: number, z: number, sx: number, sz: number, slide: Slide): void {
    const l = Math.hypot(sx, sz); if (l > MOST) { sx *= MOST / l; sz *= MOST / l; }
    // Переходит вокруг своего места по дуге: по прямой прошёл бы через глаза того, кто бежит сквозь него.
    const was = Math.hypot(this.lx, this.lz), now = Math.hypot(sx, sz), w = Math.hypot(sx - this.lx, sz - this.lz);
    if (w > this.far) {
      if (was > 0.15 && now > 0.15) { const from = Math.atan2(this.lx, this.lz), by = turn(from, Math.atan2(sx, sz)), most = this.far / was, a = from + Math.max(-most, Math.min(most, by)), r = was + Math.max(-this.far, Math.min(this.far, now - was)); sx = Math.sin(a) * r; sz = Math.cos(a) * r; }
      else { sx = this.lx + (sx - this.lx) * this.far / w; sz = this.lz + (sz - this.lz) * this.far / w; }
    }
    if (Math.hypot(sx, sz) < 1e-5) { this.x = this.z = 0; return; }
    // Место по правилам в самой стене (порог, тендер): скольжение выбросило бы его через всю кабину.
    slide(x, z, sx, sz, P); this.x = P.x - x; this.z = P.z - z; if (Math.hypot(this.x, this.z) > MOST + 0.05) { this.x = sx; this.z = sz; }
  }
  /** В P — место в стороне a от глаз на расстоянии far, насколько пускают стены и MOST. */
  private put(ex: number, ez: number, x: number, z: number, a: number, far: number, slide: Slide): void {
    const dx = ex + Math.sin(a) * far - x, dz = ez + Math.cos(a) * far - z, l = Math.hypot(dx, dz), k = l > MOST ? MOST / l : 1; slide(x, z, dx * k, dz * k, P);
  }
}
