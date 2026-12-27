/** Где вещь из задания. Место берём у живых предметов из сети: сдвинули вещь или поезд — метка идёт следом. */
import type { Net, NetEntity } from '../net/types.ts';
import { Kind } from '../net/proto.gen.ts';
import { CARS, car, SCONCE, toWorld } from '../game/train.ts';

/** Дела по желанию: в главе они помечены side. */
const SIDE = new Set<string>();
for (const [path, list] of Object.entries(import.meta.glob('../../../data/chapters/ch*.json', { eager: true, import: 'quests' }) as Record<string, { id: string; side?: boolean }[] | undefined>)) for (const q of list ?? []) if (q.side) SIDE.add(`${/ch\d+/.exec(path)![0]}.${q.id}`);
/** Главное задание: первое несделанное. Дело по желанию уступает любому другому. */
export const chief = <Q extends { id: string; done: boolean }>(quests: readonly Q[]): Q | null => { let side: Q | null = null; for (let i = 0; i < quests.length; i++) { const q = quests[i]!; if (q.done) continue; if (!SIDE.has(q.id)) return q; side ??= q; } return side; };

export interface Spot { x: number; y: number; z: number }
export type Points = Record<string, { x: number; z: number; y?: number; word?: string } | undefined>;
type Want = { item?: string | readonly [string, string]; /** Пока вещь ни у кого, ищем её, потом следующее. */ then?: Want; fit?: string; /** Вещь только этого вагона: таких в поезде несколько. */ car?: number; /** Не сама вещь, а место в её вагоне. */ on?: readonly [number, number, number]; point?: string; aboard?: boolean; /** Ключ слова, если у места нет своего. */ word?: string; /** Только пока поезд стоит. */ still?: boolean; /** Метка горит всё время, и разбитое окно её не уводит. */ keen?: true };
/** Ключ — задание и шаг. Чего здесь нет, у того нет одного места. */
const WANT: Record<string, Want> = {
  'ch1.wake.0': { item: ['ticket_left', 'ticket_right'] },
  'ch1.radio.0': { fit: 'radio' }, 'ch1.radio.1': { fit: 'radio' },
  'ch1.axe.0': { item: 'axe' }, 'ch1.wood.0': { point: 'logs' },
  'ch1.windows.0': { aboard: true, then: { item: 'nails' } }, 'ch1.windows.1': { aboard: true, then: { fit: 'workbench' } }, 'ch1.windows.2': { aboard: true },
  'ch1.steam.0': { fit: 'firebox' },
  'ch1.depart.0': { fit: 'handbrake' }, 'ch1.depart.1': { aboard: true }, 'ch1.depart.2': { fit: 'throttle' },
  'ch1.ride.0': { point: 'roof' }, 'ch2.ride.0': { point: 'roof' }, // точка есть, только пока зовут на крышу: game/game.ts, climb()
  'ch1.ride.1': { fit: 'brake' }, 'ch1.tree.0': { item: 'saw' }, 'ch1.tree.1': { point: 'tree' }, 'ch1.go_on.0': { aboard: true },
  'ch2.gate.0': { item: 'crank_broken' }, 'ch2.iron.0': { point: 'iron', keen: true }, 'ch2.crank.0': { aboard: true, then: { fit: 'workbench' } }, 'ch2.winch.0': { point: 'winch', keen: true }, 'ch2.winch.1': { point: 'winch', keen: true },
  'ch2.steam.0': { fit: 'firebox' }, 'ch2.depart.0': { fit: 'handbrake' }, 'ch2.depart.1': { aboard: true }, 'ch2.depart.2': { fit: 'throttle' },
  'ch3.tunnel.0': { fit: 'throttle' }, 'ch3.mirror.0': { point: 'mirror', keen: true }, 'ch3.lamp.0': { item: 'spare_lamp', then: { point: 'lamp' }, keen: true }, 'ch3.lamp.1': { fit: 'lamp', car: 2, on: SCONCE, keen: true },
  'ch3.sit.0': { aboard: true }, 'ch3.leave.0': { aboard: true }, 'ch3.leave.1': { fit: 'throttle' },
  'ch4.brake.0': { fit: 'brake' }, 'ch4.lever.0': { point: 'lever', keen: true }, 'ch4.board.0': { aboard: true }, 'ch4.board.1': { aboard: true, then: { fit: 'throttle', still: true } }, 'ch4.stock.0': { point: 'fuel', keen: true }, // топливо или колонка: game/game.ts, places()
  'ch4.go.0': { aboard: true }, 'ch4.go.1': { aboard: true, then: { fit: 'firebox' } }, 'ch4.go.2': { aboard: true, then: { fit: 'throttle' } }, 'ch4.chase.0': { fit: 'firebox' },
  'ch5.come.0': { point: 'glass5' }, 'ch5.come.1': { point: 'entry5' }, 'ch5.home.0': { aboard: true }, 'ch5.home.1': { fit: 'throttle' }, // у проверки и у ожидания метки нет: место видно и так
};
/** Нет пара: дрова в сумке — к топке, нет — туда, где они лежат. */
const FIRE: Want = { fit: 'firebox' }, LOGS: Want = { item: 'wood', then: FIRE };
/** Отказ и вещь, в которой дело. */
const BLAME: Record<string, Want> = { 'fail.handbrake': { fit: 'handbrake' }, 'fail.water': { point: 'column', word: 'prop.watertower' }, 'fail.fuel_low': { point: 'fuel' } };
export interface Goal { /** Сейчас open: задание и шаг, '' — нет. */ readonly step: string; /** До цели по земле, м. */ readonly far: number; /** Как назвать место: ключ слова. */ readonly word: string; find(out: Spot, points?: Points): boolean; /** Отказали из-за другой вещи: 10 секунд метка ведёт к ней. */ blame(key: string): void; /** Метку показывают, не дожидаясь её очереди. */ readonly blamed: boolean }
export function createGoal(net: Net): Goal {
  const s = net.state; let step = '', id = '', n = -1, seen: NetEntity | null = null, next = 0, far = 0, why: Want | null = null, until = 0, word = '';
  const look = (kind: number, name: string, me: NetEntity, f = 0): NetEntity | null => { let best: NetEntity | null = null, d = 1e9; for (const e of s.entities.values()) { if (e.kind !== kind || e.typeName !== name || (f && e.frame !== f)) continue; const q = Math.hypot(e.wx - me.wx, e.wz - me.wz) + (e.frame === me.frame ? 0 : 3); if (q < d) { d = q; best = e; } } return best; };
  const put = (out: Spot, x: number, y: number, z: number, me: NetEntity) => { out.x = x; out.y = y; out.z = z; far = Math.hypot(x - me.wx, z - me.wz); return true; };
  /** Вещь в вагоне, а мы снаружи: ведём к ближайшим ступеням, стена не в счёт. f — вагон, 0 — любой. Там же горит отблеск из game/want.ts. */
  const step3 = { x: 0, y: 0, z: 0 }, enter = (f: number, out: Spot, me: NetEntity): boolean => { let d = 1e9; for (let i = f || 1; i <= (f || CARS); i++) { const c = car(i), p = s.frames[i]; if (!c || !p) continue; for (const q of c.steps) { toWorld(p, q.x, c.floor + 0.7, q.z, step3); const k = Math.hypot(step3.x - me.wx, step3.z - me.wz); if (k < d) { d = k; put(out, step3.x, step3.y, step3.z, me); } } } return d < 1e9; };
  const at = (w: Want, out: Spot, me: NetEntity, points?: Points): boolean => {
    if (w.still && s.train.v > 0.5) return false;
    if (w.item || w.fit) {
      if (!seen || s.entities.get(seen.id) !== seen || performance.now() > next) { next = performance.now() + 400; const hero = (s.mates.find((m) => m.id === s.me)?.hero ?? 0) & 1; seen = w.fit ? look(Kind.build, w.fit, me, w.car) : look(Kind.item, typeof w.item === 'string' ? w.item : w.item![hero]!, me); }
      if (seen) word = `${w.fit ? 'build' : 'item'}.${seen.typeName}`; if (seen && seen.frame && !me.frame && enter(seen.frame, out, me)) { word = 'ui.goal.enter'; return true; } const p = seen && w.on && s.frames[seen.frame]; if (p) { toWorld(p, w.on![0], w.on![1], w.on![2], step3); word = 'ui.goal.sconce'; return put(out, step3.x, step3.y + 0.2, step3.z, me); } if (seen) return put(out, seen.wx, seen.wy + 0.12, seen.wz, me); return w.then ? at(w.then, out, me, points) : false;
    }
    if (w.point) { const p = points?.[w.point]; word = p?.word || w.word || `ui.goal.${w.point}`; return p ? put(out, p.x, p.y ?? me.wy + 1, p.z, me) : false; }
    if (w.aboard && me.frame === 0) { word = 'ui.goal.enter'; return enter(0, out, me); } return w.then ? at(w.then, out, me, points) : false;
  };
  /** Разбитое окно: 4 — разбито, 8 — забито. Метка на том, что разбили при нас, пока не забьют или задание не сменится. */
  const shot = new Set<number>(); let hole: NetEntity | null = null, holeAt = '', scan = 0, first = true;
  const windows = (me: NetEntity): void => {
    if (hole && (s.entities.get(hole.id) !== hole || (hole.state & 12) !== 4 || holeAt !== step)) hole = null;
    if (performance.now() < scan) return; scan = performance.now() + 400; let d = 1e9;
    for (const e of s.entities.values()) { if (e.typeName !== 'window' || !e.frame) continue; if ((e.state & 12) !== 4) { shot.delete(e.id); continue; } if (shot.has(e.id)) continue; shot.add(e.id); if (first) continue; const k = Math.hypot(e.wx - me.wx, e.wz - me.wz); if (k < d) { d = k; hole = e; holeAt = step; } }
    first = false;
  };
  return {
    get step() { return step; }, get far() { return far; }, get word() { return word; },
    get blamed() { return why !== null || hole !== null || !!WANT[step]?.keen; },
    blame(k) { const w = k === 'fail.pressure' ? (s.self.slots.some((q) => q.n > 0 && s.items[q.item] === 'wood') ? FIRE : LOGS) : BLAME[k]; if (w) { why = w; until = performance.now() + 10000; seen = null; } },
    find(out, points) {
      if (why && performance.now() > until) { why = null; seen = null; }
      const q = chief(s.quests);
      const me = s.entities.get(s.me); if (why && me) return at(why, out, me, points);
      if (!q) { step = id = ''; return false; } if (q.id !== id || q.step !== n) { id = q.id; n = q.step; step = `${id}.${n}`; seen = null; }
      if (me) windows(me); if (hole && me && !WANT[step]?.keen) { if (!me.frame && enter(hole.frame, out, me)) { word = 'ui.goal.enter'; return true; } word = 'ui.goal.window'; return put(out, hole.wx, hole.wy, hole.wz, me); }
      const w = WANT[step]; return !!w && !!me && at(w, out, me, points);
    },
  };
}
