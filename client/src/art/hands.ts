/** Руки от первого лица. Клипы модели hands: «<вещь>_<состояние>», нет такого — «<вещь>_idle», потом «<состояние>», потом «idle». Вещь висит на socket_r. */
import { AnimationMixer, CylinderGeometry, Euler, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, Quaternion, Vector3, type AnimationAction, type AnimationClip, type MeshStandardMaterial as Std, type Object3D } from 'three';
import { Anim, AnimNames } from '../net/proto.gen.ts';
import { model, type ModelInfo } from './assets.ts';
import { course, DRESS, drive, GIFTS, glowing, Sleeve, type Way } from './gifts.ts';
import { near } from './near.ts';
import type { HandsView } from './types.ts';

/** За что держатся руки на подъёме: перекладины лестницы едут вниз в такт клипу climb, поручни стоят в кулаках клипа board. Свои, а не вагонные: те под этим углом не видны. */
const IRON = new MeshStandardMaterial({ name: 'iron', color: 0x4b4640, roughness: 0.55, metalness: 0.5 }), STEP = 0.2177;
class Rails {
  readonly root = new Group(); private readonly steps = new Group(); private readonly posts = new Group();
  constructor() {
    const bar = (g: CylinderGeometry, to: Group, x: number, y: number, flat: boolean): void => { const m = new Mesh(g, IRON); m.position.set(x, y, 0); if (flat) m.rotation.z = Math.PI / 2; m.castShadow = false; m.frustumCulled = false; to.add(m); };
    const step = new CylinderGeometry(0.0125, 0.0125, 0.46, 10), post = new CylinderGeometry(0.0165, 0.0165, 1.5, 12);
    for (let i = -3; i < 4; i++) bar(step, this.steps, 0, i * STEP, true); for (const x of [-0.23, 0.23]) bar(post, this.steps, x, 0, false); for (const x of [-0.165, 0.165]) bar(post, this.posts, x, 0, false);
    this.root.add(this.steps, this.posts); this.root.visible = false; near(this.root);
  }
  /** clip — что играют руки, t — его время, с. */
  update(clip: string, t: number): void {
    const up = clip === 'climb', on = up || clip === 'board'; this.root.visible = on; if (!on) return; this.steps.visible = up; this.posts.visible = !up;
    if (up) { const k = t / 1.1 * 2; for (let i = 0; i < 7; i++) this.steps.children[i]!.position.y = 0.055 + (i - 3 - (k - Math.floor(k))) * STEP; this.root.position.set(0, 0, -0.43); this.root.rotation.set(0, 0, 0); }
    else { const a = Math.min(1, t / 0.12), b = Math.max(0, Math.min(1, (t - 0.44) / 0.14)); this.root.position.set(0, -1.1 * (1 - a * (2 - a)) - 1.1 * b * b, -0.4916); this.root.rotation.set(-0.236, 0, 0); }
  }
}

/** Полено под пилой и гвоздь в щепоти: лежат в осях рук и ходят по часам клипа, поэтому пила входит в дерево, а молоток бьёт по шляпке. Числа те же, что в clips.py. */
const STEEL = new MeshStandardMaterial({ name: 'nail', color: 0xa39c90, roughness: 0.42, metalness: 0.35 }), LEAN = new Vector3(0.40, 0.20, 0.89).normalize();
class Work {
  readonly root = new Group(); private readonly nail = new Group(); private readonly log = new Group();
  constructor(wood: Object3D) {
    const pin = new Mesh(new CylinderGeometry(0.0034, 0.0018, 0.09, 7), STEEL), head = new Mesh(new CylinderGeometry(0.0068, 0.0068, 0.0032, 12), STEEL); pin.position.y = -0.0425; for (const m of [pin, head]) { m.castShadow = false; m.frustumCulled = false; this.nail.add(m); }
    this.nail.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), LEAN); near(this.nail); // шляпкой к глазам и чуть вбок, иначе стержня не видно
    // Взгляд вниз на 50°: полено лежит от себя, верх к потолку вагона.
    wood.position.y = -0.043; this.log.rotation.set(0.8763, 0, 0); const turn = new Group(); turn.rotation.y = Math.PI / 2 + 0.06; turn.add(wood); this.log.add(turn); this.root.add(this.nail, this.log); this.root.visible = false;
  }
  update(clip: string, t: number): void {
    const saw = clip === 'saw_build', hit = clip === 'hammer_build'; this.root.visible = saw || hit; this.nail.visible = hit; this.log.visible = saw && t < 1.18; if (hit) this.nail.position.set(0.030, 0.030, -0.640).addScaledVector(LEAN, t > 0.65 ? 0.024 : 0.046);
    else if (saw) { const k = Math.min(1, t / 0.18), u = 1 - k * (2 - k); this.log.position.set(-0.08 * u, -0.0836 - 0.40 * u, -0.6946 + 0.10 * u); }
  }
}

/** Железо, которое появляется в руках само: перекладины и гвоздь. Для прогрева, чтобы первый гвоздь не собирал шейдер в кадре. */
export const iron = (): Object3D => { const g = new Group(), b = new CylinderGeometry(0.01, 0.01, 0.02, 5); g.name = 'iron'; g.add(new Mesh(b, IRON), new Mesh(b, STEEL)); near(g); return g; };

const ONCE = new Set(['board', 'attack', 'chop', 'hit', 'throw', 'gather', 'pull', 'stoke', 'shoot', 'dodge']);
/** Своего клипа нет: держим, как похожую вещь. */ const LIKE: Record<string, string> = { nailgun: 'hammer' };
const Q = new Quaternion(), E = new Euler();
/** Держим левой: вещь для ответа поднимает правая, иначе левая. */
const LEFTY = new Set(['flashlight', 'lantern', 'ticket_left']);
/** Клипы способностей (hands-gifts.glb): у них есть ходы крышки, рычага, стрелки и сила жара. */
interface Gifts { clips: AnimationClip[]; info: ModelInfo & { parts?: Record<string, Record<string, [number, number][]>>; hold?: Record<string, Record<'l' | 'r', { grip: number[]; b: Record<string, number[]> }>>; mv?: Record<string, Record<string, Way>> } }
export class Hands implements HandsView {
  private gifts: Gifts | null = null; private who = 0; private sleeve: Sleeve | null = null; private body: Object3D | null = null; /** Вещь попутчика у пояса, пока ждёт ответа. */ private belt: Object3D | null = null; private wait = 0; private waiting = false; private clock = 0; private glow: Std[] = []; private lamp: Object3D | null = null; private bound = false; private tie = 0; private readonly spot = new Vector3();
  readonly root = new Group(); ready = false;
  private mixer: AnimationMixer | null = null; private readonly acts = new Map<string, AnimationAction>(); private cur: AnimationAction | null = null; private socket: Object3D | null = null;
  private item: string | null = null; private held: Object3D | null = null; private log: Object3D | null = null; private rails: Rails | null = null; private work: Work | null = null; private clip = ''; private anim = 0; private speed = 0; private gone = false;
  constructor(private readonly items: (id: string) => Object3D, private readonly tint?: Record<string, number>) {
    void model('hands').then((m) => {
      if (!m || this.gone) return; const o = m.root; o.traverse((n) => { n.castShadow = false; n.frustumCulled = false; if (n.name === 'socket_r') this.socket = n; });
      near(o, tint); this.mixer = new AnimationMixer(o); for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c));
      this.mixer.addEventListener('finished', () => { this.anim = 0; this.play(); });
      this.root.add(o); this.body = o; this.ready = true; if (this.who) { const w = this.who; this.who = 0; this.hero(w); } for (const n of ['wood', 'saw', 'hammer']) items(n); // инструмент берут на ходу: пусть уже лежит в памяти
      const i = this.item; this.item = null; this.setItem(i); this.play();
    });
  }
  /** Рукава, кисти и вещь персонажа. 0 — прежние руки. */
  hero(who: number): void {
    if (who === this.who) return; this.who = who; this.belt?.removeFromParent(); this.belt = null; this.sleeve = null; if (!this.body || !this.mixer) return;
    const d = DRESS[who]; if (!d) { near(this.body, this.tint ?? { jacket: 0xffffff }); return; }
    this.sleeve = new Sleeve(d, this.tint?.jacket ?? 0x8a8a8a); near(this.body, this.sleeve.tint); this.sleeve.wear(this.body); // цвет места уходит на нашивку
    this.belt = this.items(GIFTS[who]!); this.belt.visible = false; this.give(); this.root.add(this.belt); // заодно вещь уже в памяти: нажатие ничего не ждёт
    if (!this.gifts) void model('hands-gifts').then((m) => { if (!m || this.gone || !this.mixer) return; this.gifts = m as Gifts; for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c)); });
  }
  /** Клип способности с начала. Вещь уже в руке: её ставит setItem. */
  ability(who: number, kind: number): void { const n = `${GIFTS[who]}_use`, k = kind ? `${n}${kind + 1}` : n; this.anim = 0; this.start(this.acts.has(k) ? k : n, true, true); }
  /** Сколько идёт клип и когда щелчок, с. null — клипы ещё едут. */
  timing(who: number, kind: number): { dur: number; hit: number } | null { const c = this.gifts?.info.clips as Record<string, { dur: number; hit?: number }> | undefined, n = `${GIFTS[who]}_use`, k = (kind && c?.[`${n}${kind + 1}`]) || c?.[n]; return k ? { dur: k.dur, hit: k.hit ?? 0 } : null; }
  answer(on: boolean): void { this.waiting = on; } private side: 'l' | 'r' = 'l'; private offered = false; private readonly seat = new Vector3(); private readonly free: { o: Object3D; q: Quaternion; p: Vector3; b: number[] }[] = [];
  /** Кости свободной руки поверх клипа. Клип пишет в кость, только когда значение изменилось, поэтому чистую позу возвращаем сами. */
  private give(): void { if (this.offered) { this.offered = false; for (const f of this.free) { f.o.quaternion.copy(f.q); f.o.position.copy(f.p); } } }
  private offer(b: Object3D, w: number): void {
    const id = GIFTS[this.who]!, all = this.gifts?.info.hold?.[id], body = this.body; if (!all || !body || w < 0.02) { b.visible = false; return; }
    const rig = this.root.parent; if (rig) { if (b.visible) this.seat.lerp(rig.position, 0.06); else this.seat.copy(rig.position); } // топор сидит ниже фонаря, а вещь для ответа — на одном месте; качание шага остаётся
    if (!b.visible) { this.side = !this.item || LEFTY.has(this.item) ? 'r' : 'l'; this.free.length = 0; const h = all[this.side].b; for (const n in h) { const o = body.getObjectByName(n); if (o) this.free.push({ o, q: new Quaternion(), p: new Vector3(), b: h[n]! }); } (body.getObjectByName('root') ?? this.root).add(b); b.visible = true; const tape = b.getObjectByName('mv.tape'); if (tape) tape.scale.z = 0.4; }
    const g = all[this.side].grip, c = this.clock, k = Math.max(0, Math.sin(c * 4.4)) ** 3, grip = body.getObjectByName('grip'); if (!grip) return;
    b.quaternion.fromArray(g).multiply(Q.setFromEuler(E.set(Math.sin(c * 47) * 0.02 * k, 0, Math.sin(c * 53) * 0.035 * k + Math.sin(c * 2.2) * 0.02))); b.position.fromArray(g, 4).sub(this.seat); b.position.x += Math.sin(c * 47) * 0.0011 * k; b.position.y += Math.sin(c * 61) * 0.0013 * k - 0.32 * (1 - w) * (1 - w);
    Q.copy(grip.quaternion).invert(); this.offered = true;
    for (const f of this.free) { f.q.copy(f.o.quaternion); f.p.copy(f.o.position); f.o.quaternion.fromArray(f.b); if (f.b.length > 4) { f.o.position.fromArray(f.b, 4).applyQuaternion(b.quaternion).add(b.position).sub(grip.position).applyQuaternion(Q); f.o.quaternion.premultiply(b.quaternion).premultiply(Q); } }
  }
  /** Бинт на левом запястье: держится, пока идёт лечение. */
  wrap(on: boolean): void { this.bound = on; }
  /** Точка света или звука на вещи, в мире. */
  tip(out: Vector3): boolean { const h = this.held?.name === GIFTS[this.who] ? this.held : this.wait > 0.5 ? this.belt : null; if (!this.who || !h?.children.length) return false; h.localToWorld(out.set(0, 0.012, 0)); return true; }
  setItem(item: string | null): void {
    if (item === this.item) return; this.item = item; this.held?.removeFromParent(); this.held = null; if (!this.mixer) return;
    if (item) { const h = this.held = this.items(item); (this.socket ?? this.root).add(h); } this.play();
  }
  setState(anim: number, speed: number): void { this.anim = anim & 127; this.speed = speed; this.play(true); }
  /** Рука под кадром: прошлая поза пропадает сразу, иначе она ещё 0,2 с подмешивается к новой. */
  cut(): void { const c = this.cur; if (!c) return; for (const a of this.acts.values()) if (a !== c) a.stop(); c.stopFading(); c.setEffectiveWeight(1); }
  private play(again = false): void {
    if (!this.mixer) return; const s = this.anim === Anim.climb && this.speed === 2 ? 'board' : AnimNames[this.anim] ?? 'idle', i = LIKE[this.item ?? ''] ?? this.item, a = this.acts, n = [`${i}_${s}`, ONCE.has(s) && !i ? s : '', `${i}_idle`, s, 'idle'].find((k) => a.has(k)); if (!n) return; this.clip = n; if (!this.rails && (n === 'climb' || n === 'board')) this.root.add((this.rails = new Rails()).root); if (!this.work && (n === 'saw_build' || n === 'hammer_build')) { const w = this.items('wood'); this.root.add((this.work = new Work(w)).root); this.log = w; }
    this.start(n, n === 'saw_build' || ONCE.has(n.split('_').pop()!), again);
  }
  private start(n: string, once: boolean, again: boolean): void {
    const act = this.acts.get(n); if (!act || (act === this.cur && !(once && again))) return; this.clip = n;
    act.reset(); act.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); act.clampWhenFinished = once; act.timeScale = this.speed < 0 ? -1 : 1; act.play(); // по лестнице вниз руки идут обратно
    if (this.cur && this.cur !== act) this.cur.crossFadeTo(act, once ? 0.07 : 0.2, false); this.cur = act;
  }
  /** Вещь догружается позже рук: без тени и с мягким светом она становится, только когда приехала. */
  update(dt: number): void { this.give(); this.mixer?.update(dt); this.rails?.update(this.clip, this.cur?.time ?? 0); this.work?.update(this.clip, this.cur?.time ?? 0); this.soften(this.held); this.soften(this.log); if (this.who) this.carry(dt); }
  /** Ходы вещи по часам клипа, жар на пальцах и вещь у пояса. */
  private carry(dt: number): void {
    const id = GIFTS[this.who]!, use = this.held?.name === id && this.clip.startsWith(`${id}_`), g = this.gifts?.info, t = this.cur?.time ?? 0, way = use ? g?.parts?.[this.clip] : undefined; this.clock += dt;
    if (use && this.held) drive(this.held, g?.mv?.[id], way, t);
    const tie = way?.wrap ? course(way.wrap, t) : this.bound ? 1 : 0; this.tie += (tie - this.tie) * Math.min(1, dt * (way?.wrap ? 60 : 5)); this.sleeve?.wrap(this.tie);
    // Ответ: свободная рука поднимает вещь к нижнему краю, та подрагивает. Вторая рука держит, что держала.
    const calm = this.waiting && !use && this.anim <= 2; this.wait += ((calm ? 1 : 0) - this.wait) * Math.min(1, dt * 9); const b = this.belt; if (b) { this.soften(b); this.offer(b, this.wait); }
    const lit = way?.glow ? course(way.glow, t) : 0.12; if (use && this.held !== this.lamp && this.held?.userData.soft) { this.lamp = this.held; this.glow = glowing(this.held!); } if (use) for (const m of this.glow) m.emissiveIntensity = 0.5 + 2.6 * lit;
    const s = this.sleeve; if (s) { if (id === 'warmer' && way?.glow && this.held && this.body?.parent) { this.held.localToWorld(this.spot.set(0, 0.024, 0)); this.root.parent?.parent?.worldToLocal(this.spot); s.heat(this.spot.x, this.spot.y, this.spot.z, lit * (1 + 0.10 * Math.sin(this.clock * 31) + 0.07 * Math.sin(this.clock * 47))); } else s.heat(0, 0, 0, 0); }
  }
  private soften(h: Object3D | null): void { if (h?.children.length && !h.userData.soft) { h.userData.soft = true; near(h); h.traverse((o) => { o.castShadow = false; o.frustumCulled = false; }); } }
  dispose(): void { this.gone = true; this.mixer?.stopAllAction(); this.root.removeFromParent(); this.root.clear(); }
}
