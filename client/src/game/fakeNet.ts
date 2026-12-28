/** Сервер понарошку, прямо в странице: поезд, напарник, ели, топка, безбилетники в окнах. Для песочниц и снимков, правил игры здесь нет. */
import { Anim, Do, EventHas, Kind, Phase, Weather, What, newEvent, newSelf, newWorld, type Event, type Mate } from '../net/proto.gen.ts';
import type { Action, Net, NetEntity, ReplicatedState } from '../net/types.ts';
import { railAt as railPoint, railLength, type RailPoint } from '../net/rail.ts';
import type { World } from '../world/types.ts';
import { BUILDS, DOWN, HERO, ITEMS, MONSTERS, OBJECTS, PROPS, RECIPES } from './data.ts';
import { clamp, ease, turn } from './math.ts';
import { CARS, car, placeCar, toWorld, type Pose, type V3 } from './train.ts';

const TYPES = ['', ...Object.keys(MONSTERS), ...Object.keys(BUILDS), ...Object.keys(PROPS)], ITEM = ['', ...Object.keys(ITEMS)], RECIPE = ['', ...Object.keys(RECIPES)];
interface Mind { mode: 'watch' | 'run' | 'hang' | 'climb' | 'in' | 'back' | 'dead'; t: number; cd: number; side: number; win: NetEntity | null }
export interface FakeOptions { passengers?: number; mate?: boolean; hero?: number; /** персонажи, свой и напарника: уже выбраны */ who?: [number, number]; /** просьбу разобрали снаружи: true (способности — abilityFake.ts) */ act?: (a: Action) => boolean; calm?: boolean; /** старт: вагон, кабина, место машиниста (вид кадра K1) или лес */ spot?: 'wagon' | 'cab' | 'driver' | 'forest' | 'seat'; /** скорость поезда на старте */ speed?: number; s?: number; night?: boolean; /** в мире дождь, иначе туман */ rain?: boolean; /** глава и рассвет 0–100 для снимков */ chapter?: number; dawn?: number; /** погода числом из Weather, главнее rain: 3 — снег */ weather?: number }
export interface FakeNet extends Net { bind(w: World): void; readonly fake: true; readonly boiler: { fire: number; steam: number }; emit(what: number, p?: Partial<Event>): void; fire(topic: string): void }

export function createFakeNet(o: FakeOptions = {}): FakeNet {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const subs: Record<string, ((...a: never[]) => void)[]> = {}, fire = (k: string, ...a: unknown[]) => { for (const f of subs[k] ?? []) (f as (...x: unknown[]) => void)(...a); };
  const self = newSelf(), wd = newWorld(), pose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  const state: ReplicatedState = {
    link: 'connecting', reason: '', led: false, me: 0, chapter: o.chapter ?? 1, place: null, entities: new Map(), objects: new Map(), world: wd, self, quests: [], mates: [], types: TYPES, items: ITEM, recipes: RECIPE, ping: 12,
    train: { s: o.s ?? 120, v: o.speed ?? 0, fire: 38, water: 80, pressure: 40, throttle: o.speed ? 100 : 0, brake: 0, flags: 2 }, frames: Array.from({ length: CARS + 1 }, pose),
  };
  let world: World | null = null, next = 1, last = 0, me: NetEntity | null = null, mate: NetEntity | null = null, box: NetEntity | null = null, ready = false, wood = 0, mateObj = -1, busy = 0, mateDown = 0, reviving = 0, calmHp = 0, spawnIn = 2;
  let fireK = 38, steam = 40; const minds = new Map<number, Mind>(), later: { t: number; f: () => void }[] = [], dead: NetEntity[] = [], L: V3 = { x: 0, y: 0, z: 0 }, pos = { x: 0, y: 0, z: 0 };
  const R4: RailPoint = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, railAt = (s: number, out: V3) => { if (!world) return; railPoint(world.data.rail, s, R4); out.x = R4.x; out.y = R4.y; out.z = R4.z; };

  const spawn = (kind: number, name: string, frame: number, x: number, y: number, z: number, hp = 1, type = TYPES.indexOf(name)): NetEntity => {
    const e: NetEntity = { id: next++, kind, type, typeName: name, frame, x, y, z, yaw: 0, pitch: 0, wx: 0, wy: 0, wz: 0, wyaw: 0, speed: 0, anim: 0, animSeq: 0, fx: 0, hp, hpMax: hp, state: 0, value: 0, target: 0, owner: 0, r: 0.35 };
    state.entities.set(e.id, e); fire('spawn', e); return e;
  };
  const vanish = (e: NetEntity) => { state.entities.delete(e.id); minds.delete(e.id); fire('vanish', e); };
  const emit = (what: number, p: Partial<Event> = {}) => { const ev = newEvent(); ev.what = what; Object.assign(ev, p); ev.has = (p.src ? EventHas.src : 0) | (p.dst ? EventHas.dst : 0) | (p.type ? EventHas.type : 0) | (p.at ? EventHas.at : 0) | (p.n ? EventHas.n : 0) | (p.key ? EventHas.key : 0) | (p.frame ? EventHas.frame : 0) | (p.y ? EventHas.y : 0); fire('event', ev); };
  const play = (e: NetEntity, a: number) => { e.anim = a; e.animSeq++; }, anim = (e: NetEntity, a: number) => { if (e.anim !== a) play(e, a); };
  const after = (t: number, f: () => void) => { later.push({ t, f }); };
  const slot = (n: string) => self.slots.find((s) => s.n > 0 && ITEM[s.item] === n), count = (n: string) => self.slots.reduce((k, s) => k + (ITEM[s.item] === n ? s.n : 0), 0);
  const give = (n: string, k: number) => { const s = slot(n) ?? self.slots.find((q) => q.n === 0); if (!s) return; s.item = ITEM.indexOf(n); s.n += k; emit(What.pick, { src: state.me, type: s.item, n: k }); fire('self'); const q = state.quests[0]; if (q && n === 'wood' && !q.done) { q.n = Math.min(q.need, q.n + k); q.done = q.n >= q.need; if (q.done) emit(What.quest, { key: q.id }); fire('quests'); } };
  const take = (n: string, k: number) => { for (const s of self.slots) if (ITEM[s.item] === n && k > 0) { const q = Math.min(k, s.n); s.n -= q; k -= q; if (!s.n) s.item = 0; } fire('self'); };
  const held = () => ITEM[self.slots[self.held - 1]?.item ?? 0] ?? '', hold = () => { if (me) me.state = me.state & 255 | (self.slots[self.held - 1]?.item ?? 0) << 8; fire('self'); };
  const where = (e: NetEntity, out: V3) => { if (e.frame) toWorld(state.frames[e.frame]!, e.x, e.y, e.z, out); else { out.x = e.x; out.y = (world?.height(e.x, e.z) ?? 0) + e.y; out.z = e.z; } };
  const gap = (a: NetEntity, b: NetEntity) => { where(a, L); const { x, y, z } = L; where(b, L); return Math.hypot(L.x - x, (L.y - y) * 0.6, L.z - z); };

  const strike = (who: NetEntity, i: number) => {
    if (!world || i < 0) return; const type = world.objectType(i), d = OBJECTS[type]; if (!d) return; const was = state.objects.get(i) ?? { state: 0, hp: d.hp }; if (was.state) return;
    world.objectPos(i, pos); if (Math.hypot(pos.x - who.x, pos.z - who.z) > 3.5) return; const power = d.act === 'pick' ? 1 : who === me ? ITEMS[held()]?.[d.act] ?? 0.5 : 2;
    was.hp = Math.max(0, was.hp - power); state.objects.set(i, was); emit(What.chop, { src: who.id, at: { x: pos.x, z: pos.z }, n: Math.ceil(was.hp) });
    if (was.hp <= 0) { was.state = 1; if (who === me) { if (d.gives) give(d.gives, d.n ?? 1); else give('nails', 8); } else wood += d.n ?? 1; } fire('object', i, was.state, Math.ceil(was.hp));
  };
  const wound = (e: NetEntity, n: number, from: NetEntity) => {
    const m = minds.get(e.id); if (!m || m.mode === 'dead') return; e.hp = Math.max(0, e.hp - n); emit(What.hit, { src: from.id, dst: e.id, n });
    if (e.hp === 0) { m.mode = 'dead'; m.t = 1.5; play(e, Anim.die); emit(What.die, { src: from.id, dst: e.id }); return; }
    play(e, Anim.hit); if (m.mode === 'hang' || m.mode === 'climb') { drop(e); } m.mode = 'back'; m.t = 1.4;
  };
  const drop = (e: NetEntity) => { if (!e.frame) return; toWorld(state.frames[e.frame]!, e.x + Math.sign(e.x || 1) * 0.6, e.y, e.z, L); e.yaw += state.frames[e.frame]!.yaw; e.frame = 0; e.x = L.x; e.z = L.z; e.y = 0; e.state = 0; };

  // Лавка, как у сервера (rules/seat.go): сел — она в target, ушёл с места дальше 0,35 м — встал.
  const SEAT = 0.51, sit = (e: NetEntity) => { if (!me) return; const up = me.target === e.id; me.target = up ? 0 : e.id; me.state = up ? me.state & ~16 : me.state | 16; me.frame = e.frame; me.x = up ? 0 : Math.sign(e.x) * SEAT; me.z = e.z; me.yaw = e.yaw; state.place = { frame: e.frame, x: me.x, y: car(e.frame)!.floor, z: me.z, yaw: me.yaw, chapter: state.chapter }; fire('place', e.frame, me.x, state.place.y, me.z, me.yaw); };
  const act = (a: Action) => {
    if (a.do === Do.choose) { choose(a.n ?? 0, a.item ?? 0); return; } if (a.do === Do.mode) { if ((a.n === 1 || a.n === 2) && !over()) { wd.mode = a.n; fire('world'); } return; } if (o.act?.(a)) return;
    if (!me || !world) return; const t = a.id ? state.entities.get(a.id) : undefined;
    if (a.obj !== undefined) { strike(me, a.obj); return; }
    if (a.do === Do.use && t?.typeName === 'bench') { sit(t); return; }
    if (a.do === Do.attack) {
      const it = ITEMS[held()], reach = (it?.reach ?? HERO.reach) + 0.7; let hit = false;
      for (const e of [...state.entities.values()]) if (e.kind === Kind.monster && gap(e, me) < reach) { where(e, L); const x = L.x, z = L.z; where(me, L); const yaw = (me.frame ? me.yaw + state.frames[me.frame]!.yaw : me.yaw); if (e.id === a.id || Math.abs(turn(yaw, Math.atan2(x - L.x, z - L.z))) < 0.8) { after(0.16, () => me && wound(e, it?.damage ?? HERO.fist, me)); hit = true; } }
      if (!hit) emit(What.miss, { src: me.id }); return;
    }
    if (a.do === Do.light && !a.id) { me.state ^= 1; return; }
    if (a.do === Do.equip) { self.held = self.held === (a.n ?? 0) + 1 ? 0 : (a.n ?? 0) + 1; hold(); return; }
    if (a.do === Do.craft && a.n) { const r = RECIPES[RECIPE[a.n] ?? '']; if (r?.item && Object.entries(r.needs).every(([k, n]) => count(k) >= n)) { for (const [k, n] of Object.entries(r.needs)) take(k, n); give(r.item, r.n ?? 1); emit(What.craft, { src: me.id }); } else emit(What.fail, { key: 'fail.needs' }); return; }
    if (!t) return;
    if (t.kind === Kind.item) { give(t.typeName, Math.max(1, t.value)); vanish(t); return; }
    if (t.kind === Kind.player) { if (t.state & 2) reviving = DOWN.revive; return; }
    const tr = state.train;
    switch (t.typeName) {
      case 'firebox': { const n = count('wood') > 0 ? 'wood' : count('coal') > 0 ? 'coal' : ''; if (!n) { emit(What.fail, { key: 'fail.needs' }); break; } take(n, 1); fireK = Math.min(100, fireK + (ITEMS[n]?.fire ?? 12)); emit(What.stoke, { src: me.id, dst: t.id }); break; }
      case 'throttle': if (tr.throttle || steam >= 45) { tr.throttle = tr.throttle ? 0 : 100; tr.brake = 0; t.value = tr.throttle; } else emit(What.fail, { key: 'fail.pressure' }); break;
      case 'brake': case 'handbrake': tr.brake = tr.brake > 50 ? 0 : 100; if (tr.brake) tr.throttle = 0; t.value = tr.brake ? 100 : 0; break;
      case 'door': t.state ^= 2; break;
      case 'lamp': t.state ^= 1; break;
      case 'radio': emit(What.say, { src: t.id, key: 'ch1.radio.1' }); break;
      default: break;
    }
  };

  const go = (e: NetEntity, x: number, z: number, v: number, dt: number, near: number): boolean => {
    const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz); if (d <= near) { e.speed += (0 - e.speed) * ease(12, dt); return true; }
    e.speed += (v - e.speed) * ease(7, dt); e.yaw += turn(e.yaw, Math.atan2(dx, dz)) * ease(9, dt); const sx = Math.sin(e.yaw) * e.speed * dt, sz = Math.cos(e.yaw) * e.speed * dt;
    if (e.frame) { const c = car(e.frame)!; e.x = clamp(e.x + sx, -c.half + 0.4, c.half - 0.4); e.z = clamp(e.z + sz, -c.len / 2 + 0.4, c.len / 2 - 0.4); } else { world!.slide(e.x, e.z, sx, sz, 0.3, pos); e.x = pos.x; e.z = pos.z; } return false;
  };
  const mateTick = (dt: number) => {
    if (!mate || !me || !world) return; busy -= dt;
    if (mateDown > 0) { anim(mate, Anim.down); mate.state |= 2; mate.speed = 0; if (reviving > 0 && (reviving -= dt) <= 0) { mateDown = 0; mate.state &= ~2; mate.hp = 45; emit(What.revive, { src: me.id, dst: mate.id }); } return; }
    let foe: NetEntity | null = null, best = 5; for (const e of state.entities.values()) if (e.kind === Kind.monster && e.frame === mate.frame && minds.get(e.id)?.mode !== 'dead') { const d = Math.hypot(e.x - mate.x, e.z - mate.z); if (d < best) { best = d; foe = e; } }
    if (busy > 0) { mate.speed *= 0.8; return; }
    if (foe) { const f = foe; if (go(mate, f.x, f.z, 4.6, dt, 1.4)) { mate.yaw = Math.atan2(f.x - mate.x, f.z - mate.z); play(mate, Anim.attack); busy = 0.8; after(0.25, () => mate && state.entities.has(f.id) && wound(f, 20, mate)); } else anim(mate, Anim.run); return; }
    if (mate.frame) {
      if (o.calm && mate.frame > 1) { mate.speed = 0; anim(mate, Anim.sit); return; }
      const out = car(mate.frame)!; if (mate.frame === 2 && go(mate, 0.2, Math.sin(wd.t * 0.12) * 2.6, 1.1, dt, 0.25)) anim(mate, Anim.idle); else anim(mate, mate.frame === 2 ? Anim.walk : Anim.idle); void out; return;
    }
    if (mateObj < 0 || state.objects.get(mateObj)?.state) { mateObj = -1; for (let k = 0; k < 10 && mateObj < 0; k++) { const a = rnd() * 6.28, i = world.nearestObject(mate.x + Math.sin(a) * 6, mate.z + Math.cos(a) * 6, 4); if (i >= 0 && OBJECTS[world.objectType(i)]?.act === 'chop' && !state.objects.get(i)?.state) mateObj = i; } if (mateObj < 0) { anim(mate, Anim.idle); return; } }
    world.objectPos(mateObj, pos); const ox = pos.x, oz = pos.z; if (go(mate, ox, oz, 3.2, dt, 1.25)) { mate.yaw = Math.atan2(ox - mate.x, oz - mate.z); play(mate, Anim.chop); busy = 0.9; const i = mateObj; after(0.35, () => mate && strike(mate, i)); } else anim(mate, Anim.walk);
  };
  const foeTick = (dt: number) => {
    if (!me || !world) return; let n = 0;
    for (const e of state.entities.values()) {
      const m = minds.get(e.id); if (!m) continue; if (m.mode === 'dead') { if ((m.t -= dt) <= 0) dead.push(e); continue; } n++; m.t -= dt; m.cd -= dt; e.target = me.id;
      const prey = me, bite = (reach: number) => { if (m.cd > 0 || gap(e, prey) > reach || prey.frame !== e.frame) return; m.cd = 2.2; e.state |= 4; play(e, Anim.attack); after(0.5, () => { e.state &= ~4; if (!me || !state.entities.has(e.id) || m.mode === 'dead' || gap(e, me) > reach + 0.4) return; self.hp = Math.max(10, self.hp - 9); calmHp = 4; emit(What.hit, { src: e.id, dst: me.id, n: 9 }); fire('self'); }); };
      if (m.mode === 'watch') { e.state = 1; e.speed = 0; anim(e, Anim.stare); where(me, L); e.yaw += turn(e.yaw, Math.atan2(L.x - e.x, L.z - e.z)) * ease(2, dt); if (m.t <= 0 && !o.calm) { m.mode = 'run'; e.state = 0; } }
      else if (m.mode === 'run') {
        if (!me.frame) { if (go(e, me.x, me.z, 5.8, dt, 1.1)) { anim(e, Anim.idle); bite(1.7); } else anim(e, Anim.gallop); continue; }
        // К окну вагона, где сидят: добежал — повис.
        if (!m.win) { let b = 1e9; for (const q of state.entities.values()) if (q.typeName === 'window' && q.frame === me.frame) { where(q, L); const d = Math.hypot(L.x - e.x, L.z - e.z) + rnd() * 2; if (d < b) { b = d; m.win = q; } } if (!m.win) { m.t = 5; m.mode = 'watch'; continue; } }
        const w = m.win; toWorld(state.frames[w.frame]!, w.x * 1.25, 0, w.z, L); if (go(e, L.x, L.z, Math.max(5.8, state.train.v + 3), dt, 0.7)) { m.mode = 'hang'; e.frame = w.frame; e.x = w.x + Math.sign(w.x) * 0.32; e.z = w.z; e.y = w.y - 1.35; e.yaw = w.x > 0 ? -Math.PI / 2 : Math.PI / 2; e.speed = 0; e.state = 8; m.t = 2.4; emit(What.whisper, { src: e.id }); } else anim(e, Anim.gallop);
      } else if (m.mode === 'hang') { e.state = 8 | 64; const w = m.win!; if (m.cd <= 0) { play(e, Anim.bang); m.cd = 1.1; after(0.3, () => { if (m.mode !== 'hang') return; w.hp = Math.max(0, w.hp - 12); emit(w.hp ? What.hit : What.broke, { src: e.id, dst: w.id, n: 12 }); if (!w.hp) { w.state |= 4; m.mode = 'climb'; m.t = 1.5; play(e, Anim.climb); } }); } if (w.state & 4) { m.mode = 'climb'; m.t = 1.5; } }
      else if (m.mode === 'climb') { const w = m.win!, k = clamp(1 - m.t / 1.5, 0, 1), c = car(e.frame)!; e.state = 64; e.x = (w.x + Math.sign(w.x) * 0.32) * (1 - k) + Math.sign(w.x) * 0.45 * k; e.y = (w.y - 1.35) * (1 - k) + c.floor * k + Math.sin(k * Math.PI) * 0.5; if (m.t <= 0) { m.mode = 'in'; e.y = c.floor; } }
      else if (m.mode === 'in') { e.state = 32; if (prey.frame === e.frame) { if (go(e, prey.x, prey.z, 1.7, dt, 0.9)) anim(e, Anim.idle); else anim(e, Anim.walk); bite(1.5); } else anim(e, Anim.idle); }
      else { e.speed = 0; if (m.t <= 0) m.mode = e.frame ? 'in' : 'run'; else if (!e.frame) go(e, e.x + (e.x - L.x), e.z + (e.z - L.z), 4, dt, 0.1); }
    }
    for (const e of dead) vanish(e); dead.length = 0;
    if (n < (o.passengers ?? 3) && (spawnIn -= dt) < 0) {
      spawnIn = 2.5; const f = state.frames[Math.max(1, me.frame)]!, side = rnd() > 0.5 ? 1 : -1, d = 9 + rnd() * 7; toWorld(f, side * d, 0, 4 + rnd() * 10 - 5, L);
      const e = spawn(Kind.monster, 'passenger', 0, L.x, 0, L.z, 60); e.value = rnd() * 255 | 0; minds.set(e.id, { mode: 'watch', t: 4 + rnd() * 7, cd: 0, side, win: null });
    }
  };
  const railTick = (dt: number) => {
    const t = state.train, moving = t.throttle > 0 && steam > 5; fireK = Math.max(0, fireK - (moving ? 0.8 : 0.22) * dt); steam = clamp(steam + (fireK > 10 ? fireK / 100 * 1.6 * 2 : 0) * dt - (moving ? 0.8 : 0.15) * dt, 0, 100);
    if (o.speed && t.throttle) { steam = Math.max(steam, 70); fireK = Math.max(fireK, 60); }
    const goal = moving ? 14 * Math.min(1, steam / 60) : 0, acc = t.brake > 50 ? -1.5 : goal > t.v ? 0.75 : -0.18; t.v = acc > 0 ? Math.min(goal, t.v + acc * dt) : Math.max(t.brake > 50 ? 0 : goal, t.v + acc * dt); t.s += t.v * dt;
    // Путь заглушки короткий: у края возвращаемся к началу. Ночь всё равно одинаковая.
    const len = railLength(world!.data.rail); if (t.s > len - 70) t.s -= len - 150;
    t.fire = Math.round(fireK); t.pressure = Math.round(steam); if (box) box.value = Math.round(fireK);
    for (let f = 1; f <= CARS; f++) placeCar(car(f)!, t.s, railAt, state.frames[f]!);
  };
  // Выбор персонажа, как у хоста (game/choose.go). Напарник думает пару секунд; экрана нет, сразу «беру» — берёт сразу и он.
  const row = (hero: number, name: string, who = 0): Mate => ({ id: hero, name, hero, fig: hero, online: true, who, eye: 0 }), rows: Mate[] = []; let open = false;
  const free = (want: number): number => [want, 1, 2, 3, 4, 5, 6].find((n) => n !== rows[0]!.who) ?? 0, over = (): boolean => rows[0]!.who > 0 && !rows[0]!.eye;
  const friend = (step: 'eye' | 'take'): void => { const m = rows[1]; if (!m || m.who || over()) return; m.eye = free(3 - m.hero); if (step === 'take') m.who = m.eye; fire('mates'); };
  const choose = (n: number, item: number): void => {
    const m = rows[0]; if (!m || over() || n > 6) return;
    if (item === 0) { m.eye = n || m.who; if (!open) { open = true; wd.paused = true; setTimeout(() => friend('eye'), 1500); setTimeout(() => friend('take'), 4000); fire('world'); } }
    else if (item === 1 && n) { if (rows[1]?.who === n) { emit(What.fail, { key: 'fail.hero_taken' }); return; } m.who = m.eye = n; if (!open) friend('take'); }
    else if (item === 2) m.who = 0;
    else if (item === 3 && rows.every((q) => q.who)) { for (const q of rows) q.eye = 0; open = false; wd.paused = false; fire('world'); } else return;
    fire('mates');
  };
  /** Вошли: состав виден сразу, мир придёт, когда загрузится глава. */
  const enter = (h: { name: string; hero: number }) => {
    if (ready) return; ready = true; const type = o.hero ?? h.hero; rows.push(row(type, h.name || 'Я', o.who?.[0])); if (o.mate !== false) rows.push(row(1 - type, 'Друг', o.who?.[1]));
    rows.forEach((m, i) => { m.id = next + i; }); state.me = next; state.mates = rows; state.link = 'open'; for (const k of ['link', 'mates', 'world']) fire(k); start();
  };
  const start = () => {
    if (!world || !ready) return; state.entities.clear(); minds.clear(); railTick(0);
    Object.assign(self, { hp: 100, hpMax: 100, stamina: 100, food: 80, warmth: 90, held: 1, effects: 0, speed: 100 }); self.slots = Array.from({ length: HERO.slots }, () => ({ item: 0, n: 0, wear: 0 }));
    const put = (i: number, n: string, k: number) => { self.slots[i]!.item = ITEM.indexOf(n); self.slots[i]!.n = k; }; put(0, 'axe', 1); put(1, 'flashlight', 1); put(2, 'wood', 6); put(3, 'ticket', 1); put(4, 'bandage', 2);
    const drive = o.spot === 'driver', spot = drive ? 'cab' : o.spot === 'seat' ? 'wagon' : o.spot ?? 'wagon', type = rows[0]!.hero; if (spot === 'wagon') self.held = 4; if (spot === 'cab') self.held = 0;
    let F = spot === 'cab' ? 1 : spot === 'wagon' ? 2 : 0, x = drive ? 0.62 : 0, z = drive ? -1.86 : spot === 'cab' ? -2.2 : 0.2, y = car(Math.max(1, F))!.floor, yaw = drive ? -0.085 : 0;
    if (!F) { toWorld(state.frames[2]!, 5.5, 0, 2, L); x = L.x; z = L.z; y = 0; yaw = state.frames[2]!.yaw + 0.5; }
    me = spawn(Kind.player, '', F, x, y, z, 100, type); me.state = (drive ? 0 : 1) | (self.slots[self.held - 1]?.item ?? 0) << 8; state.me = me.id;
    if (o.mate !== false) { const f = F || 0; let mx = 0.25, mz = 1.9, my = 1.05; if (F === 1) { mx = -0.6; mz = -1.8; } if (!F) { toWorld(state.frames[2]!, 8, 0, 5, L); mx = L.x; mz = L.z; my = 0; } mate = spawn(Kind.player, '', f, mx, my, mz, 100, 1 - type); mate.yaw = F ? Math.PI : 0; mate.state = 1 | ITEM.indexOf(F ? 'flashlight' : 'axe') << 8; }
    for (let f = 1; f <= CARS; f++) {
      const c = car(f)!; for (const q of c.fittings) { const e = spawn(Kind.build, q.id, f, q.at[0], q.at[1], q.at[2]); e.yaw = q.yaw; if (q.id === 'lamp') e.state = 1; if (q.id === 'firebox') { e.state = 1; box = e; } }
      for (const w of c.windows ?? []) spawn(Kind.build, 'window', f, w.x, w.y, w.z, BUILDS.window!.hp ?? 30).yaw = w.x > 0 ? Math.PI / 2 : -Math.PI / 2; for (const d of c.doors ?? []) { const e = spawn(Kind.build, 'door', f, d.x, c.floor, d.z, 120); e.state = 2; e.yaw = d.yaw; }
    }
    rows[0]!.id = me.id; if (mate) rows[1]!.id = mate.id;
    // Ель на путях — как у сервера: в точке tree, вдоль рельсов.
    const tree = world.point('tree'); if (tree) spawn(Kind.prop, 'fallen_tree', 0, tree.x, 0, tree.z, 100).yaw = tree.yaw ?? 0;
    if (o.dawn !== undefined) spawn(Kind.prop, 'dawn', 2, 0, 1.05, 0).state = o.dawn;
    Object.assign(wd, { chapter: o.chapter ?? 1, phase: o.speed ? Phase.ride : Phase.stop, stop: 0, t: 20, next: 600, weather: o.weather ?? (o.rain ? Weather.rain : Weather.fog), danger: 0, power: 100, flags: 0, paused: open }); state.quests = [{ id: 'ch1.wood', step: 0, n: 0, need: 12, done: false }];
    for (const k of ['chapter', 'mates', 'world', 'quests', 'self']) fire(k); state.place = { frame: F, x, y, z, yaw, chapter: state.chapter }; fire('place', F, x, y, z, yaw);
    if (o.spot === 'seat') { const q = [...state.entities.values()].filter((e) => e.typeName === 'bench' && e.frame === 2).sort((a, b) => Math.abs(a.z) - Math.abs(b.z))[0]; if (q) sit(q); }
  };
  return {
    fake: true, state, get boiler() { return { fire: fireK, steam }; },
    bind(w: World) { world = w; start(); }, emit, fire, connect(h: { name: string; hero: number }) { enter(h); }, setWorld() {},
    update(now: number) {
      const dt = clamp((now - last) / 1000, 0, 0.05); last = now; if (!me || !world || open) return; wd.t += dt; railTick(dt);
      const run = (me.anim & 127) === Anim.run; self.stamina = clamp(self.stamina + (run ? -7 : 16) * dt, 0, 100); if ((calmHp -= dt) < 0) self.hp = Math.min(100, self.hp + 2 * dt); me.hp = self.hp;
      for (let i = later.length - 1; i >= 0; i--) if ((later[i]!.t -= dt) <= 0) { const f = later[i]!.f; later.splice(i, 1); f(); }
      mateTick(dt); foeTick(dt);
      for (const e of state.entities.values()) { const p = state.frames[e.frame]!; if (e.frame) { toWorld(p, e.x, e.y, e.z, L); e.wx = L.x; e.wy = L.y; e.wz = L.z; e.wyaw = e.yaw + p.yaw; } else { e.wx = e.x; e.wy = world.height(e.x, e.z) + e.y; e.wz = e.z; e.wyaw = e.yaw; } }
    },
    sendMove(frame: number, x: number, y: number, z: number, yaw: number, pitch: number, a: number) { if (!me) return; me.frame = frame; me.x = x; me.y = y; me.z = z; me.yaw = yaw; me.pitch = pitch; me.anim = a & 127; const b = me.target ? state.entities.get(me.target) : undefined; if (b && (frame !== b.frame || Math.hypot(x - Math.sign(b.x) * SEAT, z - b.z) > 0.35)) { me.target = 0; me.state &= ~16; } },
    act, on(what: string, f: (...a: never[]) => void) { (subs[what] ??= []).push(f); return () => { subs[what] = subs[what]!.filter((g) => g !== f); }; },
  } as unknown as FakeNet;
}
