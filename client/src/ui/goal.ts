/** Где вещь из задания. Место берём у живых предметов из сети: сдвинули вещь или поезд — метка идёт следом. */
import type { Net, NetEntity } from '../net/types.ts';
import { Kind } from '../net/proto.gen.ts';

/** Дела по желанию: в главе они помечены side. */
const SIDE = new Set<string>();
for (const [path, list] of Object.entries(import.meta.glob('../../../data/chapters/ch*.json', { eager: true, import: 'quests' }) as Record<string, { id: string; side?: boolean }[] | undefined>)) for (const q of list ?? []) if (q.side) SIDE.add(`${/ch\d+/.exec(path)![0]}.${q.id}`);
/** Главное задание: первое несделанное. Дело по желанию уступает любому другому. */
export const chief = <Q extends { id: string; done: boolean }>(quests: readonly Q[]): Q | null => { let side: Q | null = null; for (let i = 0; i < quests.length; i++) { const q = quests[i]!; if (q.done) continue; if (!SIDE.has(q.id)) return q; side ??= q; } return side; };

export interface Spot { x: number; y: number; z: number }
export type Points = Record<string, { x: number; z: number; y?: number; word?: string } | undefined>;
type Want = { item?: string | readonly [string, string]; /** Пока вещь ни у кого, ищем её, потом следующее. */ then?: Want; fit?: string; point?: string; aboard?: boolean };
/** Ключ — задание и шаг. Чего здесь нет, у того нет одного места. */
const WANT: Record<string, Want> = {
  'ch1.wake.0': { item: ['ticket_left', 'ticket_right'] },
  'ch1.radio.0': { fit: 'radio' }, 'ch1.radio.1': { fit: 'radio' },
  'ch1.axe.0': { item: 'axe' }, 'ch1.wood.0': { point: 'logs' },
  'ch1.windows.0': { aboard: true, then: { item: 'nails' } }, 'ch1.windows.1': { aboard: true, then: { fit: 'workbench' } }, 'ch1.windows.2': { aboard: true },
  'ch1.steam.0': { fit: 'firebox' },
  'ch1.depart.0': { fit: 'handbrake' }, 'ch1.depart.1': { aboard: true }, 'ch1.depart.2': { fit: 'throttle' },
  'ch1.tree.0': { item: 'saw' }, 'ch1.tree.1': { point: 'tree' }, 'ch1.go_on.0': { aboard: true },
  'ch2.gate.0': { item: 'crank_broken' }, 'ch2.iron.0': { point: 'iron' }, 'ch2.crank.0': { aboard: true, then: { fit: 'workbench' } }, 'ch2.winch.0': { point: 'winch' }, 'ch2.winch.1': { point: 'winch' },
  'ch2.steam.0': { fit: 'firebox' }, 'ch2.depart.0': { fit: 'handbrake' }, 'ch2.depart.1': { aboard: true }, 'ch2.depart.2': { fit: 'throttle' },
};
/** Отказ и вещь, в которой дело. */
const BLAME: Record<string, Want> = { 'fail.handbrake': { fit: 'handbrake' } };
export interface Goal { /** Сейчас open: задание и шаг, '' — нет. */ readonly step: string; /** До цели по земле, м. */ readonly far: number; /** Как назвать место: ключ слова. */ readonly word: string; find(out: Spot, points?: Points): boolean; /** Отказали из-за другой вещи: 10 секунд метка ведёт к ней. */ blame(key: string): void; readonly blamed: boolean }
export function createGoal(net: Net): Goal {
  const s = net.state; let step = '', id = '', n = -1, seen: NetEntity | null = null, next = 0, far = 0, why: Want | null = null, until = 0, word = '';
  const look = (kind: number, name: string, me: NetEntity): NetEntity | null => { let best: NetEntity | null = null, d = 1e9; for (const e of s.entities.values()) { if (e.kind !== kind || e.typeName !== name) continue; const q = Math.hypot(e.wx - me.wx, e.wz - me.wz) + (e.frame === me.frame ? 0 : 3); if (q < d) { d = q; best = e; } } return best; };
  const put = (out: Spot, x: number, y: number, z: number, me: NetEntity) => { out.x = x; out.y = y; out.z = z; far = Math.hypot(x - me.wx, z - me.wz); return true; };
  const at = (w: Want, out: Spot, me: NetEntity, points?: Points): boolean => {
    if (w.item || w.fit) {
      if (!seen || s.entities.get(seen.id) !== seen || performance.now() > next) { next = performance.now() + 400; const hero = (s.mates.find((m) => m.id === s.me)?.hero ?? 0) & 1; seen = w.fit ? look(Kind.build, w.fit, me) : look(Kind.item, typeof w.item === 'string' ? w.item : w.item![hero]!, me); }
      if (seen) word = `${w.fit ? 'build' : 'item'}.${seen.typeName}`; if (seen) return put(out, seen.wx, seen.wy + 0.12, seen.wz, me); return w.then ? at(w.then, out, me, points) : false;
    }
    if (w.point) { const p = points?.[w.point]; word = p?.word || `ui.goal.${w.point}`; return p ? put(out, p.x, p.y ?? me.wy + 1, p.z, me) : false; }
    const car = s.frames[2]; if (w.aboard && me.frame === 0) word = 'ui.goal.train'; if (w.aboard && me.frame === 0) return car ? put(out, car.x, car.y + 2, car.z, me) : false; return w.then ? at(w.then, out, me, points) : false;
  };
  return {
    get step() { return step; }, get far() { return far; }, get word() { return word; },
    get blamed() { return why !== null; },
    blame(k) { const w = BLAME[k]; if (w) { why = w; until = performance.now() + 10000; seen = null; } },
    find(out, points) {
      if (why && performance.now() > until) { why = null; seen = null; }
      const q = chief(s.quests);
      const me = s.entities.get(s.me); if (why && me) return at(why, out, me, points);
      if (!q) { step = id = ''; return false; } if (q.id !== id || q.step !== n) { id = q.id; n = q.step; step = `${id}.${n}`; seen = null; }
      const w = WANT[step]; return !!w && !!me && at(w, out, me, points);
    },
  };
}
