/** Дерево, к которому ведёт метка «нарубайте дров»: ближайшая к герою ель, которая ещё стоит; без сокиры ель не взять, тогда сухостой. Слово на метке называет именно его. */
import type { World } from '../world/types.ts';
import type { ReplicatedState } from '../net/types.ts';
import { ITEMS } from './data.ts';

const FAR = 34, at = { x: 0, y: 0, z: 0 };
let last = -1, next = 0, want = '';
const axe = (s: ReplicatedState): boolean => s.self.slots.some((q) => q.n > 0 && (ITEMS[s.items[q.item] ?? '']?.chop ?? 0) > 1);
/** Кладёт место в out и говорит, нашлось ли. Ищем дважды в секунду и держимся выбранного, пока оно стоит и рядом нет заметно ближе. */
export function nearTree(w: World, s: ReplicatedState, x: number, z: number, now: number, out: { x: number; y?: number; z: number; word?: string }): boolean {
  const stands = (i: number) => { if (i < 0 || w.objectType(i) !== want) return false; w.objectPos(i, at); return w.nearestObject(at.x, at.z, 0.05) === i; }, far = (i: number) => { w.objectPos(i, at); return Math.hypot(at.x - x, at.z - z); };
  if (now > next) {
    next = now + 500; want = axe(s) ? 'spruce' : 'deadwood'; const held = stands(last) ? far(last) : 1e9; let best = -1, d = 1e9;
    for (let r = 1; r < FAR && best < 0; r += 2.2) for (let k = 0, n = Math.ceil(r * 2.5) + 4; k < n; k++) { const a = k / n * Math.PI * 2, i = w.nearestObject(x + Math.sin(a) * r, z + Math.cos(a) * r, 1.4); if (i < 0 || !stands(i)) continue; const q = far(i); if (q < d) { d = q; best = i; } }
    if (held > d + 3 || held > FAR) last = best;
  }
  if (last < 0) return false; w.objectPos(last, at); out.x = at.x; out.y = at.y + 1.3; out.z = at.z; out.word = `object.${want}`; return true;
}

const IRON = 7; let heap = -1, later = 0;
/** Куча железа в сарае, к которой ведёт метка: ближайшая к герою, где ещё есть что отрывать. Издали метка остаётся на самом сарае, x0 и z0 — его середина: сквозь стену куча звала бы мимо дверей. */
export function nearScrap(w: World, x0: number, z0: number, x: number, z: number, now: number, out: { x: number; y?: number; z: number; word?: string }): boolean {
  if (Math.hypot(x - x0, z - z0) > IRON) { heap = -1; later = 0; return false; }
  if (now > later) {
    later = now + 500; heap = -1; let d = 1e9;
    for (let a = -4; a <= 4; a += 0.5) for (let b = -4; b <= 4; b += 0.5) { const i = w.nearestObject(x0 + a, z0 + b, 0.1); if (i < 0 || w.objectType(i) !== 'scrap') continue; w.objectPos(i, at); const q = Math.hypot(at.x - x, at.z - z); if (q < d) { d = q; heap = i; } }
  }
  if (heap < 0) return false; w.objectPos(heap, at); out.x = at.x; out.y = at.y + 0.6; out.z = at.z; out.word = 'object.scrap'; return true;
}
