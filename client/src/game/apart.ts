/**
 * Живой не рисуется вплотную к глазам: камера внутри чужого видит рваные куски одежды, а не страх.
 * Где он стоит, решает сервер, и это не трогаем: здесь только сдвиг рисунка. Отодвигаем по его же стороне, упёрся в стену — вбок. Всё в осях его вагона (на земле — мира).
 */
import { ease, turn } from './math.ts';

/** До лица и груди, метры. Ближе HARD не бывает и на бегу, пока плавный сдвиг догоняет. */
export const GAP = 0.8, HARD = 0.62;
/** Сколько ещё отступить, если голова или руки ушли вперёд: иначе в выпаде лицо окажется в камере. */
const LEAN = 0.95, SPIN = 9, SIDES = [0, 0.55, -0.55, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4] as const;
/** Шаг тела до стены: из x, z на dx, dz. */
export type Slide = (x: number, z: number, dx: number, dz: number, out: { x: number; z: number }) => void;
const P = { x: 0, z: 0 };

export class Apart {
  /** Сдвиг рисунка. */
  x = 0; z = 0;
  /** Сколько метров до лица не хватило: отступать некуда. */
  short = 0;
  /** Сторона от глаз, радианы, и сколько к ней добавил обход стены. */ private dir = 0; private turn = 0; private side = 0; private lean = 0; private fresh = true; /** Место, найденное обходом. */ private gx = 0; private gz = 0;
  reset(): void { this.x = this.z = this.short = this.dir = this.turn = this.side = this.lean = this.gx = this.gz = 0; this.fresh = true; }

  /** ex, ez — глаза; x, z — место по правилам; yaw — куда он смотрит; lean — насколько лицо ближе к глазам, чем подошвы. */
  update(dt: number, ex: number, ez: number, x: number, z: number, yaw: number, lean: number, slide: Slide): void {
    const dx = x - ex, dz = z - ez, d = Math.hypot(dx, dz), k = this.fresh ? 1 : ease(18, dt);
    // Сторона. Вплотную она скачет от каждого сантиметра, поэтому держим прошлую; прошлой нет — он пришёл оттуда, куда у него спина. Обходит глаза по дуге, а не сквозь них.
    const to = d < 0.12 ? (this.fresh ? yaw + Math.PI : this.dir) : Math.atan2(dx, dz), w = turn(this.dir, to), most = SPIN * dt; const late = !this.fresh && Math.abs(w) > most; this.dir = late ? this.dir + Math.sign(w) * most : to;
    this.lean += (Math.min(LEAN, Math.max(0, lean)) - this.lean) * (this.fresh ? 1 : ease(35, dt)); this.short = 0; const need = GAP + this.lean; let tx = 0, tz = 0;
    if (d < need || late) {
      const far = Math.max(need, d); let best = -1e9, side = 0;
      for (const a of SIDES) {
        this.put(ex, ez, x, z, this.dir + a, far, slide); const got = Math.min(need, Math.hypot(P.x - ex, P.z - ez)), mark = got - Math.abs(a) * 0.06 + (a === this.side ? 0.07 : 0); if (mark > best) { best = mark; side = a; }
        if (a === 0 && this.side === 0 && got > need - 0.03) break;
      }
      this.side = side; this.turn += (side - this.turn) * k; this.put(ex, ez, x, z, this.dir + this.turn, far, slide); tx = P.x - x; tz = P.z - z;
      if (Math.hypot(x + tx - ex, z + tz - ez) < need - 0.12) { this.around(ex, ez, x, z, tx, tz, need, slide); tx = this.gx; tz = this.gz; } else this.gx = this.gz = 0;
    } else this.side = this.turn = this.gx = this.gz = 0;
    this.x += (tx - this.x) * k; this.z += (tz - this.z) * k; this.fresh = false; if (d < need || late) this.short = Math.max(0, need - Math.hypot(x + this.x - ex, z + this.z - ez));
    // Игрок бежит прямо в него: ждать плавного сдвига нельзя.
    const px = x + this.x - ex, pz = z + this.z - ez, q = Math.hypot(px, pz); if (q >= HARD || d >= need && !late) return;
    this.put(ex, ez, x, z, q > 0.2 ? Math.atan2(px, pz) : this.dir + this.turn, HARD, slide); if (Math.hypot(P.x - ex, P.z - ez) > q) { this.x = P.x - x; this.z = P.z - z; }
  }
  /** В P — место в стороне a от глаз на расстоянии far, насколько пускают стены. */
  private put(ex: number, ez: number, x: number, z: number, a: number, far: number, slide: Slide): void { slide(x, z, ex + Math.sin(a) * far - x, ez + Math.cos(a) * far - z, P); }
  /** Угол или ниша: от уже найденного места ещё два шага вдоль стен, туда, где дальше от глаз и ближе к прошлому кадру. */
  private around(ex: number, ez: number, x: number, z: number, tx: number, tz: number, need: number, slide: Slide): void {
    let bx = tx, bz = tz, best = Math.min(need, Math.hypot(x + tx - ex, z + tz - ez));
    if (this.gx !== 0 || this.gz !== 0) { slide(x, z, this.gx, this.gz, P); const got = Math.min(need, Math.hypot(P.x - ex, P.z - ez)) + 0.1; if (got > best) { best = got; bx = P.x - x; bz = P.z - z; } }
    for (let n = 0; n < 2; n++) {
      const fx = n ? bx : 0, fz = n ? bz : 0; if (n && best >= need - 0.12) break;
      for (let i = 0; i < 12; i++) for (let k = 1; k <= 3; k++) {
        const a = i * Math.PI / 6, w = k * 0.4; slide(x + fx, z + fz, Math.sin(a) * w, Math.cos(a) * w, P);
        const mark = Math.min(need, Math.hypot(P.x - ex, P.z - ez)) - Math.hypot(P.x - x - this.x, P.z - z - this.z) * 0.05; if (mark > best) { best = mark; bx = P.x - x; bz = P.z - z; }
      }
    }
    this.gx = bx; this.gz = bz;
  }
}
