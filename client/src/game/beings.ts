/** Все из net.state.entities → то, что видно. Кто в вагоне, висит на группе вагона и едет вместе с ней. */
import { Group, Matrix4, Float32BufferAttribute, LatheGeometry, Mesh, MeshBasicMaterial, Quaternion, Vector2, Vector3, type Object3D } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim, Kind, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { World } from '../world/types.ts';
import type { ActorView, Art, Lod, MonsterView, PartnerView, PropView } from './art.ts';
import { Apart } from './apart.ts';
import { Bed } from './bed.ts';
import type { Part } from './blade.ts';
import { BUILDS, PEACE, PROPS } from './data.ts';
import { passage } from './passage.ts';
import type { Hero } from './hero.ts';
import { Lamp } from './lamps.ts';
import { SEAT } from './camera.ts';
import { clamp, ease, smooth, turn } from './math.ts';
import { People } from './people.ts';
import { aisle, car, ladderAt, pushOutside, rungs, SCONCE, slideInside, type Ladder } from './train.ts';
import type { Rolling } from './trainview.ts';

const UP = new Vector3(0, 1, 0);
export interface Seen {
  readonly id: number; readonly e: NetEntity; readonly name: string; readonly kind: number;
  root: Object3D | null; actor: ActorView | null; partner: PartnerView | null; prop: PropView | null; lamp: Lamp | null; lampNo: number;
  frame: number; /** место в мире: подошвы или середина вещи */ x: number; y: number; z: number;
  anim: number; held: number; light: boolean; hp: number; level: number; state: number;
  acc: number; tick: number; age: number; leaving: number; stop: number; way: number; foot: number; d2: number; /** насколько рисунок сдвинут от места по правилам, метры мира: вплотную к глазам никого не рисуем */ sx: number; sz: number; apart: Apart | null; near?: boolean; /** 0–1: стоит над сидящим, и отступ от глаз ему не нужен */ rest?: number; /** куда повёрнут рисунок: убитый падает, как стоял */ face?: number; head: (Object3D | undefined)[] | null; torso?: (Object3D | undefined)[]; torsoOf?: Object3D; /** Мавка: с виду напарник. */ readonly sham: boolean; /** под каким именем фигура ждёт следующего выхода */ key: string;
}
/** Сидящий от середины вагона: ближе — локоть в боковине лавки, дальше — плечо в стене, м. */
const SIDE = 0.57, WINDOW = 0.88;
const LEAVE = 0.3, MELT = 1.4, BOX = 60;   // в ящик у топки входит 60 поленьев: 6 мест по 10
/** Порожняк: не ходит, а едет по рельсам составом. */
const DEAD = 'deadtrain';
/** Взгляд и поворот этих ведёт сервер, и в них смысл: смотрят на Target, а не в камеру. Вплотную их отодвигаем, как напарника, но не поворачиваем. */
const LED = new Set(['controller', 'switchman', 'vira', 'loner']);
/** State Контролера: идёт или уходит (server/internal/rules/ch3.go: ctlWalks, ctlLeaves). */
const STRIDES = 2 | 16;
/** Как лежит мелочь: наклон и во сколько раз крупнее, чем в руке. Билет на лавке должен быть виден от прохода. */
const LAY: Record<string, readonly [number, number, number?]> = { ticket_left: [-1, 2, 0.012], ticket_right: [-1, 2, 0.012] /* край приподнят к проходу */, nails: [0, 1.4], spare_lamp: [0, 1, 0.291] /* ноль у кольца: без подъёма лампа внутри ящика */, crank_broken: [-1, 2] /* из щебня торчит, в вагоне лежит: см. update */ };

/** State 1024, monCase: стоит в очереди с чемоданом. */
const CASE = 1024;
/** Висит за окном или стоит на крыше: между ним и глазами стекло и доски. */
const BEYOND = 8 | 16, REACH = 0.45, FACE = 0.72, LIMBS = ['head', 'hand_l', 'hand_r', 'chest'], /** Кость и радиус вокруг неё с одеждой, м. */ TORSO: [string, number][] = [['head', 0.17], ['chest', 0.29], ['hips', 0.24]];

export class Beings {
  readonly map = new Map<number, Seen>();
  /** Те же виды списком: обход Map в кадре мусорит. */
  readonly list: Seen[] = [];
  mate: Seen | null = null; /** Вещь, которую сейчас уносит своя рука: не тает, пока не скроется под кадром. */ carried: Seen | null = null;
  /** Метров до ближайшего врага. */
  threat = 1e9;
  private readonly pool = new Map<string, ActorView[]>(); private readonly gone: Seen[] = []; private readonly off: (() => void)[] = []; private frame = 0;
  private readonly p = new Vector3(); private readonly eye = new Vector3(); private readonly to = { x: 0, z: 0 }; private readonly bend = new Quaternion(); private readonly inv = new Matrix4();
  onFoot: ((v: Seen, run: boolean) => void) | null = null;

  constructor(private readonly engine: Engine, private readonly net: Net, private readonly art: Art, private readonly roll: Rolling) {
    this.off.push(net.on('spawn', (e: NetEntity) => this.add(e)), net.on('vanish', (e: NetEntity) => this.leave(e.id)));
    this.people = new People(engine, net, art, () => { this.recast(); }); for (const e of net.state.entities.values()) this.add(e);
  }
  /** Кто как выглядит: попутчики, прежние фигуры и двойник. */ readonly people: People;
  /** Кто он из шести: у Мавки вещь того, кого она надела. */
  private who(v: Seen): number { const l = this.net.state.mates; for (let i = 0; i < l.length; i++) if (v.sham ? l[i]!.hero === v.e.value : l[i]!.id === v.e.id) return l[i]!.who; return 0; }
  private torch(v: Seen): void { v.lamp = new Lamp(this.engine, 'spot'); v.lamp.color = 0xf3ead2; v.lamp.angle = 0.34; v.lamp.soft = 0.6; v.lamp.range = 16; v.lamp.hand = true; }
  static jacket(e: NetEntity): 'mustard' | 'navy' { return e.type === 1 ? 'navy' : 'mustard'; }

  private sun: NetEntity | null = null;
  /** Рассвет 0–100, −1 — его в главе нет. */
  get dawn(): number { return this.sun && this.map.get(this.sun.id)?.e === this.sun ? this.sun.state : -1; }
  /** Билет лежит на столике: рассвело, и свою половину убрали из руки. Половин две, и у обоих в руках, и на столике сразу они не бывают. */
  get paper(): boolean { const s = this.net.state, me = s.entities.get(s.me); return this.dawn > 0 && !(s.items[me ? me.state >> 8 : 0] ?? '').startsWith('ticket'); }
  /** Есть ли на свете существо с таким именем типа. */
  has(name: string): boolean { for (let i = 0; i < this.list.length; i++) if (this.list[i]!.name === name) return true; return false; }

  private readonly bed = new Bed();
  private add(e: NetEntity): void {
    const old = this.map.get(e.id); if (old) { if (old.e === e) return; this.drop(old); }
    // Мавка для игры — ещё один напарник: ни «Напасть», ни тревоги, ни взгляда, который тянется к врагу. Только мелькает, поэтому beings.mate — всегда настоящий.
    const sham = e.typeName === 'mavka';
    const v: Seen = { id: e.id, e, name: e.typeName, kind: sham ? Kind.player : e.kind, sham, root: null, actor: null, partner: null, prop: null, lamp: null, lampNo: 0, frame: -1, x: e.x, y: 0, z: e.z, anim: -1, held: -1, light: false, hp: e.hp, level: -1, state: -1, acc: 0, tick: e.id & 3, age: 0, leaving: 0, stop: 0, way: 0, foot: 0, d2: 1e9, sx: 0, sz: 0, apart: null, head: null, key: e.typeName };
    if (e.kind === Kind.player) {
      if (e.id !== this.net.state.me && this.wear(v, e.type)) this.bed.reset();
    } else if (sham) this.wear(v, e.value, true); // Value — номер героя, в чьём облике она вышла; сервер выводит её, только когда в игре двое
    else if (e.kind === Kind.monster) { v.actor = this.pool.get(e.typeName)?.pop() ?? this.art.createMonster(e.typeName); v.root = v.actor.root; (v.actor as MonsterView).setLook?.(e.id); }
    else if (e.kind === Kind.build && BUILDS[e.typeName]?.fixed) {
      // То, что уже есть в модели поезда: рисует client/src/art, здесь только свет и место для луча.
      if (e.typeName === 'lamp' || e.typeName === 'firebox') { v.lamp = new Lamp(this.engine); v.lampNo = e.typeName === 'lamp' ? e.z < -0.5 ? 1 : 0 : 0; v.lamp.color = e.typeName === 'lamp' ? 0xffb469 : 0xff9a52; v.lamp.range = e.typeName === 'lamp' ? 6 : 5; if (e.typeName === 'firebox') v.lamp.flicker = 0.5; }
    } else if (e.typeName === 'note' && e.frame === 1) { // пам'ятка кочегару: читают сам плакат на стене кабины (cab-print), второй листок рядом висел в воздухе
    } else if (e.typeName === 'dawn') this.sun = e; // не вещь, а число для неба
    else { // value — это счёт, процент распила или положение, но не вариант модели; hp −1: поломку увидит и тот, кто вошёл позже
      v.prop = this.art.createProp(e.typeName); v.root = v.prop.root; v.hp = -1; const q = LAY[e.typeName]; if (q) { const o = new Group(); o.add(v.root); v.root.rotation.x = q[0]; v.root.scale.setScalar(q[1]); v.root.position.y = q[2] ?? 0; v.root = o; } }
    if (v.prop && PROPS[v.name]?.light) { v.lamp = new Lamp(this.engine); v.lamp.color = 0xff9a4a; v.lamp.range = 5; v.lamp.flicker = 0.5; } // огарок на вещи: точка света в data/props.json
    if (v.root) { v.root.rotation.order = 'YXZ'; v.root.visible = true; v.root.scale.setScalar(1); }
    this.map.set(e.id, v); this.list.push(v);
  }
  /** Одеть человека. Ещё выбирает или его модель едет — на сцене пусто, оденет recast. */
  private wear(v: Seen, hero: number, sham = false): boolean { const w = this.people.worn(hero, sham); if (!w) return false; v.key = w.key; v.actor = v.partner = w.view(); v.partner.fresh?.(); v.root = v.partner.root; this.torch(v); return true; }
  /** Вышли новые: на место бота сел человек или второй взял другого. */
  private recast(): void {
    for (const v of [...this.list]) { if (v.kind !== Kind.player || v.id === this.net.state.me) continue; const w = this.people.worn(v.sham ? v.e.value : v.e.type, v.sham); if (!w || w.key === v.key) continue; this.drop(v); if (this.mate === v) this.mate = null; this.add(v.e); }
  }
  private unlist(v: Seen): void { const i = this.list.indexOf(v); if (i >= 0) { this.list[i] = this.list[this.list.length - 1]!; this.list.pop(); } }
  private leave(id: number): void { const v = this.map.get(id); if (!v) return; this.map.delete(id); this.unlist(v); if (v === this.mate) this.mate = null; if (v.sham && v.lamp) v.lamp.goal = 0; if (v.root) { v.leaving = v.kind === Kind.monster || v.sham ? MELT : v === this.carried ? 1 : LEAVE; /* свою вещь уносит рука, game/carry.ts */ this.gone.push(v); } else this.drop(v); }
  private drop(v: Seen): void {
    v.root?.removeFromParent(); v.lamp?.dispose();
    if ((v.kind === Kind.monster || v.sham) && v.actor) { (v.actor as MonsterView).setDissolve?.(0); v.actor.root.scale.setScalar(1); }
    if (v.partner) this.people.back(v.key, v.partner); else if (v.actor) { const p = this.pool.get(v.key); if (p) p.push(v.actor); else this.pool.set(v.key, [v.actor]); }
    v.prop?.dispose(); if (this.map.get(v.id) === v) { this.map.delete(v.id); this.unlist(v); }
  }
  /** Собрать монстров заранее: первая волна не дёрнет кадр. */
  warm(kind: string, n: number): void { const p = this.pool.get(kind) ?? []; this.pool.set(kind, p); while (p.length < n) p.push(this.art.createMonster(kind)); }
  /** Всех, кто ждёт выхода, — на сцену репетиции. */
  stage(to: Object3D, not: ReadonlySet<string>): void { for (const [k, l] of this.pool) if (!not.has(k)) for (const a of l) to.add(a.root); }
  /** Кто тает — уходит сразу: под экраном загрузки этого не видно, а картинки прошлой главы кадр залил бы заново. */
  flush(): void { for (const v of this.gone.splice(0)) this.drop(v); }
  clear(): void { for (const v of [...this.map.values(), ...this.gone]) this.drop(v); this.gone.length = 0; this.mate = null; }
  dispose(): void { for (const f of this.off) f(); this.clear(); this.people.dispose(); for (const p of this.pool.values()) for (const a of p) a.dispose(); this.pool.clear(); }

  update(dt: number, h: Hero, world: World): void {
    const s = this.net.state, cam = this.engine.camera.position; this.frame++; let threat = 1e9;
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i]!, e = v.e; v.age += dt; if (e.id === s.me) { v.x = h.at.x; v.y = h.at.y; v.z = h.at.z; continue; }
      const g = e.frame ? this.roll.groups[e.frame] : undefined;
      if (g) { this.p.set(e.x, e.y, e.z).applyMatrix4(g.matrix); v.x = this.p.x; v.y = this.p.y; v.z = this.p.z; } else { v.x = e.x; v.z = e.z; v.y = world.height(e.x, e.z) + e.y; }
      const dx = v.x - cam.x, dz = v.z - cam.z, far = Math.hypot(dx, dz); v.d2 = (v.x - h.at.x) ** 2 + (v.z - h.at.z) ** 2 + (v.y - h.at.y) ** 2;
      const r = v.root;
      if (r) {
        if (v.frame !== e.frame) { v.frame = e.frame; (g ?? this.engine.world).add(r); if (v.name === 'crank_broken') { const m = r.children[0]!; m.rotation.x = g ? 0 : -1; m.position.y = g ? 0.07 : 0.2; } }
        if (g) r.position.set(v.partner && !v.sham ? e.x + (aisle(e.frame, e.x, e.z) - e.x) * this.bed.stands : e.x, e.y, e.z); else r.position.set(v.x, v.y, v.z);
        if (v.partner && !v.sham) this.bed.place(r, e, (e.state & 2) !== 0, e.frame ? null : world.height, dt, v.anim < 0); else r.rotation.y = e.yaw;
        if (v.partner && !v.sham) { this.sitDown(r, e, dt, v.anim < 0); this.climb(r, e, dt, v.anim < 0); }
        if (v.actor) this.keepOff(v, r, g, h, world, dt);
      }
      if (v.actor) {
        const dead = v.name === DEAD, lod: Lod = far < 14 ? 0 : far < 32 ? 1 : 2, lying = v.partner !== null && (e.state & 2) !== 0, a = lying ? Anim.down : e.anim & 127, seq = lying ? Anim.down : e.anim | e.animSeq << 8; // лежит тот, кто упал, что бы ни прислали о движении: вошёл заново, сохранение, запоздалый шаг
        const first = v.anim < 0; if (seq !== v.anim) { if (v.anim >= 0 && (v.anim & 127) === a) v.actor.setState(Anim.idle, 0); v.anim = seq; }
        if (!v.partner) { const m = v.actor as MonsterView; if (e.hp < v.hp) m.struck?.(); v.hp = e.hp; m.setCase?.((e.state & CASE) !== 0); m.mark?.(e.state, e.value); }
        if (v.partner) this.mateItem(v, v.partner); // вещь раньше движения: иначе после топки на кадр включается ноша с поленом
        v.actor.setState(a, e.speed); if (first && a === Anim.down) v.actor.settle?.(); if (!v.partner) this.glow(v, v.actor as MonsterView, dt); v.stop = Math.max(0, v.stop - dt); if (v.stop <= 0) v.acc += dt;
        if (dead) { const m = v.actor as MonsterView; m.rail ??= world.data.rail; m.gap = e.value; }
        const every = v.partner || dead || lod === 0 ? 1 : lod === 1 ? 2 : 4; if ((this.frame + v.tick) % every === 0) { v.actor.update(v.acc, lod); v.acc = 0; if (v.near) this.keepFace(v, g); }
        v.way += e.speed * dt / (e.speed > 4 ? 1.35 : 0.8); const foot = Math.floor(v.way); if (foot !== v.foot) { v.foot = foot; if (far < 26 && !dead) this.onFoot?.(v, e.speed > 4); }
        if (s.chapter === PEACE && v.name === 'controller') passage(world, e.type, e.state);
        if (!v.partner && (far < 30 || dead)) { const m = v.actor as MonsterView; if (m.look) { if (a === Anim.die) m.look(null); else if (LED.has(v.name)) this.glare(e, m, g); else { this.p.set(cam.x, cam.y, cam.z); if (g) this.p.applyMatrix4(this.inv.copy(g.matrix).invert()); this.p.sub(v.root!.position).applyAxisAngle(UP, -v.root!.rotation.y); m.look(this.p); } } }
        if (v.partner) this.mateLook(v, v.partner, dt); else if (a !== Anim.die && (e.state & 1) === 0 && s.chapter !== PEACE && v.d2 < threat) threat = v.d2;
      } else if (v.prop) {
        if (e.hp !== v.hp) { if (e.hp < v.hp) v.prop.hit(); v.hp = e.hp; v.prop.setDamage(e.hpMax > 0 ? 1 - e.hp / e.hpMax : 0); }
        if (v.prop.setState) { if (e.state !== v.state) { v.state = e.state; v.prop.setState(e.state); } } // Value у таких вещей — номер в главе
        else if (e.value !== v.level) { v.level = e.value; v.prop.setLevel(e.value > 1 || v.name === 'fallen_tree' ? e.value / 100 : e.value); }
        if (v.kind === Kind.prop) world.prop(v.name, e.state);
        const q = v.lamp && PROPS[v.name]?.light; if (q) { const c = Math.cos(e.yaw), n = Math.sin(e.yaw); v.lamp!.pos.set(v.x + q[0] * c + q[2] * n, v.y + q[1], v.z - q[0] * n + q[2] * c); v.lamp!.goal = 2.2; v.lamp!.update(dt, 4); }
        if (v.name === 'gate') world.bar(e.type, v.x, v.z, e.yaw, 2.8, 0.2, e.state >> 8 < 100);
        if (v.name === 'table5' && v.root && v.light === this.paper) { v.light = !this.paper; v.root.visible = this.paper; } // light тут значит «спрятан»: трогаем, только когда сменилось
        v.prop.update(dt);
      } else if (v.lamp) this.fixture(v, dt);
      else if (v.name === 'clock') { if (e.value !== v.level) { v.level = e.value; this.roll.saloons.get(e.frame)?.late(e.value > 0); } }
      else if (v.name === 'window' && (e.state !== v.state || e.value !== v.level)) { v.state = e.state; v.level = e.value; this.roll.window(e.frame, e.x, e.z, (e.state & 4) !== 0, (e.state & 8) !== 0, 1 - e.value / 100); } // value — сколько осталось от щита, %; hp — само стекло, у разбитого 0
      else if ((v.name === 'woodbox' || v.name === 'coalbox') && e.value !== v.state) { v.state = e.value; this.roll.view.setFill?.(v.name === 'coalbox' ? 'coal' : 'wood', Math.min(1, e.value / BOX)); }
      else if (v.name === 'door' && e.state !== v.state) { v.state = e.state; const q = car(e.frame)?.doors?.find((k) => Math.abs(k.x - e.x) < 0.7 && Math.abs(k.z - e.z) < 0.7); this.roll.view.setDoor(e.frame - 1, q?.id ?? (e.z > 0 ? 'front' : 'back'), e.state & 2 ? 1 : 0); }
    }
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const v = this.gone[i]!; v.leaving -= dt; if ((v.kind === Kind.monster || v.sham) && v.actor) { const m = v.actor as MonsterView, k = 1 - Math.max(0, v.leaving) / MELT, e = v.e, q = v.root!, g = e.frame ? this.roll.groups[e.frame] : undefined; if (g) { this.p.set(e.x, e.y, e.z).applyMatrix4(g.matrix); v.x = this.p.x; v.y = this.p.y; v.z = this.p.z; q.position.set(e.x, e.y, e.z); } else q.position.set(v.x, v.y, v.z); q.rotation.y = e.yaw; this.keepOff(v, q, g, h, world, dt); // и в тающего не войти: изнутри видны одни клочья
        if (m.setDissolve) m.setDissolve(k); else v.root!.scale.set(1 - k * 0.6, Math.max(0.02, 1 - k), 1 - k * 0.6); m.update(dt, 1); if (v.near) this.keepFace(v, g); } if (v.kind === Kind.item && v.root && v !== this.carried) v.root.scale.setScalar(Math.max(0.01, v.leaving / LEAVE)); v.lamp?.update(dt);
      if (v.leaving <= 0) { this.gone[i] = this.gone[this.gone.length - 1]!; this.gone.pop(); this.drop(v); }
    }
    this.threat = Math.sqrt(threat);
  }
  /** Огонь в руке у чудовища: красный фонарь Стрілочника. */
  private glow(v: Seen, m: MonsterView, dt: number): void {
    const l = m.lamp; if (!l) return; if (!v.lamp) { v.lamp = new Lamp(this.engine); v.lamp.parent = l.bone; v.lamp.pos.fromArray(l.offset); v.lamp.color = parseInt(l.color.slice(1), 16); v.lamp.range = 12; v.lamp.goal = 28; }
    v.lamp.update(dt);
  }
  /** Напарник стоя, части тела от глаз (мир): голова, грудь, таз. Там, где он нарисован. Далеко, лежит или его нет — пусто. */
  torso(eye: Vector3, out: Part[]): void {
    const v = this.mate, r = v?.root; if (!v || !r || v.e.frame !== 0 || (v.e.state & 2) !== 0 || Math.hypot(r.position.x - this.engine.camera.position.x, r.position.z - this.engine.camera.position.z) > 3) { out.length = 0; return; }
    while (out.length < TORSO.length) out.push({ at: new Vector3(), r: 0 }); if (!v.torso?.[0] || v.torsoOf !== r) { v.torsoOf = r; v.torso = TORSO.map(([n]) => r.getObjectByName(n)); }
    for (let i = 0; i < TORSO.length; i++) { const p = out[i]!, b = v.torso[i]; p.r = TORSO[i]![1]; (b ? p.at.setFromMatrixPosition(b.matrixWorld) : r.localToWorld(p.at.set(0, 1, 0))).sub(eye); }
  }
  /** Точка на теле лежачего: along метров от пояса к голове (меньше нуля — к ногам). */
  body(v: Seen, along: number, out: Vector3): Vector3 { const r = v.root; if (!r) return out.set(v.x, v.y + 0.18, v.z); /* вошёл, а друг уже лежит: фигуры ещё нет, место известно */ const g = v.e.frame ? this.roll.groups[v.e.frame] : undefined; out.set(0, 0.18, along).applyQuaternion(r.quaternion).add(r.position); return g ? out.applyMatrix4(g.matrix) : out; }
  /** Никто не рисуется вплотную к глазам. Где он стоит по правилам, не меняется: v.x, v.z прежние. */
  private keepOff(v: Seen, r: Object3D, g: Object3D | undefined, h: Hero, world: World, dt: number): void {
    const e = v.e, a = e.anim & 127, cam = this.engine.camera.position, dx = v.x - cam.x, dz = v.z - cam.z;
    const free = v.partner !== null || LED.has(v.name); v.near = false; if (v.partner && !v.sham && this.bed.on) { v.apart?.reset(); v.sx = v.sz = 0; return; } /* лежит и встаёт там, где лёг: его кладёт Bed */ const q = v.apart; r.rotation.x = a === Anim.die && q ? r.rotation.x * (1 - ease(6, dt)) : 0; r.rotation.z = a === Anim.die && q ? r.rotation.z * (1 - ease(6, dt)) : 0; if (a === Anim.die && q) { r.position.x += q.x; r.position.z += q.z; if (v.face !== undefined) r.rotation.y = v.face; v.near = dx * dx + dz * dz < 4; this.f = e.frame; this.w = world; this.y = v.y; return; } // падает там, где его ударили
    // Один в вагоне, другой на земле — между ними стена. Но кто спрыгивает, уже снаружи, хотя числится в вагоне.
    const off = dx * dx + dz * dz > 9 || ((h.frame === 0) !== (e.frame === 0) && Math.abs(h.frame ? h.x : e.x) < car(h.frame || e.frame)!.half - 0.1) || Math.abs(v.y - h.at.y) > 1.6 || v.name === DEAD
      || (v.partner ? (e.state & 2) !== 0 || a === Anim.sit || a === Anim.climb || a === Anim.down : a === Anim.die || (v.name === 'vira' && (e.state & 1) !== 0) || (v.name === 'passenger' && (e.state & BEYOND) !== 0));
    if (off) { if (q) { q.reset(); v.sx = v.sz = 0; } return; }
    const s = v.apart ??= new Apart(), p = this.p.copy(cam); if (g) p.applyMatrix4(this.inv.copy(g.matrix).invert()); const ex = p.x, ez = p.z, x = r.position.x, z = r.position.z;
    // Лицо и руки прошлого кадра: в выпаде они впереди подошв.
    const l = Math.hypot(x - ex, z - ez); let lean = 0; if (l < 2) { if (!v.head?.[0]) v.head = LIMBS.map((n) => r.getObjectByName(n)); if (l > 0.05) for (let i = 0; i < 3; i++) { const b = v.head[i]; if (!b) continue; p.setFromMatrixPosition(b.matrixWorld).applyMatrix4(this.inv.copy(r.matrixWorld).invert()); if (free) p.applyAxisAngle(UP, e.yaw); lean = Math.max(lean, (free ? (p.x * (ex - x) + p.z * (ez - z)) / l : p.z) - (i ? REACH : 0)); } } // чужого разворачиваем лицом, поэтому его выпад всегда к глазам
    v.near = l < 2.2; this.f = e.frame; this.w = world; this.y = v.y; s.update(dt, ex, ez, x, z, e.yaw, lean, this.slide);
    // Над сидящим он выше на метр: лицо в камеру не попадёт, а сдвинутый держится рукой за воздух вместо спинки. На ходу отступ нужен и тут, иначе он разворачивается сквозь глаза. Вес плавный: сели и встали — без прыжка.
    if (v.name === 'controller') { const to = h.sit > 0.5 && (e.state & STRIDES) === 0 ? 1 : 0; v.rest = v.rest === undefined ? to : v.rest + (to - v.rest) * ease(6, dt); }
    const part = 1 - (v.rest ?? 0); r.position.x += s.x * part; r.position.z += s.z * part; const push = Math.hypot(s.x, s.z); v.face = undefined; if (push < 1e-4) { v.sx = v.sz = 0; return; }
    if (!free) v.face = r.rotation.y += turn(r.rotation.y, Math.atan2(ex - r.position.x, ez - r.position.z)) * smooth(0, 0.3, push);
    p.copy(r.position); if (g) p.applyMatrix4(g.matrix); v.sx = p.x - v.x; v.sz = p.z - v.z;
  }
  /** Поза этого кадра уже встала: лицо в выпаде упирается в FACE от глаз. Сначала шаг назад, сколько пускает стена, остаток — откинуть корпус. */
  private keepFace(v: Seen, g: Object3D | undefined, part = 0): void { // 3 — грудь: Контролер сутулится, она у него впереди подошв
    if (!part && LED.has(v.name)) this.keepFace(v, g, 3); const r = v.root!, b = v.head?.[part], s = v.apart; if (!b || !s) return;
    const eye = this.eye.copy(this.engine.camera.position); if (g) eye.applyMatrix4(this.inv.copy(g.matrix).invert());
    r.updateWorldMatrix(true, true); const p = this.p.setFromMatrixPosition(b.matrixWorld).applyMatrix4(this.inv.copy(r.matrixWorld).invert()), tall = Math.max(0.6, p.y), ahead = p.z; p.applyAxisAngle(UP, r.rotation.y).add(r.position);
    if (Math.abs(p.y - eye.y) > 0.9) return; let dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz), ux = r.position.x - eye.x, uz = r.position.z - eye.z; const u = Math.hypot(ux, uz) || 1; ux /= u; uz /= u;
    // Сколько сдвинуть вдоль линии от глаз к подошвам, чтобы лицо вышло на круг FACE.
    const rest = v.rest ?? 0, need = (): number => { if (d >= FACE) return 0; const m = dx * ux + dz * uz; return (-m + Math.sqrt(Math.max(0, m * m - d * d + FACE * FACE))) * (1 - rest); };
    let k = need(); if (k < 0.005) return; const x = r.position.x + s.x * rest, z = r.position.z + s.z * rest; s.back(x, z, ux * k, uz * k, this.slide, this.to); const mx = this.to.x - x, mz = this.to.z - z;
    r.position.x += mx; r.position.z += mz; v.sx += mx; v.sz += mz; dx += mx; dz += mz; d = Math.hypot(dx, dz); k = need(); // поворот вагона для прицела здесь не важен: сантиметры
    if (k <= 0.005) return; const tilt = Math.asin(Math.min(0.95, k / Math.hypot(tall, ahead)));
    r.quaternion.premultiply(this.bend.setFromAxisAngle(this.p.set(uz, 0, -ux), Math.min(v.partner || LED.has(v.name) ? 0.5 : 0.85, tilt))); // клоним прочь от глаз, куда бы он ни смотрел
  }
  private f = 0; private w: World | null = null; private y = 0;
  private readonly slide = (x: number, z: number, dx: number, dz: number, o: { x: number; z: number }): void => { if (this.f) slideInside(this.f, x, z, dx, dz, false, o); else { this.w!.slide(x, z, dx, dz, 0.3, o, this.y); pushOutside(this.net.state.frames, o, this.y + 0.4, 0.3); } };
  /** Контролер поворачивает голову к виноватому, на обоих экранах к одному и тому же. */
  private glare(e: NetEntity, m: MonsterView, g: Object3D | undefined): void {
    const t = e.target === this.net.state.me ? null : this.map.get(e.target); if (!e.target || (t === undefined)) { m.look!(null); return; }
    if (t) this.p.set(t.x, t.y + ((t.e.state & 16) !== 0 ? 1.15 : 1.62), t.z); else this.p.copy(this.engine.camera.position);
    if (g) this.p.applyMatrix4(this.inv.copy(g.matrix).invert()); this.p.sub(m.root.position).applyAxisAngle(UP, -e.yaw); m.look!(this.p);
  }
  private sat = 0; private seatYaw = 0;
  /** Сидит: место на лавке сервер называет по самой спинке, рисуем его впереди неё и не в боковине. Тело смотрит, как лавка, и за взглядом доворачивает немного. */
  private sitDown(r: Object3D, e: NetEntity, dt: number, first: boolean): void {
    const on = (e.anim & 127) === Anim.sit && (e.state & 2) === 0, seat = on && e.target ? this.net.state.entities.get(e.target) : undefined; if (seat) this.seatYaw = seat.yaw; else if (on && this.sat === 0) this.seatYaw = e.yaw;
    this.sat = first ? (on ? 1 : 0) : this.sat + ((on ? 1 : 0) - this.sat) * ease(8, dt); const k = this.sat; if (k < 0.004) { this.sat = 0; return; }
    const y = this.seatYaw, x = Math.sign(e.x) * clamp(Math.abs(e.x), SIDE, WINDOW); r.position.x += (x - e.x + Math.sin(y) * SEAT) * k; r.position.z += Math.cos(y) * SEAT * k;
    r.rotation.y += turn(r.rotation.y, y + clamp(turn(y, e.yaw), -0.45, 0.45)) * k;
  }
  private hung = 0; private rail: Ladder | null = null; private downward = false; private readonly hold = { x: 0, z: 0, yaw: 0 };
  /** Лезет: тело лицом к перекладинам и на длину рук от них, куда бы ни смотрела голова. Наверху снаружи отпускает лестницу, когда пояс выше края крыши. */
  private climb(r: Object3D, e: NetEntity, dt: number, first: boolean): void {
    const on = (e.anim & 127) === Anim.climb && (e.state & 2) === 0 && e.frame > 0; if (!on) { if (this.hung < 0.004 || !e.frame) { this.hung = 0; this.rail = null; return; } } else if (!this.rail) { this.rail = ladderAt(e.frame, e.x, e.y, e.z); this.downward = e.y > car(e.frame)!.roof - 1; }
    const q = this.rail; if (!q) return; this.hung = first ? (on ? 1 : 0) : this.hung + ((on ? 1 : 0) - this.hung) * ease(10, dt);
    const o = this.hold, top = car(e.frame)!.roof; rungs(q, o); r.rotation.y += turn(r.rotation.y, o.yaw) * this.hung; if (q.shaft) return; // под люк сервер ставит сам
    const k = this.hung * (this.downward ? 1 : 1 - smooth(top - 0.7, top, e.y)); r.position.x += (o.x - e.x) * k; r.position.z += (o.z - e.z) * k;
  }
  /** Второй нажал кнопку вещи: его жест. Орися на земле бьёт ключом о кольцо, Марта тянется к другу, если бинт не себе. */
  gesture(e: Event): void { this.map.get(e.src)?.partner?.ability?.(e.n, e.n === 5 ? (e.frame ? 0 : 1) : e.n === 3 && e.dst && e.dst !== e.src ? 1 : 0); }
  /** Что у напарника в руке. */
  private mateItem(v: Seen, p: PartnerView): void {
    p.hero?.(this.who(v)); const e = v.e, down = (e.state & 2) !== 0, item = down || (e.anim & 127) === Anim.climb ? 0 : e.state >> 8; // лежит: топор выпал; лезет: обе руки на перекладинах
    const a = e.anim & 127, saw = a === Anim.pull && this.saws(v), log = a === Anim.stoke && !down, now = saw ? -2 : log ? -3 : item; // в топку суёт полено, а не топор, который выбран
    if (now !== v.held) { v.held = now; p.setItem(saw ? 'saw' : log ? 'wood' : item > 0 ? this.net.state.items[item] ?? null : null); }
  }
  /** Связка: луч второго ярче или гаснет на миг. */ beamK = 1;
  private mateLook(v: Seen, p: PartnerView, dt: number): void {
    const e = v.e, down = (e.state & 2) !== 0, light = (e.state & 1) !== 0; if (!v.sham) this.mate = v; // лежит: взгляд никуда
    if (light !== v.light) { v.light = light; p.setLight?.(light); }
    p.look?.(down ? 0 : e.pitch);
    const l = v.lamp!, turn = e.frame ? this.net.state.frames[e.frame]?.yaw ?? 0 : 0;
    // Упал — фонарь откатился вперёд и светит на него самого: лежачего видно издали и в темноте, даже если шёл без света.
    if (down) { const yaw = v.root!.rotation.y + turn, s = Math.sin(yaw), c = Math.cos(yaw); const q = e.frame ? 0 : smooth(16, 100, v.d2); l.pos.set(v.x + s * 1.8 - c * 0.5, v.y + 0.55 + q, v.z + c * 1.8 + s * 0.5); l.dir.set(v.x, v.y + 0.2, v.z).sub(l.pos).normalize(); l.goal = e.frame ? 7 : 34 + q * 110; /* с 4–10 м свет выше и ярче: туман съедает тело раньше, чем до него дойдут */ l.update(dt, 5); return; }
    const yaw = e.yaw + turn, c = Math.cos(e.pitch);
    l.pos.set(v.x + v.sx + Math.sin(yaw) * 0.4 - Math.cos(yaw) * 0.2, v.y + 1.25, v.z + v.sz + Math.cos(yaw) * 0.4 + Math.sin(yaw) * 0.2); l.dir.set(Math.sin(yaw) * c, Math.sin(e.pitch), Math.cos(yaw) * c); l.goal = light ? 26 * this.beamK : 0; l.update(dt, 22);
  }
  /** Рядом ель, которую ещё пилят: в руках у обоих одна пила, чья бы она ни была. */
  private saws(v: Seen): boolean { const l = this.list; for (let i = 0; i < l.length; i++) { const q = l[i]!; if (q.name === 'fallen_tree') return q.e.hp > 0 && !this.has('saw') && Math.hypot(q.x - v.x, q.z - v.z) < 4; } return false; }
  /** Плафон ярче или слабее обычного: ночное событие и связка (nightfx.ts, duets.ts). */ readonly lampKs: ((v: Seen) => number)[] = [];
  private fixture(v: Seen, dt: number): void {
    const l = v.lamp!, e = v.e; if (!l.parent && e.frame) { l.parent = this.roll.groups[e.frame]; l.glow = this.engine.glow(v.name === 'firebox' ? 'fire' : `blink${e.frame}`); l.baked = true; }
    if (v.name === 'firebox') { l.pos.set(e.x, e.y - 0.1, e.z - 0.45); l.goal = e.value > 0 ? 0.6 + e.value * 0.03 : 0; l.update(dt, 4); return; }
    const sw = this.roll.jerk.swing(e.frame); l.pos.set(e.x, e.y - 0.18, e.z - sw * 0.3); // плафон в модели стоит, качается его свет
    let k = (e.state & 1) !== 0 && (e.state & 4) === 0 ? 1 : 0;
    if (k && (e.state & 32) !== 0) { const t = v.age * 13 + v.id; k = Math.sin(t) + Math.sin(t * 2.7) > 0.4 ? 0.15 : 0.9; }
    for (let i = 0; i < this.lampKs.length; i++) k *= this.lampKs[i]!(v); l.goal = k * 4 * (1 - 0.4 * Math.max(0, sw)); l.update(dt, 22); this.roll.lamp(e.frame, v.lampNo, l.intensity / 4); if (e.frame === 2 && v.lampNo === 0) this.sconce(l.intensity / 4, dt);
  }
  /** Бра у стола: запасную лампу поставили — горит до конца главы, гаснет и мигает вместе с ближним плафоном. */
  private spare: Lamp | null = null; private bulb: Mesh | null = null;
  private sconce(k: number, dt: number): void {
    const s = this.net.state, lit = s.chapter === 3 && s.quests.some((q) => q.id === 'ch3.sit' || q.id === 'ch3.leave'); /* сделанные задания сервер не шлёт */ if (!lit && !this.spare) return;
    if (!this.spare) { const g = this.roll.groups[2]!; this.spare = new Lamp(this.engine); Object.assign(this.spare, { color: 0xffb469, range: 3, parent: g }); this.spare.pos.set(SCONCE[0] + 0.05, SCONCE[1] + 0.1, SCONCE[2]);
      // светится сам плафон, как у соседних бра: та же форма, что в модели (assets/models/src/wagon/car.py, sconce), на волос шире
      const cup = new LatheGeometry([[0.022, 0.004], [0.036, 0.018], [0.045, 0.042], [0.047, 0.066], [0.052, 0.088], [0.064, 0.106], [0.068, 0.114], [0.058, 0.106], [0.046, 0.088], [0.04, 0.066], [0.038, 0.042], [0.028, 0.018]].map(([x, y]) => new Vector2(x, y)), 14);
      const p = cup.attributes.position!, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const w = 1.25 - Math.abs(p.getY(i) - 0.055) * 6; c.set([1.5 * w, 1.08 * w, 0.58 * w], i * 3); } cup.setAttribute('color', new Float32BufferAttribute(c, 3));
      this.bulb = new Mesh(cup, new MeshBasicMaterial({ vertexColors: true })); this.bulb.position.set(SCONCE[0], SCONCE[1] - 0.06, SCONCE[2]); this.bulb.name = 'лампа бра'; g.add(this.bulb); }
    this.spare.goal = lit ? k * 1.4 : 0; this.spare.update(dt, 22); this.bulb!.visible = lit && k > 0.1;
  }
}
