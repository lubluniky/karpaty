/** Правила способностей понарошку: перезарядка, окно ответа, связка и Fx на людях и чужих. Нужны песочнице и снимкам, в игре решает server/internal/rules/hero.go. */
import data from '@data/heroes.json';
import { Anim, Do, Kind, What } from '../net/proto.gen.ts';
import type { Action, NetEntity } from '../net/types.ts';
import { pairOf } from '../ui/heroes.ts';
import { turn } from './math.ts';
import { toWorld } from './train.ts';
import type { FakeNet } from './fakeNet.ts';

interface Rule { id: number; a?: number; duration: number; radius: number; cooldown?: number; limit?: number; delay?: number }
const HEROES = data.heroes as Rule[], PAIRS = data.pairs as Rule[], WALK = [107, 108, 113, 114];
interface Mark { e: NetEntity; fx: number; t: number }
/** Кто где стоит в кадре: место в осях вагона или мира, дальше его ведут только вещи. */
interface Post { e: NetEntity; frame: number; x: number; y: number; z: number; yaw: number; seq: number; anim: number; scared: number; from: { x: number; z: number } }
/** 0 — я, 1 — напарник. */
export type Side = 0 | 1;
export interface Fake { readonly who: [number, number]; act(a: Action): boolean; join(net: FakeNet): void; update(dt: number): void; press(side: Side): boolean; choose(mine: number, mate: number): void; /** Перезарядки нет: жми сколько хочешь. */ free: boolean; readonly left: [number, number]; night(fx: number): void; /** Поставить: 0 — я, 1 — напарник, 2 и дальше — чужие по порядку. Не ставили — живёт сам. */ stand(who: number, frame: number, x: number, z: number, yaw: number): void; /** Звать сразу после net.update. */ pose(dt: number): void; held(what: number): void; clear(): void }

/** На какой вещи живёт ночное число: docs/night-events.md. Чего здесь нет — окно, 40–47 и 70–77 — сундук. */
const WHERE: Record<number, string[]> = { 20: ['sign', 'hut_stove'], 21: ['chest'], 22: ['chest'], 26: ['lamp'], 27: ['lamp'], 30: ['lamp'], 32: ['lift_scheme', 'scheme'], 33: ['plate1'], 34: ['door'], 36: ['guard_keys'], 37: ['lamp'], 38: ['bench'], 50: ['firebox'], 51: ['scheme'], 52: ['woodbox'], 53: ['bench'], 54: ['workbench'], 55: ['whistle'], 56: ['clock'], 57: ['coalbox'], 60: ['lamp'], 62: ['workbench', 'bench'], 78: ['lift_scheme', 'scheme'] };
export function createFake(who: [number, number]): Fake {
  let net: FakeNet | null = null, open: { side: Side; who: number; t: number; at: { x: number; z: number }; y: number; frame: number } | null = null; const posts = new Map<number, Post>(), marks: Mark[] = [], later: { t: number; f: () => void }[] = [];
  let call: { x: number; z: number; w: { x: number; z: number } } | null = null;
  const left: [number, number] = [0, 0], man = (side: Side): NetEntity | undefined => { const s = net!.state; return side === 0 ? s.entities.get(s.me) : [...s.entities.values()].find((e) => e.kind === Kind.player && e.id !== s.me); };
  /** Связка важнее вещи, вещь — ночной повадки: наверху самый важный из живых. */
  const rank = (fx: number): number => (fx > 100 ? 2 : fx < 20 ? 1 : 0), show = (e: NetEntity): void => { let best = 0, r = -1; for (const m of marks) if (m.e === e && rank(m.fx) >= r) { r = rank(m.fx); best = m.fx; } e.fx = best; };
  const mark = (e: NetEntity | undefined, fx: number, t: number): void => { if (!e) return; const was = marks.find((m) => m.e === e && m.fx === fx); if (was) was.t = Math.max(was.t, t); else marks.push({ e, fx, t }); show(e); };
  const foes = (x: number, z: number, r: number, n = 9): NetEntity[] => [...net!.state.entities.values()].filter((e) => e.kind === Kind.monster && Math.hypot(e.wx - x, e.wz - z) <= r).sort((a, b) => Math.hypot(a.wx - x, a.wz - z) - Math.hypot(b.wx - x, b.wz - z)).slice(0, n);
  const self = (side: Side, rule: Rule): void => { if (side !== 0 || !net) return; const c = net.state.self; c.coolMax = rule.cooldown! * 10; c.cool = fake.free ? 0 : c.coolMax; net.fire('self'); };
  const scare = (x: number, z: number, r: number, t: number): void => { for (const p of posts.values()) if (p.e.kind === Kind.monster && Math.hypot(p.e.wx - x, p.e.wz - z) <= r) { p.scared = t; p.from = { x, z }; } };
  const combo = (side: Side, from: NonNullable<typeof open>): void => {
    const n = pairOf(fake.who[side], from.who), rule = PAIRS[n - 1], a = man(side), b = man(from.side); if (!rule || !a || !b) return; net!.emit(What.combo, { src: a.id, dst: b.id, n, at: { x: a.x, z: a.z }, y: a.y, frame: a.frame });
    if (n === 1) later.push({ t: rule.delay!, f: () => scare(from.at.x, from.at.z, rule.radius, rule.duration - rule.delay!) }); if (n === 4) scare(a.wx, a.wz, rule.radius, rule.duration);
    for (const e of [a, b]) mark(e, 100 + n, rule.duration); const r = rule.radius || 9;
    if (WALK.includes(100 + n)) for (const e of foes(a.wx, a.wz, r, rule.limit ?? 9)) mark(e, 100 + n, n === 14 ? rule.duration : Math.min(5, rule.duration));
    if (rule.delay) later.push({ t: rule.delay, f: () => net!.emit(What.combo, { src: a.id, dst: b.id, n, key: n === 1 ? 'burst' : 'echo', at: from.at, y: from.y, frame: from.frame }) });
  };
  const fake: Fake = {
    who, left, free: false,
    act(a) { if (a.do !== Do.ability) return false; fake.press(0); return true; },
    join(n) { net = n; fake.choose(who[0], who[1]); },
    choose(mine, mate) { fake.clear(); who[0] = mine; who[1] = mate; if (!net) return; const s = net.state; for (const m of s.mates) m.who = m.id === s.me ? mine : mate; s.self.cool = s.self.coolMax = 0; net.fire('mates'); net.fire('self'); },
    press(side) {
      const rule = HEROES[who[side] - 1], e = net && man(side); if (!net || !rule || !e) return false; if (left[side] > 0 && !fake.free) { if (side === 0) net.emit(What.fail, { key: 'fail.ability_cool' }); return false; }
      if (rule.id === 2) call = { x: e.x, z: e.z, w: { x: e.wx, z: e.wz } };
      left[side] = rule.cooldown!; self(side, rule); const other = man(side ? 0 : 1); let on = e; if (rule.id === 3 && other && Math.hypot(other.wx - e.wx, other.wz - e.wz) <= rule.radius && other.hp <= e.hp) on = other;
      net.emit(What.ability, { src: e.id, dst: rule.id === 3 ? on.id : 0, n: rule.id, at: { x: e.x, z: e.z }, y: e.y, frame: e.frame }); mark(on, rule.id, rule.duration); if (rule.id === 1) scare(e.wx, e.wz, rule.radius, rule.duration); if (rule.id === 2) for (const f of foes(e.wx, e.wz, rule.radius, rule.limit)) mark(f, 2, rule.duration);
      const near = other && (Math.hypot(other.wx - e.wx, other.wz - e.wz) <= data.comboRadius || (other.frame > 0 && e.frame > 0));
      if (open && open.side !== side && near) { const from = open; open = null; combo(side, from); } else open = { side, who: rule.id, t: data.comboWindow, at: { x: e.x, z: e.z }, y: e.y, frame: e.frame };
      return true;
    },
    update(dt) {
      if (!net) return; const c = net.state.self; if (c.cool > 0) c.cool = Math.max(0, c.cool - dt * 10); left[0] = Math.max(0, left[0] - dt); left[1] = Math.max(0, left[1] - dt); if (open && (open.t -= dt) <= 0) open = null;
      for (let i = marks.length - 1; i >= 0; i--) if ((marks[i]!.t -= dt) <= 0) { const m = marks.splice(i, 1)[0]!; show(m.e); } for (let i = later.length - 1; i >= 0; i--) if ((later[i]!.t -= dt) <= 0) later.splice(i, 1)[0]!.f();
    },
    stand(who, frame, x, z, yaw) {
      if (!net) return; const e = who < 2 ? man(who as Side) : [...net.state.entities.values()].filter((v) => v.kind === Kind.monster)[who - 2]; if (!e) return; const y = frame ? 1.05 : 0;
      if (who === 0) { net.state.place = { frame, x, y, z, yaw, chapter: net.state.chapter }; (net as unknown as { fire(k: string, ...a: unknown[]): void }).fire('place', frame, x, y, z, yaw); return; }
      posts.set(e.id, { e, frame, x, y, z, yaw, seq: e.animSeq + 1, anim: who === 1 ? Anim.idle : Anim.stare, scared: 0, from: { x: 0, z: 0 } });
    },
    pose(dt) {
      if (!net) return; const s = net.state;
      for (const p of posts.values()) {
        const e = p.e; if (!s.entities.has(e.id)) { posts.delete(e.id); continue; } let anim = e.kind === Kind.monster ? Anim.stare : Anim.idle as number, v = 0, to: { x: number; z: number } | null = null; const w = { x: p.x, y: 0, z: p.z }, q = s.frames[p.frame]; if (p.frame && q) toWorld(q, p.x, p.y, p.z, w); const base = p.frame && q ? q.yaw : 0;
        if ((p.scared -= dt) > 0) { v = -2.2; to = p.from; anim = Anim.walk; } else if (e.fx === 2 && call) { v = Math.hypot(call.x - p.x, call.z - p.z) > 0.8 ? 1.3 : 0; to = call.w; anim = v ? Anim.walk : Anim.stare; } else if (e.fx === 108 && call) { to = call.w; } else if (e.fx === 107 || e.fx === 113 || e.fx === 114) anim = Anim.stunned;
        if (to) { const a = Math.atan2(to.x - w.x, to.z - w.z) - base; p.yaw += turn(p.yaw, a) * Math.min(1, dt * 7); p.x += Math.sin(p.yaw) * v * dt; p.z += Math.cos(p.yaw) * v * dt; }
        if (anim !== p.anim) { p.anim = anim; p.seq++; } e.frame = p.frame; e.x = p.x; e.y = p.y; e.z = p.z; e.yaw = p.yaw; e.speed = Math.abs(v); e.anim = p.anim; e.animSeq = p.seq; e.state &= ~(8 | 16); if (e.kind === Kind.player && who[1] === 4) e.state |= 1; /* у Левка фонарь включён: без него широкого луча не увидеть */ if (p.frame && q) toWorld(q, e.x, e.y, e.z, w); e.wx = w.x; e.wz = w.z; e.wyaw = e.yaw + base;
      }
    },
    /** Ночное событие на ближайшей подходящей вещи. */
    night(fx) {
      if (!net) return; const me = man(0)!, kind = fx === 28 ? null : WHERE[fx] ?? (fx >= 70 || (fx >= 40 && fx < 48) ? ['chest'] : ['window']);
      const e = [...net.state.entities.values()].filter((v) => (kind ? kind.includes(v.typeName) : v.kind === Kind.monster)).sort((a, b) => Math.hypot(a.wx - me.wx, a.wz - me.wz) - Math.hypot(b.wx - me.wx, b.wz - me.wz))[0]; mark(e, fx, fx === 25 ? 1 : fx >= 50 && fx < 58 ? 1e6 : 12);
    },
    held(what) { const e = net && man(0); if (e) net!.emit(what === 12 ? What.combo : What.ability, { src: e.id, dst: e.id, n: what, key: 'held', at: { x: e.x, z: e.z }, y: e.y, frame: e.frame }); },
    clear() { for (const m of marks.splice(0)) m.e.fx = 0; later.length = 0; open = null; left[0] = left[1] = 0; },
  };
  return fake;
}
