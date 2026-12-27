/** Сторона, где стоит чужой, от взгляда по часовой стрелке: 0 впереди, π/2 справа, ±π сзади. dx, dz — от героя к нему. */
export const side = (yaw: number, dx: number, dz: number): number => {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.atan2(dz * s - dx * c, dx * s + dz * c);
};
/** Стоит прямо перед глазами: его и так видно, тень нужна только при ударе. */
export const AHEAD = 0.6;

/** Слово о том, откуда ударили; перед глазами слов не нужно. */
export const foeAt = (a: number): string => Math.abs(a) <= AHEAD ? '' : Math.abs(a) > 2.2 ? 'foe.back' : a > 0 ? 'foe.right' : 'foe.left';
/** Надпись тому, кого бьют со спины или сбоку: не чаще раза в 4 с и только пока он не повернулся. */
export class Warn {
  private key = ''; private at: (() => number) | null = null; private next = 0;
  /** Ударили: какое слово показать, '' — никакого. now в секундах. */
  hit(now: number, at: () => number): string {
    const k = foeAt(at()); if (!k || now < this.next) return '';
    this.next = now + 4; this.key = k; this.at = at; return k;
  }
  /** Каждый кадр: слово, которое пора убрать, '' — ничего. */
  turned(): string {
    if (!this.at || Math.abs(this.at()) > AHEAD) return '';
    const k = this.key; this.key = ''; this.at = null; return k;
  }
}
