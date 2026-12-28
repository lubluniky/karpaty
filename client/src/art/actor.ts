/** Живые: скелет, клипы по именам AnimState, плавные переходы, взгляд, рассыпание, упрощение вдали. */
import { faceTo } from './aim.ts';
import { Given, REACH } from './given.ts';
import { Shield } from './shield.ts';
import { AnimationMixer, Group, LoopOnce, LoopRepeat, Object3D, Quaternion, ShaderChunk, Skeleton, SkinnedMesh, Sphere, Vector3, type AnimationAction, type Bone, type BufferGeometry, type Camera, type Mesh, type MeshStandardMaterial, type Scene, type WebGLRenderer } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { AnimNames } from '../net/proto.gen.ts';
import { model, type Model } from './assets.ts';
import { LAYER_SHADOW, shared } from '../engine/shared.ts';
import { createBeacon } from './beacon.ts';
import { getFx } from './fx/index.ts';
import { Luggage } from './luggage.ts';
import { swap } from './surface.ts';
import type { Lod, MonsterView, PartnerView } from './types.ts';

/** Играются один раз и замирают на последнем кадре; дальше состояние меняет сервер. */
const ONCE = new Set(['attack', 'hit', 'die', 'dodge', 'throw', 'down', 'gather', 'wake', 'shoot']);
/** Нет своего клипа — ближайший по смыслу. */
const NEAR: Record<string, string> = { run: 'walk', gallop: 'run', crawl: 'gallop', climb: 'gallop', hang: 'climb', bang: 'attack', chop: 'attack', stoke: 'chop', pull: 'gather', saw: 'pull', build: 'gather', revive: 'gather', warm: 'crouch', carry: 'walk', flee: 'run', stare: 'idle', peek: 'stare', beckon: 'idle', point: 'idle', sleep: 'sit', wake: 'sit', down: 'die', stunned: 'hit', aim: 'idle', shoot: 'aim', cheer: 'idle', special: 'idle', crouch: 'idle', sit: 'idle' };
/** Сервер шлёт дело, а не чем его делают: «тянет» с пилой в руках — это пилит, «идёт» с поленом — несёт. */
const tool = (n: string, item: string | null, v = 0): string => (item === 'saw' && n === 'pull' ? 'saw' : item === 'wood' && n === 'walk' ? 'carry' : item === 'nailgun' && n === 'attack' ? v > 0.3 ? 'walk' : 'idle' : n);
/** Хват ("grip" в json, считает partner/grip.py): в этих клипах правая рука держит вещь так, как удобно вещи, а не как вышло у клипа. В деле рука снова его. Нет строки — всё решает клип. */
const CALM = new Set(['idle', 'walk', 'run', 'crouch', 'talk']), ARM = ['upperarm_r', 'forearm_r', 'hand_r', 'fingers_r', 'grip_r', 'thumb_r'], LAID = ARM.length * 4;
/** С какой скоростью, м/с, снят шаг, если в json модели не сказано. */
const PACE: Record<string, number> = { walk: 1.4, run: 4.2, gallop: 6.5, crawl: 1.2, carry: 1.2, flee: 5 };
/** Что остаётся голове: глаза берут свою долю, но не больше удобного им угла. Иначе на игрока сбоку смотрят искоса. */
const rest = (a: number, part: number, most: number): number => a - Math.max(-most, Math.min(most, a * part));
const FADE = 0.18, q = new Quaternion(), v = new Vector3(), UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0);

/** Облики: файлы вид-1, вид-2… с "share" в json. В них только сетка, остальное общее с основной моделью. */
const LOOKS: Record<string, number> = { faceless: 4 };
/** Файла модели нет или он не читается: персонажа не видно, глава идёт дальше. Говорим один раз на имя. */
const said = new Set<string>(), lost = (id: string, why: unknown = 'нет файла'): void => { if (said.has(id)) return; said.add(id); console.warn(`модель ${id || 'без имени'} не загрузилась, персонажа не видно:`, why); };
/** Кого собрали заранее, те разобрали облики по кругу: на репетиции (game/cast.ts) видеокарта видит все. Сфера одна на сетку: считать её по костям дорого. */
let born = 0; const round = new WeakMap<BufferGeometry, Sphere>();
/** Клип down кладёт вперёд, таз в LAY метрах от ступней. Тело отъезжает назад, пока падает: место существа — под поясом, там же подсказка, и в узком вагоне лежащий меньше лезет в стену. RISE — за сколько секунд встаёт. */
const LAY = 0.75, RISE = 1.1;
/** Чемодан держат, пока стоят на двух ногах. */
const CARRY = new Set(['idle', 'stare', 'walk', 'peek', 'hit']);
/** На четвереньках и на ногах: из первых во вторые встают клипом rise, а не за один кадр. */
const LOW = new Set(['gallop', 'crawl', 'pound']), FEET = new Set(['idle', 'stare', 'walk', 'peek', 'knock']);
/** Биты State монстра (data/STATE.md): висит на поезде снаружи; на крыше; внутри. */
const HANGS = 8, ROOF = 16, INSIDE = 32;
/** Висит на поезде или стоит на подножке: отсюда падают. */
const WALL = new Set(['hang', 'bang', 'climb', 'step', 'mount']);
/** Подножка у двери: точка входа на 0,30 м в осях вагона, у окна — от 0,70 (server/internal/rules/train.go). */
const STEP = 0.5;
/** На какой секунде клипа fall ступни встречают землю. */
const LAND = 0.36;
/** Откуда идёт холодный пар, когда безбілетник тает. */
const COLD = ['hips', 'chest', 'forearm_l', 'forearm_r', 'calf_l', 'calf_r', 'neck'];
const ramp = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Камера вплотную: от NIGH метров до оси тела фигура редеет сеткой, ближе WITHIN её нет, иначе видно полую оболочку. Тень рисует другой материал, она остаётся. Чужим границы теснее (0,29 и 0,18): в ударе голова безбилетника в 0,32 м от глаз, и пропасть в этот миг он не должен. */
const NIGH = 0.48, WITHIN = 0.3, A = new Vector3(), B = new Vector3(), C = new Vector3();
/** Клип в смеси: from — вес в начале перехода. */
interface Live { act: AnimationAction; from: number }
interface Moving { [clip: string]: number }
interface Look { lods: Object3D[][]; scale: number; pace: Moving; /** своя сетка облика; у основного она уже в теле */ on: Group | null }
/** Поза по битам State, когда слов Anim мало. clip null — решает anim; gaze — можно ли смотреть на того, кого дал look. Готовые константы, без мусора. */
/** next — во что переходит разовый клип, когда доиграл: снял фуражку и дальше стоит без неё. */
export interface Pose {
  clip: string | null; gaze: boolean; next?: string;
  /** Клип шага в этой позе: сервер прислал Anim walk. Нет такого в модели — остаётся clip. */
  walk?: string;
  /** Сколько секунд переходить в эту позу; нет — как у всех. */
  fade?: number;
  /** Разовая связка по прежнему клипу: { sit: 'getup' } — из сидячей позы сперва встать, а дальше то, чего просит эта поза. Новое слово Anim связку прерывает. next тут мало: он не знает, откуда пришли, и не пустит шаг. */
  via?: Readonly<Record<string, string>>;
  /** Взгляд и есть событие: голова доворачивается ровно на цель от того места, где она в клипе. Без этого вблизи промах до 37°: угол считается от корня фигуры, а в клипе голова вынесена и завалена. */
  sure?: true;
  /** Живой человек, а не страж: голова поворачивается мягко и не дальше 60°. */
  calm?: true;
  /** Доля взгляда, которую берут одни глаза (0…1): они приходят первыми, держат цель, пока голова качается, веки идут следом. */
  eyes?: number;
}
export type Words = (state: number, value: number) => Pose;
export class Actor implements MonsterView, PartnerView {
  readonly root = new Group();
  /** Пока модель едет, на этом месте ничего: создавать лучше после preloadArt. */
  ready = false;
  /** Огонь в руке (info.light): свет к нему вешает игра, маяк издалека уже висит. */
  lamp: { bone: Object3D; offset: readonly [number, number, number]; color: string } | null = null;
  private mixer: AnimationMixer | null = null; private readonly acts = new Map<string, AnimationAction>(); private cur: AnimationAction | null = null; private name = '';
  private want = 0; private seq = -1; private speed = 0; private skip = 0; private owed = 0; private lods: Object3D[][] = []; private lod: Lod = 0; private gone = false;
  private head: Object3D | null = null; private readonly clean = new Map<Object3D, Quaternion>(); private readonly bones = new Map<string, Object3D>(); private readonly gaze = new Vector3(); private hasGaze = false; private yaw = 0; private pitch = 0; private readonly fix = new Quaternion(); private tilt = 0;
  private eyes: { l?: Object3D; r?: Object3D; ll?: Object3D; lr?: Object3D; shut: number } = { shut: 0 }; private blink = 2; private dart = 0; private ex = 0; private ey = 0;
  private readonly dissolve = { value: 0 }; private pace: Moving = PACE; /** "fade" в json: за сколько секунд один клип сменяет другой. */ private ease = FADE; private solo: ReadonlySet<string> = ONCE; private pose: Pose | null = null; /** Клип-переход между позами, пока играет. */ private link: string | null = null; private ax = 0; private ay = 0; private tall = 1.6; protected held: Object3D | null = null; private readonly mine: MeshStandardMaterial[] = [];
  /** Что в руке: от этого зависит, каким клипом делать то же дело. */ private item: string | null = null; private grips: Record<string, number[]> = {}; private grip: number[] | undefined; private raised: number[] | undefined; private low: number[] | undefined; private toward: number[] | undefined; private gripped = 0; private moved = 1; private readonly arm: Object3D[] = []; private readonly fist = ARM.map(() => new Quaternion()); private readonly from = ARM.map(() => new Quaternion()); /** Сколько ещё вставать, с. */ private rise = 0; private settled = false;
  protected body: Group | null = null; private readonly looks: (Look | null)[] = []; private look0 = born++; private shown = -1; private bag: Luggage | null = null; private cased = false;
  private live: Live[] = []; private mixed = 0; private mix = 0; private was = ''; private after = ''; private place = -1; private perch = 0; private melts = false; private melt = 0; private mist = 0; private size = 1; private solid = true; private near = true;
  /** 1 — фигура целая, 0 — камера внутри неё. */ private readonly whole = { value: 1 }; private seen = -1;
  /** Где стоял в прошлый раз: в осях родителя и в настоящих координатах. slip — на сколько тело ещё отстаёт от места, которое сервер уже сменил. */
  private home: Object3D | null = null; private readonly spot = new Vector3(); private readonly real = new Vector3(); private readonly slip = new Vector3(); private left = 0; private fell = 0; private loose = 0; private stick = 0; private drop = false;
  /** Сколько ещё доигрывать удар или срыв, что бы ни прислал сервер. */ private hold = 0;
  private readonly id: string;
  /** id — имя модели, а у Мавки сразу сама модель: своя сетка с картами напарника. */
  constructor(id: string | Promise<Model | null>, private readonly items?: (id: string) => Object3D, private readonly tint?: Record<string, number>, private readonly words?: Words) { this.id = typeof id === 'string' ? id : ''; this.root.castShadow = true; if (words) this.mark = (state, value) => { this.pick(words(state, value)); }; else if (LOOKS[this.id]) this.mark = (state) => { this.place = state; }; void (typeof id === 'string' ? model(id) : id).catch((e: unknown) => { lost(this.id, e); return null; }).then((m) => { if (!m) lost(this.id); else if (!this.gone) this.dress(m); }); }

  /** Вещь попутчика: на поясе и в руке. До загрузки модели помним, кто это. */ protected given: Given | null = null; private who = 0;
  hero(who: number): void { this.who = who; this.given?.hero(who); }
  ability(who: number, kind: number): boolean { this.who = who; return this.given?.ability(who, kind) ?? false; }
  answer(on: boolean): void { this.given?.answer(on); }
  wrap(on: boolean): void { this.given?.wrap(on); }
  /** Свой материал живого поверх общего. Мавка отвечает своим. */
  protected skin(src: MeshStandardMaterial, shade: boolean): MeshStandardMaterial { return src.alphaTest > 0 ? src.clone() : dissolving(src, this.dissolve, shade); }
  protected dress(m: Model): void {
    const o = clone(m.root) as Group; this.melts = !!m.info.melt; this.ease = Number(m.info.fade ?? FADE); this.pace = { ...PACE, ...(m.info.pace as Moving | undefined) }; const seen = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    // Разовый клип у каждой модели свой: у безбилетника stare по кругу, у Стрілочника он поднимает фонарь один раз и держит.
    const once = Object.entries((m.info.clips ?? {}) as Record<string, { loop?: boolean }>).filter(([, c]) => c.loop === false); if (once.length) this.solo = new Set([...ONCE, ...once.map(([n]) => n)]); if (this.words && typeof m.info.height === 'number') this.tall = m.info.height * 0.86;
    o.traverse((n) => {
      if ((n as { isBone?: boolean }).isBone || /^socket/.test(n.name)) this.bones.set(n.name, n);
      const s = n as SkinnedMesh; if (!(n as Mesh).isMesh) return;
      const k = /lod(\d)/.exec(n.name)?.[1] ?? /lod(\d)/.exec(n.parent?.name ?? '')?.[1]; (this.lods[Number(k ?? 0)] ??= []).push(n); n.userData.cast = n.castShadow;
      s.frustumCulled = true; const src = s.material as MeshStandardMaterial; let c = seen.get(src); if (!c) { seen.set(src, c = closing(this.skin(src, !!m.info.shade), this.whole)); const t = src.name === 'jacket' && m.info.clips_from ? undefined /* у попутчика куртка своя, цвет места только на нашивке */ : this.tint?.[src.name]; if (t !== undefined) c.color.set(t); this.mine.push(c); } s.material = c; n.onBeforeRender = this.vanish;
    });
    // Поза уходит далеко от покоя (прыжок, стена), поэтому коробка с запасом. Кости должны стоять на местах, иначе шар уедет и живой пропадёт из кадра.
    o.updateMatrixWorld(true); o.traverse((n) => { const s = n as SkinnedMesh; if (s.isSkinnedMesh) { s.computeBoundingSphere(); if (s.boundingSphere) s.boundingSphere.radius *= 1.5; } });
    const b = this.bones, f = m.info.face as { blink?: number } | undefined; this.eyes = { l: b.get('eye_l'), r: b.get('eye_r'), ll: b.get('lid_l'), lr: b.get('lid_r'), shut: f?.blink ?? 0 };
    const li = m.info.light as { bone: string; offset: [number, number, number]; color: string } | undefined, lb = li && b.get(li.bone); if (li && lb) { this.lamp = { bone: lb, offset: li.offset, color: li.color }; createBeacon(lb, li.offset, li.color); }
    this.head = b.get('head') ?? null; for (const n of this.words ? ['chest', 'neck', 'head', 'eye_l', 'eye_r', 'lid_l', 'lid_r'] : ['head', 'eye_l', 'eye_r', 'lid_l', 'lid_r']) { const x = b.get(n); if (x) this.clean.set(x, x.quaternion.clone()); }
    if (this.items && m.info.grip) { this.grips = m.info.grip as Record<string, number[]>; for (const n of ARM) { const x = b.get(n)!; this.arm.push(x); this.clean.set(x, x.quaternion.clone()); } }
    if (this.items && b.get('hand_l')) { for (const n of REACH) { const x = b.get(n); if (x && !this.clean.has(x)) this.clean.set(x, x.quaternion.clone()); } this.given = new Given(b, o, /(-f|medic|attendant|traveller)$/.test(String(m.info.clips_from ?? m.info.id)) ? 'f' : 'm', Number(m.info.height ?? 1.75), this.items); if (this.who) this.given.hero(this.who); }
    if (this.melts && (this.shield = Shield.of(b, o))) for (const n of ['upperarm_l', 'forearm_l']) { const x = b.get(n)!; if (!this.clean.has(x)) this.clean.set(x, x.quaternion.clone()); }
    this.mixer = new AnimationMixer(o);
    for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c));
    this.level(); this.root.add(o); this.ready = true; const w = this.want; this.want = -1; this.setState(w, this.speed); if (this.settled) this.settle(); if (this.held) this.hang(this.held);
    this.body = o; const n = LOOKS[this.id]; if (!n) return; this.looks[0] = { lods: this.lods, scale: 1, pace: this.pace, on: null }; this.shown = 0; this.wear();
    for (let i = 1; i < n; i++) void model(`${this.id}-${i}`).then((l) => { if (!l || this.gone) return; this.looks[i] = this.fit(l); this.wear(); });
  }
  /** Облик по номеру существа: у обоих игроков одно и то же. Можно звать до загрузки и на каждом появлении из пула. */
  setLook(id: number): void { this.look0 = Math.abs(Math.trunc(id)); this.wear(); }
  private wear(): void {
    const n = this.look0 % (LOOKS[this.id] ?? 1), l = this.looks[n], b = this.body; if (!b || !l || n === this.shown) return; const old = this.looks[this.shown]; this.shown = n;
    for (const a of this.lods) for (const o of a) o.visible = false; old?.on?.removeFromParent(); if (l.on) b.add(l.on);
    this.lods = l.lods; this.pace = l.pace; b.scale.setScalar(this.size = l.scale); this.fade();
    this.level();
  }
  /** Тень рисует следующий уровень, втрое легче: на костях он тот же, и на стене разницы не видно. root.castShadow = false (traverse его тоже достаёт) — тени нет совсем. Безбилетник в дальней ступени её не бросает: у деревьев она кончается там же, а каждая тень — лишний вызов. */
  private level(): void {
    const last = this.lods.length - 1, see = Math.min(this.lod, last), shade = Math.min(see + 1, last), dark = this.root.castShadow && this.solid && !(this.lod === 2 && LOOKS[this.id]);
    this.lods.forEach((a, i) => { for (const o of a) { o.visible = i === see || i === shade; o.castShadow = i === shade && dark && o.userData.cast === true; o.layers.set(i === see ? 0 : LAYER_SHADOW); } });
  }
  /** Чемодан в правой руке, пока стоит бит monCase. Бит погас — чемодан падает и лежит, пока жив хозяин; рассыпается вместе с ним. */
  setCase(on: boolean): void { if (on === this.cased) return; this.cased = on; if (!on) this.bag?.fall(this.root, this.look0); this.show(); }
  private show(): void { if (this.bag) this.bag.hand.visible = this.cased && CARRY.has(this.name); }
  /** Надеть чужую сетку на свои кости и свой материал. */
  private fit(m: Model): Look {
    const lods: Object3D[][] = [], bones = new Map<Skeleton, Skeleton>(), mat = this.mine[0]!, on = new Group();
    m.root.traverse((n) => {
      const s = n as SkinnedMesh; if (!s.isSkinnedMesh) return; let k = bones.get(s.skeleton);
      if (!k) bones.set(s.skeleton, k = new Skeleton(s.skeleton.bones.map((b) => this.bones.get(b.name) as Bone), s.skeleton.boneInverses));
      let r = round.get(s.geometry); if (!r) { m.root.updateMatrixWorld(true); s.computeBoundingSphere(); round.set(s.geometry, r = s.boundingSphere!.clone()); r.radius *= 1.5; }
      const o = new SkinnedMesh(s.geometry, mat); o.name = s.name; o.onBeforeRender = this.vanish; o.visible = false; o.castShadow = o.receiveShadow = o.userData.cast = true; o.bind(k, s.bindMatrix); o.boundingSphere = r.clone(); on.add(o);
      const at = /lod(\d)/.exec(n.name)?.[1] ?? /lod(\d)/.exec(n.parent?.name ?? '')?.[1]; if (at) (lods[Number(at)] ??= []).push(o); else { this.body!.add(o); o.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2) /* тело с вытянутой рукой, метры: своя сфера сетки в сжатых единицах, и сбоку чемодан гас */; this.bag = new Luggage(o, this.bones.get('hand_r')!); this.show(); }
    });
    return { lods, scale: Number(m.info.size ?? 1), pace: { ...PACE, ...(m.info.pace as Moving | undefined) }, on };
  }
  setState(anim: number, speed: number): void {
    this.speed = speed; const a = anim & 127; if (anim === this.seq && a === this.want) return; this.seq = anim; if (a !== this.want) this.link = null; this.want = a; if (!this.mixer || (this.hold > 0 && AnimNames[a] !== 'die')) return;
    let n: string | undefined = this.link ?? (this.over ? this.pose?.next : null) ?? (AnimNames[a] === 'walk' && this.pose?.walk && this.acts.has(this.pose.walk) ? this.pose.walk : this.pose?.clip) ?? this.where(tool(AnimNames[a] ?? 'idle', this.item, speed)); for (let i = 0; i < 6 && n && !this.acts.has(n); i++) n = NEAR[n]; n ??= 'idle';
    // Встаёт с земли: тот же клип назад, и только потом то, чего просят. Упал снова, не успев встать, — ложится с того же места.
    if (this.rise > 0) { if (n === 'down') this.rise = 0; return; }
    if (this.name === 'down' && this.cur && n !== 'down') { this.rise = RISE; const c = this.cur; c.time = c.getClip().duration; c.paused = false; c.enabled = true; return; }
    const low = LOW.has(this.was); if (this.melts && n === 'hit' && (this.name === 'hit' || this.name === 'fall')) return;      // вздрогнул раньше, по убыли здоровья
    if (this.name === 'rise' && FEET.has(n)) { this.after = n; return; }
    if (low && FEET.has(n) && this.acts.has('rise')) { this.after = n; this.play('rise', 0.1); return; }
    this.play(n, this.pose?.fade ?? (this.solo.has(n) ? low || this.was === 'rise' ? 0.22 : 0.08 : this.ease));
    if (n === 'die' && (low || WALL.has(this.was)) && this.cur) this.cur.time = 0.36;      // убит на четвереньках: сразу оседает, а не встаёт, чтобы упасть
  }
  /** Одни и те же hang, bang и peek сервер зовёт за окном, у двери вагона и на крыше. По биту места берём позу, которая там возможна. */
  private where(n: string): string {
    if (!this.melts || this.place < 0 || !this.acts.has('knock')) return n;
    // Был на поезде снаружи, а теперь ни снаружи, ни внутри: сорвался. Сервер после удара сразу шлёт flee, поэтому смотрим на место, а не на слово.
    if (n !== 'die' && (this.place & (HANGS | ROOF | INSIDE)) === 0 && this.high() && this.acts.has('fall')) return 'fall'; if (n === 'flee') return 'gallop';
    if ((this.place & HANGS) !== 0) return this.root.position.y > STEP || !this.acts.has('step') ? n : n === 'hang' || n === 'bang' ? 'step' : n === 'crawl' ? 'mount' : n;
    return n === 'hang' ? 'idle' : n === 'bang' ? (this.place & ROOF) !== 0 ? 'pound' : 'knock' : n === 'peek' && (this.place & INSIDE) !== 0 ? 'walk' : n;
  }
  /** Ударили: здоровья стало меньше. Сервер на такт спустя уже зовёт его бежать, поэтому вздрагивает здесь. */
  struck(): void { if (!this.melts || !this.mixer || this.name === 'die' || (this.name === 'fall' && this.hold > 0) || this.high()) return; this.play('hit', LOW.has(this.name) ? 0.16 : 0.05); this.hold = 0.42; }
  private high(): boolean { return WALL.has(this.was) || (this.perch & ROOF) !== 0; }
  /** Сервер переставляет разом или за два такта: с подножки на землю, с порога в вагон. Тело доезжает само: вниз падает, как падают, внутрь дотягивается за время перехода клипа. */
  private follow(dt: number): void {
    const r = this.root, p = r.parent, b = this.body, o = this.slip; if (!p || !b) return; r.updateWorldMatrix(true, false);
    if (this.home) {
      if (this.home === p) v.copy(this.spot); else p.worldToLocal(v.copy(this.real).sub(shared.uOrigin.value)); v.sub(r.position); const far = v.length();
      if (far < 5 && (far > 0.5 || this.loose > 0)) { o.add(v); if (this.loose <= 0) { this.drop = false; this.left = FADE; } }
    }
    this.home = p; this.spot.copy(r.position); this.real.setFromMatrixPosition(r.matrixWorld).add(shared.uOrigin.value); this.loose -= dt;
    if (this.drop) { if (o.y > 0) this.fell += 9.8 * dt; o.y -= this.fell * dt; const t = o.y > 0 ? (Math.sqrt(this.fell * this.fell + 19.6 * o.y) - this.fell) / 9.8 : 0; if (t > 0) { o.x *= t / (t + dt); o.z *= t / (t + dt); } else if (this.loose <= 0) { o.set(0, 0, 0); this.drop = false; } else o.y = 0; }
    // Слово «иди» приходит раньше нового места. Пока место старое, держим и позу, и тело, иначе ступни уходят под пол.
    else if (this.stick > 0) { this.stick -= dt; if (this.stick <= 0 || o.length() > 0.9) { this.stick = 0; this.loose = this.left = FADE; } }
    else if (this.left > 0) { o.multiplyScalar(Math.max(0, 1 - dt / this.left)); this.left -= dt; } else o.set(0, 0, 0);
    b.position.copy(o).applyAxisAngle(UP, -r.rotation.y);
  }
  /** Веса ведём сами: у crossFadeTo прерванный переход щёлкает, потому что всегда начинается с 0 и 1. */
  private play(n: string, fade: number): void {
    const act = this.acts.get(n) ?? this.acts.values().next().value; if (!act) return; const once = this.solo.has(n); if (act === this.cur && !once) return;
    let own = false; for (const l of this.live) { l.from = l.act.getEffectiveWeight(); if (l.act === act) own = true; } if (!own) this.live.push({ act, from: this.live.length ? 0 : 1 });
    act.reset(); act.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); act.clampWhenFinished = once; act.play(); if (n === 'die') this.hold = 0;      // последний удар: вздрогнул и сразу умирает, второй раз смерть не начинаем
    if (this.melts && (n === 'fall' || (n === 'die' && this.high()))) { this.drop = true; this.fell = this.stick = 0; this.loose = 0.35; if (n === 'fall') this.hold = 1.05; } else if (this.name === 'mount') this.loose = this.stick = 0.35; this.cur = act; this.name = n; this.mixed = 0; this.mix = fade; this.blend(0); this.show();
  }
  private blend(dt: number): void {
    if (this.live.length === 1 && this.mixed > 0) return; this.mixed += dt; const k = this.mix > 0 ? Math.min(1, this.mixed / this.mix) : 1; for (const l of this.live) l.act.setEffectiveWeight(l.act === this.cur ? l.from + (1 - l.from) * k : l.from * (1 - k));
    if (k < 1) return; for (const l of this.live) if (l.act !== this.cur) l.act.stop(); this.live = this.live.filter((l) => l.act === this.cur); this.mixed = 1;
  }
  /** Из запаса на сцену: ни позы, ни подъёма от прошлого раза. */
  fresh(): void { this.shield?.cut(); for (const l of this.live) l.act.stop(); this.live.length = 0; this.cur = null; this.name = this.was = ''; this.want = this.seq = -1; this.rise = 0; this.settled = false; this.given?.stop(); if (this.body) this.body.position.z = 0; }
  /** Разовый клип сразу на последний кадр: вошёл в видимость, а человек уже лежит. */
  settle(): void { this.settled = !this.mixer; if (this.cur && this.solo.has(this.name)) this.cur.time = this.cur.getClip().duration; }
  /** Чужой прикрывает глаза ладонью: рука поверх клипа. */ private shield: Shield | null = null; shade(k: number): void { if (this.shield) this.shield.goal = k; } /** Прижать ладонь к стеклу: точка в осях сцены; null — опустить руку. */ press(at: Vector3 | null): void { const s = this.shield; if (s) { s.to = at; s.goal = at ? 1 : 0; } }
  /** State и Value существа. Есть только у тех, у кого есть words: по нему игра отличает, чей взгляд ведёт сервер. */
  readonly mark?: (state: number, value: number) => void;
  private over = false;
  private pick(w: Pose): void { const old = this.pose; if (w === old) return; this.pose = w; if (!w.gaze) this.hasGaze = false; if (w.clip === (old?.clip ?? null)) return; const by = old && w.via?.[old.clip ?? '']; this.link = by && this.acts.has(by) ? by : null; this.over = false; this.seq = -1; this.setState(this.want, this.speed); }
  update(dt: number, lod: Lod): void {
    if (!this.mixer) return;
    if (lod !== this.lod) { this.lod = lod; this.level(); } if (this.held) this.held.visible = this.whole.value > 0.4;
    // Вдали хватает 20 и 12 кадров движения в секунду.
    if (this.melt === 0) this.near = lod === 0; this.owed += dt; if (this.skip-- > 0) return; this.skip = lod === 0 ? 0 : lod === 1 ? 2 : 4; const d = this.owed; this.owed = 0;
    if (this.link && this.name === this.link && this.cur?.paused) { this.link = null; this.seq = -1; this.setState(this.want, this.speed); }
    if (this.pose?.next && !this.over && this.name === this.pose.clip && this.cur?.paused) { this.over = true; this.seq = -1; this.setState(this.want, this.speed); }
    if (this.name === 'rise' && this.cur && this.cur.time > 0.62) this.play(this.after, 0.2); if (this.melts) this.follow(d); this.was = this.name; this.perch = Math.max(0, this.place); if (this.stick <= 0) this.blend(d); const p = this.pace[this.name]; if (this.cur) this.cur.timeScale = this.name === 'fall' && this.drop && this.cur.time > LAND - 0.03 ? 0 : this.rise > 0 ? -this.cur.getClip().duration / RISE : this.name === 'crouch' && this.speed < 0.2 ? 0 : p ? Math.min(2.2, Math.max(0.35, this.speed / p)) : 1;
    // Ещё поднимался с земли, когда спросили позу, а повис у окна: подножка ниже STEP, окно выше.
    if ((this.name === 'step' || this.name === 'mount') && (this.place & HANGS) !== 0 && this.root.position.y > STEP) { this.seq = -1; this.setState(this.want, this.speed); }
    if (this.hold > 0 && (this.hold -= d) <= 0) { this.hold = 0; this.seq = -1; this.setState(this.want, this.speed); }
    if (this.rise > 0 && (this.rise -= d) <= 0) { this.rise = 0; this.name = ''; this.seq = -1; this.setState(this.want, this.speed); }
    if (this.body) { const c = this.cur, t = c && this.name === 'down' ? Math.min(1, c.time / (c.getClip().duration * 0.7)) : 0; if (t > 0 || !this.melts) this.body.position.z = -LAY * t * t * (3 - 2 * t); }
    // three пишет в кость, только когда значение клипа изменилось. Взгляд мы домножаем сверху, поэтому сперва возвращаем чистую позу, иначе поворот копится.
    for (const [o, r] of this.clean) o.quaternion.copy(r); this.mixer.update(d); for (const [o, r] of this.clean) r.copy(o.quaternion);
    this.reach(d); const g = this.given; if (g && g.update(d, lod === 0 && this.whole.value > 0.4 && this.melt < 0.3) && this.held) this.held.visible = false; this.turn(d); this.shield?.update(d); if (this.pose?.eyes !== undefined) this.aim(d); if (lod === 0 && this.eyes.l) this.face(d); this.bag?.update(d); this.fade(); if (this.melts) this.cold(d);
  }
  /** Перед рисованием кости уже на местах этого кадра. Мерим до отрезка таз — голова: над лежачим стоят, не проваливаясь в него. */
  private readonly vanish = (r: WebGLRenderer, _: Scene, eye: Camera): void => {
    const n = r.info.render.frame; if (n === this.seen) return; this.seen = n; const h = this.bones.get('hips'), t = this.head; C.setFromMatrixPosition(eye.matrixWorld);
    if (h && t) { A.setFromMatrixPosition(h.matrixWorld); B.setFromMatrixPosition(t.matrixWorld).sub(A); const k = C.sub(A).dot(B) / Math.max(1e-4, B.lengthSq()); C.addScaledVector(B, -Math.max(0, Math.min(1, k))); } else C.sub(A.setFromMatrixPosition(this.root.matrixWorld)).setY(0); const far = C.length();
    /* Сидят рядом: до соседа 0,31 м, и на обычных границах он пропадал бы весь. Глаза на высоте его головы — границы как у чужих. Вес берём у клипа: садится и встаёт — границы едут, а не прыгают. */ const s = this.acts.get('sit'), w = s && t && this.live.some((l) => l.act === s) ? s.getEffectiveWeight() : 0, near = w > 0 ? w * (1 - ramp(0.12, 0.3, C.setFromMatrixPosition(eye.matrixWorld).y - A.setFromMatrixPosition(t!.matrixWorld).y)) : 0, k = this.items ? 1 - 0.4 * near : 0.6; this.whole.value = ramp(WITHIN * k, NIGH * k, far);
  };
  /** Правая рука под вещь. Плечо держим в осях фигуры, а не груди: корпус в беге клонится, а ведро висит ровно и ствол смотрит вперёд. Меняется вещь или дело — рука доезжает за треть секунды, к выстрелу вдвое быстрее. */
  private reach(dt: number): void {
    const a = this.arm, g = AnimNames[this.want] === 'attack' ? this.raised : this.name === 'crouch' ? this.low : this.grip, on = g !== undefined && CALM.has(this.name);
    if (!on && this.gripped === 0) return;
    if (on && g !== this.toward) { this.toward = g; this.moved = this.gripped > 0 ? 0 : 1; for (let i = 0; i < a.length; i++) this.from[i]!.copy(this.fist[i]!); }
    this.moved = Math.min(1, this.moved + dt / (g === this.raised && g !== this.grip ? 0.16 : 0.35)); this.gripped = Math.max(0, Math.min(1, this.gripped + (on ? dt : -dt) / 0.35)); const m = ramp(0, 1, this.moved), w = ramp(0, 1, this.gripped);
    for (let i = 0; i < a.length; i++) { this.fist[i]!.copy(this.from[i]!).slerp(q.fromArray(this.toward!, i * 4), m); if (i > 0) a[i]!.quaternion.slerp(this.fist[i]!, w); }
    q.identity(); for (let o = a[0]!.parent; o && o !== this.body; o = o.parent) q.premultiply(o.quaternion); a[0]!.quaternion.slerp(q.invert().multiply(this.fist[0]!), w);
    const h = this.held, l = this.grip; if (h && l && l.length > LAID) { h.quaternion.identity().slerp(q.fromArray(l, LAID), w); if (l.length > LAID + 4) h.position.fromArray(l, LAID + 4).multiplyScalar(w); } // в деле вещь снова лежит, как её держит клип: у ели пила смотрит вперёд
  }
  private turn(dt: number): void {
    const h = this.head, calm = this.pose?.calm, eyes = this.pose?.eyes; if (!h || (!this.hasGaze && Math.abs(this.yaw) + Math.abs(this.pitch - this.tilt) < 1e-3 && this.tilt === 0 && 1 - Math.abs(this.fix.w) < 1e-6)) return; let y = 0, p = this.tilt;
    if (this.hasGaze) { v.copy(this.gaze); v.y -= this.tall; const m = calm ? 1.05 : this.words ? 1.75 : 1.35; y = Math.max(-m, Math.min(m, Math.atan2(v.x, v.z))); p = Math.max(-0.7, Math.min(0.7, Math.atan2(v.y, Math.hypot(v.x, v.z)))); if (calm && this.sight()) { y = Math.max(-m, Math.min(m, rest(v.x, eyes ?? 0, 0.4))); p = Math.max(-0.7, Math.min(0.7, rest(v.y, eyes ?? 0, 0.25))); } }
    const k = 1 - Math.exp(-dt * (this.words && this.hasGaze && !calm ? 11 : 3.2)); this.yaw += (y - this.yaw) * k; this.pitch += (p - this.pitch) * k; let own = this.yaw;
    // У кого поворот головы — событие, у того он рывком и всем верхом: 40° берут шея и голова, остальное грудь, иначе на шее скрутка.
    if (this.words) { const c = this.bones.get('chest'), n = this.bones.get('neck'), far = Math.sign(own) * Math.max(0, Math.abs(own) - 0.7); if (c) { c.quaternion.premultiply(q.setFromAxisAngle(UP, far)); own -= far; } if (n) { n.quaternion.premultiply(q.setFromAxisAngle(UP, own * 0.4)); own *= 0.6; } }
    h.quaternion.premultiply(q.setFromAxisAngle(UP, own)); h.quaternion.multiply(q.setFromAxisAngle(RIGHT, -this.pitch));
    const sure = this.pose?.sure === true && this.hasGaze; if (!sure && this.fix.w === 1) return;
    if (sure) { v.copy(this.gaze); this.root.localToWorld(v); h.worldToLocal(v); faceTo(q, v, 1); } else q.identity();
    this.fix.slerp(q, k); if (!sure && 1 - Math.abs(this.fix.w) < 1e-6) this.fix.identity(); h.quaternion.multiply(this.fix);
  }
  /** Где цель для нынешней головы: v.x — вправо-влево, v.y — вверх, радианы. Считаем от самих глаз, поэтому сидящий и кивнувший не промахиваются. */
  private sight(): boolean {
    const h = this.head; if (!this.hasGaze || !h) return false; v.copy(this.gaze); this.root.localToWorld(v); h.worldToLocal(v); const e = this.eyes.l; if (e) { v.y -= e.position.y; v.z -= e.position.z; }
    return v.set(Math.atan2(v.x, v.z), Math.atan2(v.y, Math.hypot(v.x, v.z)), 0), true;
  }
  /** Глаза на цель, куда бы ни повернулась голова: точка взгляда в осях головы, за 35° вбок и 22° вверх-вниз глаза не идут. */
  private aim(dt: number): void {
    const e = this.eyes.l; let x = 0, y = 0;
    if (e && this.sight()) { y = Math.max(-0.6, Math.min(0.6, v.x)); x = Math.max(-0.38, Math.min(0.38, -v.y)); }
    if (Math.abs(y - this.ay) + Math.abs(x - this.ax) > 0.45 && this.blink > 0.3) this.blink = 0; // большой перевод взгляда — с морганием
    const k = 1 - Math.exp(-dt * 24); this.ay += (y - this.ay) * k; this.ax += (x - this.ax) * k;
  }
  /** Живые глаза: мелкие скачки взгляда и моргание раз в 2–6 секунд. */
  private face(dt: number): void {
    const e = this.eyes; if ((this.dart -= dt) < 0) { this.dart = 0.4 + Math.random() * 2.2; this.ex = (Math.random() - 0.5) * 0.12; this.ey = (Math.random() - 0.5) * 0.24; }
    const s = this.pose?.eyes !== undefined && this.hasGaze ? 0.35 : 1;
    for (const o of [e.l, e.r]) if (o) o.quaternion.multiply(q.setFromAxisAngle(UP, this.ey * s + this.ay)).multiply(q.setFromAxisAngle(RIGHT, this.ex * s + this.ax));
    if ((this.blink -= dt) < -0.16) this.blink = 2 + Math.random() * 4; const k = this.blink < 0 ? Math.sin(-this.blink / 0.16 * Math.PI) * e.shut * (1 - Math.max(0, this.ax)) + this.ax * 0.5 : this.ax * 0.5; if (k) for (const o of [e.ll, e.lr]) if (o) o.quaternion.multiply(q.setFromAxisAngle(RIGHT, k));
  }
  look(at: Vector3 | number | null): void { if (typeof at === 'number') { this.tilt = at * 0.7; return; } this.hasGaze = at !== null && (!this.words || !!this.pose?.gaze); if (at) this.gaze.copy(at); }
  setDissolve(k: number): void {
    this.melt = k; this.root.visible = k < 0.999; if (k > 0) { this.fade(); return; }
    this.bag?.clear(); this.cased = false; this.hold = this.left = this.loose = this.stick = 0; this.drop = false; this.slip.set(0, 0, 0); this.home = null; this.place = -1; this.perch = 0; if (this.name === 'die') { for (const l of this.live) l.act.stop(); this.live.length = 0; this.cur = null; this.name = this.was = ''; this.want = this.seq = -1; } this.fade();
  }
  /** Человек тает внутри пальто ещё до того, как сервер его убрал, пальто — после. Опустевшее пальто оседает к полу. */
  private fade(): void {
    const t = this.name === 'die' && this.cur ? this.cur.time : 0, k = this.melt, a = this.melts ? 0.5 * ramp(0.5, 1.55, t) : 0; this.dissolve.value = this.melts ? a + (1 - a) * k : k > 0 ? 0.417 + 0.583 * k : 0; const solid = this.dissolve.value < 0.52; if (solid !== this.solid) { this.solid = solid; this.level(); }      // тает — тени уже нет, иначе в просветах зерна она чёрная
    if (this.body && this.melts) this.body.scale.y = this.size * (1 - 0.25 * ramp(0.95, 1.6, t) - (t > 0 ? 0.45 * k : 0));
  }
  private cold(dt: number): void {
    const t = this.name === 'die' && this.cur ? this.cur.time : 0; if ((t < 0.45 && this.melt === 0) || this.melt > 0.8) { this.mist = 0; return; }
    const p = getFx().particles, r = (): number => p.rnd() * 2 - 1; this.mist = Math.min(4, this.mist + dt * 22);
    for (; this.mist >= 1; this.mist--) {
      const b = this.bones.get(COLD[Math.floor(p.rnd() * COLD.length)]!); if (!b) continue; v.setFromMatrixPosition(b.matrixWorld).add(shared.uOrigin.value); const f = p.frameOf(v), y = v.y + 0.04;
      if (p.rnd() < 0.8 || !this.near) p.spawn('cold', v.x + r() * 0.18, y + 0.2, v.z + r() * 0.18, r() * 0.5, 0.12 + p.rnd() * 0.15, r() * 0.5, 0.8 + p.rnd() * 0.7, 1, -1e4, f); else p.spawn('flake', v.x + r() * 0.2, y, v.z + r() * 0.2, r() * 0.25, 0.25 + p.rnd() * 0.3, r() * 0.25, 0.3 + p.rnd() * 0.3, 0.7, -1e4, f);
    }
  }
  socket(name: string): Object3D | null { if (name === 'gift') return this.given?.thing ?? null; return this.bones.get(`socket_${name}`) ?? this.bones.get(name) ?? null; }
  setItem(item: string | null): void {
    this.held?.removeFromParent(); this.held = item && this.items ? this.items(item) : null; const old = this.item; this.item = item; this.grip = this.raised = this.low = undefined; if (this.held) this.hang(this.held);
    const n = AnimNames[this.want] ?? 'idle'; if (this.mixer && tool(n, old, this.speed) !== tool(n, item, this.speed)) { this.seq = -1; this.setState(this.want, this.speed); }
  }
  private hang(o: Object3D): void { const g = this.grip = this.grips[this.item!]; this.raised = this.grips[`${this.item}_attack`] ?? g; this.low = this.grips[`${this.item}_crouch`] ?? g; this.socket('hand_r')?.add(o); }
  setLight(on: boolean): void { this.held?.traverse((o) => { if (o.name.startsWith('glow')) o.visible = on; }); }
  dispose(): void { this.gone = true; this.mixer?.stopAllAction(); this.root.removeFromParent(); this.root.clear(); for (const m of this.mine) m.dispose(); this.body?.traverse((n) => { (n as SkinnedMesh).skeleton?.dispose(); }); }
}

/**
 * Таяние: зерно от 2 мм считает шейдер по развёртке, карты порога нет, поэтому не бывает ни дыр, ни лоскутов. Сначала ткань седеет от инея, потом редеет до пустоты.
 * Зерно не мельче двух-четырёх пикселей экрана, а иней виден только вблизи: иначе издали тающий рябит белыми точками. Вдали это тёмная фигура, которая редеет.
 * Очередь лежит в альфе цвета вершин: 0 — кожа, 1 — пальто. Кому очередь не нужна, у того альфа 1, и setDissolve начинает сразу с его доли.
 */
const GRAIN = `
uniform float uDissolve;
float zHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float zNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( zHash( i ), zHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( zHash( i + vec2( 0.0, 1.0 ) ), zHash( i + 1.0 ), f.x ), f.y ); }`;
const melted = (order: string): string => `diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;
float zFrost = 0.0, zGone = 0.0;
if ( uDissolve > 0.0 ) {
  float zP = uDissolve * 2.4 - 0.4 - ${order}, zL = log2( max( 1.0, 1400.0 * 2.0 * max( length( dFdx( vMapUv ) ), length( dFdy( vMapUv ) ) ) ) ), zN = 1400.0 / exp2( floor( zL ) ); if ( ! gl_FrontFacing ) zP = max( zP, zP * 2.2 );
  if ( zP > -0.4 ) {
    float g = smoothstep( 0.10, 0.90, mix( zNoise( vMapUv * zN ), zNoise( vMapUv * zN * 0.5 ), fract( zL ) ) ); if ( g < zP ) discard;
    zGone = clamp( zP, 0.0, 1.0 ); zFrost = 0.5 * smoothstep( -0.4, 0.15, zP ) * ( 1.0 - smoothstep( 2.0, 6.0, vViewPosition.z ) );
  }
}`;
/** Вблизи: у кожи поры и мурашки, у сукна волокно. Холодные пятна лежат в цвете вершин (people/rig.py, livid). В карте полмиллиметра на точку у лица и 1,3 мм у пальто, туда это не помещается; дальше двух метров не считается. */
const CLOSE = `
float zNear = 0.0, zBump = 0.0;
#ifdef USE_COLOR_ALPHA
zNear = 1.0 - smoothstep( 0.9, 2.2, vViewPosition.z );
if ( zNear > 0.0 ) {
  if ( vColor.a < 0.1 ) {
    if ( vColor.a > 0.02 ) diffuseColor.rgb *= 1.0 + 0.7 * zNear; // кисть бледнее лица: оно в тени, а рука у самых глаз
    float zB = zNoise( vMapUv * 620.0 + 7.0 ), zPore = smoothstep( 0.62, 0.86, zNoise( vMapUv * 1500.0 ) );
    zBump = zNear * ( 0.00016 * zB - 0.00008 * zPore );
    diffuseColor.rgb *= mix( 1.0, ( 0.88 + 0.24 * zB ) * ( 1.0 - 0.28 * zPore ), zNear );
  } else {
    float zW = 0.5 * zNoise( vMapUv * vec2( 700.0, 2700.0 ) ) + 0.5 * zNoise( vMapUv * vec2( 2500.0, 800.0 ) + 5.0 );
    zBump = zNear * 0.00022 * zW; diffuseColor.rgb *= mix( 1.0, 0.45 + 1.1 * zW, zNear );
  }
}
#endif`;
/** Рука у самых глаз на фоне тумана была чёрной дырой. Туман светит на неё со всех сторон, по краю и сверху сильнее, поэтому видны кожа и сукно, а поднятый рукав не чернее груди, на которую светит напарник. Дальше метра двадцати этого нет: там он тёмная фигура. В вагоне и в тоннеле тоже нет: там светят лампы. */
const HAZE = `
#if defined( USE_FOG ) && defined( USE_COLOR_ALPHA )
{ float zArm = 1.0 - smoothstep( 0.45, 1.2, vViewPosition.z ); if ( zArm > 0.0 && uCave.z <= 0.0 && karpatyExit( normalize( vFogWorld - cameraPosition ) ) <= 0.0 ) { float zE = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ); float zUp = max( 0.0, dot( normal, viewMatrix[ 1 ].xyz ) ); reflectedLight.indirectDiffuse += diffuseColor.rgb * uFogA * zArm * ( 1.35 + 0.9 * zE * zE + 1.6 * zUp ); } }
#endif`;
/** Производные берём вне ветвления, иначе на краях NaN и белая вспышка. */
const BUMP = `
{
  vec3 zX = dFdx( - vViewPosition ), zY = dFdy( - vViewPosition ); vec2 zH = vec2( dFdx( zBump ), dFdy( zBump ) ); vec3 zR = cross( zY, normal ), zQ = cross( normal, zX ); float zD = dot( zX, zR );
  if ( zNear > 0.0 && abs( zD ) > 1e-9 ) { vec3 zG = ( zH.x * zR + zH.y * zQ ) / zD; normal = normalize( normal - zG * min( 1.0, 0.7 / max( length( zG ), 1e-4 ) ) * smoothstep( 0.1, 0.45, abs( dot( normal, normalize( vViewPosition ) ) ) ) ); }
}`;
/** Сетка по точкам экрана поверх любого материала: слоёв прозрачности нет, глубина честная. */
function closing(m: MeshStandardMaterial, u: { value: number }): MeshStandardMaterial {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (p, r) => { was.call(m, p, r); p.uniforms.uWhole = u; p.fragmentShader = swap(p.fragmentShader, [
    ['#include <common>', '#include <common>\nuniform float uWhole;'],
    ['#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( uWhole < 1.0 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= uWhole ) discard;'],
  ]); };
  m.customProgramCacheKey = () => `${key}-near`; return m;
}
function dissolving(src: MeshStandardMaterial, u: { value: number }, shade: boolean): MeshStandardMaterial {
  const m = src.clone(); m.transparent = false; if (!m.map) return m;
  m.onBeforeCompile = (p) => {
    p.uniforms.uDissolve = u;
    p.fragmentShader = swap(p.fragmentShader, [
      ['#include <common>', `#include <common>${GRAIN}`],
      ['#include <map_fragment>', shade ? melted('1.0') : `#ifdef USE_COLOR_ALPHA\n#define Z_ORDER vColor.a\n#else\n#define Z_ORDER 1.0\n#endif\n${melted('Z_ORDER')}`],
      // иней: сперва седеет, к концу зерно гаснет, поэтому остаток не рябит
      ['#include <color_fragment>', `#include <color_fragment>${shade ? '' : CLOSE}\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.085, 0.105, 0.13 ) * ( 1.0 - 0.75 * zGone ), zFrost );`],
      ...(shade ? [] : [['#include <normal_fragment_maps>', `#include <normal_fragment_maps>${BUMP}`] as [string, string], ['#include <lights_fragment_end>', `#include <lights_fragment_end>${HAZE}`] as [string, string],
        // сукно по краю не блестит: лампа за спиной давала белые точки вдоль силуэта
        ['#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_COLOR_ALPHA\nmaterial.specularF90 = vColor.a < 0.1 ? 0.4 : 0.06;\n#endif`] as [string, string]]),
      // "shade": 1 в json модели: альфа цвета вершин гасит лампы, но не фонарь. Лицо под козырьком чёрное, пока на него не посветят.
      ...(shade ? [['#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', (a) => `${a}\n#ifdef USE_COLOR_ALPHA\ndirectLight.color *= vColor.a;\n#endif\n`)] as [string, string]] : []),
    ]);
  };
  m.customProgramCacheKey = () => shade ? 'actor-shade' : 'actor-1'; return m;
}
