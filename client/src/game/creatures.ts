/** Всё живое и построенное из net.state.entities → то, что видно. Позицию и поворот root ставит этот файл, остальное — art. */
import { Vector3, type Object3D } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim, Kind } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { World } from '../world/types.ts';
import type { ActorView, Art, FireView, HeroView, Lod, PropView } from './art.ts';
import { BUILDS } from './data.ts';
import type { Hero, Solids } from './hero.ts';
import { Lamp, lantern, nearFire, walk } from './lights.ts';
import { clamp, ease, lerp } from './math.ts';

export interface View {
  readonly id: number; readonly e: NetEntity; readonly name: string; readonly kind: number;
  root: Object3D; actor: ActorView | null; hero: HeroView | null; prop: PropView | null; fire: FireView | null; lamp: Lamp | null;
  x: number; y: number; z: number;
  anim: number; held: number; lantern: boolean; hp: number; level: number;
  /** Накопленное время для редкого обновления вдали. */
  acc: number; tick: number;
  age: number; leaving: number; stop: number; scale: number;
  way: number;
}
const LEAVE = 0.35;

export class Creatures implements Solids {
  readonly views = new Map<number, View>();
  /** Те же виды списком: обход Map в кадре мусорит. */
  readonly list: View[] = [];
  mine: View | null = null; mate: View | null = null;
  /** Ближе всех к герою: по нему решают камера и музыка. */
  threat = 1e9;
  /** До огня, который горит. */
  hearth = 1e9;
  private readonly pool = new Map<string, ActorView[]>();
  private readonly gone: View[] = [];
  private readonly off: (() => void)[] = [];
  private frame = 0;
  onStep: ((v: View, run: boolean) => void) | null = null;

  constructor(private readonly engine: Engine, private readonly net: Net, private readonly art: Art) {
    this.off.push(net.on('spawn', (e) => this.add(e)), net.on('vanish', (e) => this.leave(e.id)));
    for (const e of net.state.entities.values()) this.add(e);
  }

  static heroKind(e: NetEntity): 'lad' | 'lass' { return e.type === 1 ? 'lass' : 'lad'; }

  private add(e: NetEntity): void {
    const old = this.views.get(e.id);
    if (old) { if (old.e === e) return; this.drop(old); }
    const v: View = {
      id: e.id, e, name: e.typeName, kind: e.kind, root: null as unknown as Object3D, actor: null, hero: null, prop: null, fire: null, lamp: null,
      x: e.x, y: 0, z: e.z, anim: -1, held: -1, lantern: false, hp: e.hp, level: -1, acc: 0, tick: e.id & 3, age: 0, leaving: 0, stop: 0, scale: 1, way: 0,
    };
    if (e.kind === Kind.player) {
      const k = Creatures.heroKind(e); v.hero = (this.pool.get(k)?.pop() as HeroView | undefined) ?? this.art.createHero(k);
      v.actor = v.hero; v.root = v.hero.root; v.lamp = new Lamp(this.engine);
    } else if (e.kind === Kind.monster) {
      v.actor = this.pool.get(e.typeName)?.pop() ?? this.art.createMonster(e.typeName); v.root = v.actor.root;
    } else {
      v.prop = this.art.createProp(e.typeName, e.value); v.root = v.prop.root;
      const b = BUILDS[e.typeName];
      if (e.kind === Kind.build && b?.light) {
        v.fire = this.art.fx.fire(0); v.lamp = new Lamp(this.engine); v.lamp.flicker = 0.3; v.lamp.color = 0xff8a3c;
        this.engine.scene.add(v.fire.root);
      }
    }
    v.root.rotation.order = 'YXZ'; v.root.scale.setScalar(1); v.root.visible = true;
    this.engine.scene.add(v.root);
    this.views.set(e.id, v); this.list.push(v);
  }
  private unlist(v: View): void { const i = this.list.indexOf(v); if (i >= 0) { this.list[i] = this.list[this.list.length - 1]!; this.list.pop(); } }
  private leave(id: number): void {
    const v = this.views.get(id); if (!v) return;
    this.views.delete(id); this.unlist(v);
    if (v === this.mine) this.mine = null;
    if (v === this.mate) this.mate = null;
    v.leaving = LEAVE; this.gone.push(v);
  }
  private drop(v: View): void {
    this.engine.scene.remove(v.root); v.lamp?.dispose();
    if (v.fire) { this.engine.scene.remove(v.fire.root); v.fire.dispose(); }
    if (v.actor) { const k = v.hero ? Creatures.heroKind(v.e) : v.name; const p = this.pool.get(k); if (p) p.push(v.actor); else this.pool.set(k, [v.actor]); }
    v.prop?.dispose();
    if (this.views.get(v.id) === v) { this.views.delete(v.id); this.unlist(v); }
  }
  /** Новая глава: всё долой, запас существ остаётся. */
  clear(): void { for (const v of [...this.views.values(), ...this.gone]) this.drop(v); this.gone.length = 0; this.mine = this.mate = null; }
  /** Заранее собрать существ и лампы, чтобы первая волна не дёрнула кадр. */
  warm(kind: string, n: number): void {
    const p = this.pool.get(kind) ?? []; this.pool.set(kind, p);
    while (p.length < n) p.push(this.art.createMonster(kind));
  }
  dispose(): void { for (const f of this.off) f(); this.clear(); for (const p of this.pool.values()) for (const a of p) a.dispose(); this.pool.clear(); }

  push(p: { x: number; z: number }, r: number): void {
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i]!;
      if (v.kind !== Kind.build) continue;
      const b = BUILDS[v.name]; if (!b?.solid) continue;
      let dx = p.x - v.e.x, dz = p.z - v.e.z, need = b.r + r;
      if (dx * dx + dz * dz > 16) continue;
      if (v.name === 'wall') {
        // Стена — отрезок поперёк yaw, а не круг.
        const ax = Math.cos(v.e.yaw), az = -Math.sin(v.e.yaw), t = clamp(dx * ax + dz * az, -b.r, b.r);
        dx -= ax * t; dz -= az * t; need = 0.2 + r;
      }
      const d = Math.hypot(dx, dz);
      if (d < need && d > 1e-4) { p.x += dx / d * (need - d); p.z += dz / d * (need - d); }
    }
  }

  update(dt: number, hero: Hero, world: World): void {
    const s = this.net.state, cam = this.engine.camera.position; this.frame++;
    let threat = 1e9, hearth = 1e9;
    nearFire.begin(); walk.begin();
    walk.set(0, hero.x, hero.y, hero.z, 0.75);
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i]!;
      const e = v.e; v.age += dt;
      if (e.id === s.me) { this.mine = v; v.x = hero.x; v.y = hero.y + hero.lift; v.z = hero.z; }
      else { v.x = e.x; v.z = e.z; v.y = world.height(e.x, e.z) + e.lift; }
      const root = v.root, dx = v.x - cam.x, dz = v.z - cam.z, far = Math.hypot(dx, dz), hx = v.x - hero.x, hz = v.z - hero.z, d2 = hx * hx + hz * hz;
      root.position.set(v.x, v.y, v.z);
      if (v === this.mine) root.rotation.set(hero.lean, hero.yaw, hero.roll); else root.rotation.y = e.yaw;
      if (v.actor) {
        const lod: Lod = far < 16 ? 0 : far < 34 ? 1 : 2, raw = v === this.mine ? hero.anim | (hero.beat & 1) << 7 : e.anim, speed = v === this.mine ? hero.speed : e.speed;
        if (raw !== v.anim) {
          // Та же анимация заново: сначала покой, чтобы art начал её с нуля.
          if ((raw & 127) === (v.anim & 127) && v.anim >= 0) v.actor.setState(Anim.idle, 0);
          v.anim = raw;
        }
        v.actor.setState(raw & 127, speed);
        v.stop = Math.max(0, v.stop - dt); v.acc += v.stop > 0 ? 0 : dt;
        const every = v.hero ? 1 : lod === 0 ? 1 : lod === 1 ? 2 : 4;
        if ((this.frame + v.tick) % every === 0) { v.actor.update(v.acc, lod); v.acc = 0; }
        if (v.hero) this.heroLook(v, dt, hero); else if ((raw & 127) !== Anim.die) { if (d2 < threat) threat = d2; if (d2 < 900) walk.offer(v.x, v.y, v.z, 0.6); }
        const w = v === this.mine ? hero.way : (v.way += e.speed * dt), len = speed > 5 ? 1.25 : 0.82, prev = v.level;
        if (v.hero) { v.level = Math.floor(w / len); if (prev >= 0 && v.level !== prev && speed > 0.5) this.onStep?.(v, speed > 5); }
      } else if (v.prop) {
        const grow = v.age < 0.4 && v.kind === Kind.build ? pop(v.age / 0.4) : 1;
        v.scale += (1 - v.scale) * ease(10, dt);
        root.scale.setScalar(grow * v.scale);
        if (v.kind === Kind.item) root.position.y += 0.06 + Math.sin(v.age * 2.2 + v.id) * 0.04;
        if (e.hp !== v.hp) { if (e.hp < v.hp) v.prop.hit(); v.hp = e.hp; v.prop.setDamage(e.hpMax > 0 ? 1 - e.hp / e.hpMax : 0); }
        const level = v.fire ? ((e.state & 1) !== 0 ? Math.max(0.12, Math.min(1, e.value / 100)) : 0) : e.value;
        if (level !== v.level) { v.level = level; v.prop.setLevel(level); v.fire?.setLevel(level); }
        v.prop.update(dt);
        if (v.fire && v.lamp) {
          const l = BUILDS[v.name]!.light!, r = level > 0 ? lerp(l[0], l[1], level) : 0, src = v.fire.light;
          v.fire.root.position.copy(root.position); v.fire.update(dt);
          v.lamp.pos.set(v.x, v.y + Math.max(0.7, src.pos.y > -50 ? Math.min(1.6, Math.abs(src.pos.y - v.y)) : 0.9), v.z);
          v.lamp.reach = r * 1.5; v.lamp.goal = level > 0 ? 9 + 13 * level : 0; v.lamp.update(dt);
          nearFire.offer(d2, v.x, v.lamp.pos.y, v.z, r);
          if (level > 0 && d2 < hearth) hearth = d2;
        }
      }
    }
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const v = this.gone[i]!; v.leaving -= dt; const k = Math.max(0, v.leaving / LEAVE);
      if (v.kind !== Kind.monster) v.root.scale.setScalar(Math.max(0.01, k));
      if (v.lamp) { v.lamp.goal = 0; v.lamp.update(dt); }
      v.actor?.update(dt, 1);
      if (v.leaving <= 0) { this.gone[i] = this.gone[this.gone.length - 1]!; this.gone.pop(); this.drop(v); }
    }
    this.threat = Math.sqrt(threat); this.hearth = Math.sqrt(hearth);
    nearFire.end(dt); walk.end();
  }

  private readonly hand = new Vector3();
  private heroLook(v: View, dt: number, own: Hero): void {
    const e = v.e, st = e.state, item = st >> 8, h = v.hero!;
    if (item !== v.held) { v.held = item; h.setHeld(item > 0 ? this.net.state.items[item] ?? null : null); }
    const lamp = (st & 2) !== 0;
    if (lamp !== v.lantern) { v.lantern = lamp; h.setLantern(lamp); }
    if (v !== this.mine) { this.mate = v; walk.set(1, v.x, v.y, v.z, 0.75); }
    const l = v.lamp!, yaw = v === this.mine ? own.yaw : e.yaw, down = (st & 8) !== 0, sock = h.socket('lantern');
    if (sock) { sock.getWorldPosition(this.hand); l.pos.lerp(this.hand, l.pos.y < -50 ? 1 : ease(18, dt)); }
    else l.pos.set(v.x + Math.sin(yaw) * 0.45 - Math.cos(yaw) * 0.35, v.y + (down ? 0.4 : 1.15), v.z + Math.cos(yaw) * 0.45 + Math.sin(yaw) * 0.35);
    lantern(l, e.value, (st & 1) !== 0, (st & 4) !== 0, down); l.update(dt);
  }

  /** Ближайший монстр: в пределах r, те, что перед лицом, важнее. */
  foe(x: number, z: number, yaw: number, r: number): View | null {
    let best: View | null = null, score = r;
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i]!;
      if (v.kind !== Kind.monster || (v.anim & 127) === Anim.die) continue;
      const dx = v.x - x, dz = v.z - z, d = Math.hypot(dx, dz); if (d > r) continue;
      const s = d - (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(d, 0.01) * 0.8;
      if (s < score) { score = s; best = v; }
    }
    return best;
  }
}
/** Появление с лёгким перехлёстом. */
const pop = (t: number) => { const u = t - 1; return Math.max(0.01, 1 + 2.7 * u * u * u + 1.7 * u * u); };
