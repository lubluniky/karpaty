/** Руки: отставание от взгляда, шаг, дыхание, смена предмета. Свой угол 50° и глубину даёт движок (engine.hold), координаты — в осях камеры. */
import { SAWING } from './bench.ts';
import { Aside, droop, type Part } from './blade.ts';
import { Matrix4, Object3D, Quaternion, Vector3, type Mesh, type MeshStandardMaterial } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Art, HandsView } from './art.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { clamp, ease } from './math.ts';

/** Вещи попутчиков по номеру персонажа, как в art/gifts.ts. */
const GIFTS = ['', 'warmer', 'call', 'gauze', 'dynamo', 'railkey', 'watch'];
/** Чего у рук может ещё не быть: заглушка и старый вид. */
interface Gifted { hero?(who: number): void; ability?(who: number, kind: number): void; answer?(on: boolean): void; timing?(who: number, kind: number): { dur: number; hit: number } | null; tip?(out: Vector3): boolean; wrap?(on: boolean): void }
/** Метка вместо движения в start: клип способности. */
const GIFT = 1000;
/** Дело, которое держит обе руки: нажатие его не прерывает, клипа нет, а способность работает. */
const TIED = new Set<number>([Anim.pull, Anim.build, Anim.revive, Anim.climb, Anim.down, Anim.stoke]);

/** Сколько длится движение руки, с. Герой уже свободен, а рука дотягивает рычаг до конца. */
const ONCE: Record<number, number> = { [Anim.chop]: 0.62, [Anim.attack]: 0.62, [Anim.pull]: 0.8, [Anim.stoke]: 0.95, [Anim.gather]: 0.65 };
/** Делается пустой рукой: вещь на это время убираем. В топку летит полено, что бы ни было в руках: дрова берут из сумки. На щит и доски рука берёт свой инструмент, см. job. */
const BARE = new Set<number>([Anim.pull, Anim.gather, Anim.stoke, Anim.build, Anim.revive, Anim.down, Anim.climb]);
/** За сколько вещь уходит под кадр перед делом пустой рукой, с. Исчезнуть или появиться на виду она не может, а само движение эти доли секунды догоняет: удар и рычаг приходятся на то же мгновение. После дела спешить некуда: рука опускается за CALM и возвращается за BACK. */
const TUCK = 0.12, RISE = 0.095, SWAP = 0.2, TAKEN = 0.16 /* за столько до конца подбора рука отдаёт вещь: раньше она ещё на виду */, CALM = 0.2, BACK = 0.3, smooth = (k: number): number => k * k * (3 - 2 * k);
/** Клип сам уводит руку под кадр: опускать её ещё раз незачем. */
const SUNK = new Set<number>([Anim.pull, Anim.gather, Anim.stoke]);
/** Насколько опустить руку, чтобы вещь ушла из кадра вся, доля полного хода. Меньше путь — спокойнее рука. Замерено по вершинам на iPad и телефоне. */
const DEEP: Record<string, number> = { axe: 0.6, flashlight: 0.4, ticket_left: 0.3, ticket_right: 0.3, wood: 0.25, bandage: 0.2, saw: 0.7, hammer: 0.7, lantern: 0.5, crowbar: 0.65, tin: 0.25, flare: 0.4, coal: 0.3, warmer: 0.45 }, deep = (item: string | null | undefined): number => (item ? DEEP[item] ?? 1 : 0.6);
/** Место вещи в покое, м в осях камеры: iPad x, y, телефон x, y. Подобрано по снимкам tools/qa/hands.mjs: вещь видна, кнопки свободны, середина экрана пустая. */
const SEAT: Record<string, readonly number[]> = {
  axe: [0, -0.045, -0.03, -0.04], flashlight: [0.08, 0.02, -0.03, 0.02], ticket_left: [-0.04, 0, -0.06, 0], ticket_right: [0.03, 0, 0.04, 0], wood: [-0.03, 0.03, 0, 0.03], bandage: [-0.05, 0.03, -0.08, 0.03],
  saw: [0.03, 0.01, 0.04, 0.01], lantern: [0, 0.06, -0.08, 0.06], spare_lamp: [0, 0.06, -0.08, 0.06], tin: [-0.05, 0.02, -0.09, 0.02], flare: [-0.05, -0.03, -0.06, -0.05], crowbar: [-0.06, 0, -0.03, 0],
}, NONE = [0, 0, 0, 0] as const;

/** Где кулак в клипе pull, пока держит рычаг (0,15–0,50 с), м. */
/** Точка руки, которая должна лечь на цель, для каждого дела: рукоять, кулак на вещи, пропил, остриё гвоздя. Числа из clips.py. */
const GRIPPED = 0.3, LETGO = 0.48, POINT = { pull: [0.035, -0.005, 0.56], gather: [0.035, -0.055, 0.57], saw: [0, -0.01, 0.7], hammer: [0.03, 0.03, 0.66] } as const, turn = new Quaternion(), TAN = Math.tan(25 * Math.PI / 180);
/** К рычагу, вещи и доске рука тянется вперёд: ближе она закрыла бы кулаком всё, за что взялась. */
const FAR = -0.13;
/** Насколько рука сойдёт со своего места за целью: влево, вправо, вниз, вверх. Дальше не достать, и руки в кадре нет. */
const SPAN = [-0.42, 0.36, -0.36, 0.24] as const;
/** Билет читают вслух, а лампы обычно за ним: картон чуть просвечивает, иначе лицо чёрное. Материал свой, чтобы не засветить соседей по набору. */
export const paper = (o: Object3D): void => {
  const m = o as Mesh, src = m.material as MeshStandardMaterial | undefined; if (!m.isMesh || !src?.isMeshStandardMaterial || m.userData.paper) return; m.userData.paper = true;
  const c = src.clone(); c.defines = { ...src.defines }; c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey; c.emissiveMap = c.map; c.emissive.set(0xffffff); c.emissiveIntensity = 0.16; m.material = c;
};

type Jacket = 'mustard' | 'navy';
/** Пила у ели, оси рук (клип saw_chop): куда смотрит полотно и какой точкой зубьев оно лежит на стволе. */
const EDGE = new Vector3(-0.1, 0, -0.995).normalize(), BLADE = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), EDGE), TEETH = new Vector3(0.034, -0.383, -1.11);
/** Строго поперёк ствола полотно видно ребром, а кисть его закрывает. Поэтому за пропилом идём наполовину и разворачиваем полотно плоскостью к глазам. */
const LAY = 0.5, SHOW = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.35).multiply(new Quaternion().setFromAxisAngle(EDGE, 0.5));
/** Сбоку стоит напарник, и так полотно прошло бы сквозь него: тогда держим прямо от себя, плоскостью к глазам, рукоять ниже дальнего конца. На сколько ниже — droop. */
const ROLL = new Quaternion().setFromAxisAngle(EDGE, 0.5), ACROSS = new Vector3(1, 0, 0);
/** Удар: после касания (t = 0) топор отскакивает и гаснет; мимо — рука проносит его дальше и ниже. м, м, рад. */
const HIT = 0.27, bounce = (t: number): number => (t < 0 || t > 0.3 ? 0 : Math.min(1, t / 0.035) * Math.exp(-t * 11) * (1 - t / 0.3)), carry = (t: number): number => (t < 0 || t > 0.35 ? 0 : Math.sin(Math.PI * Math.sqrt(t / 0.35)) ** 2);
export class Hands {
  /** Пропил на ели: куда идёт полотно, в осях мира. null — пилят не её. */ along: Vector3 | null = null; private lay = 0; private readonly rest = new Quaternion(); private readonly tilt = new Quaternion(); private readonly axis = new Vector3(); private readonly side = new Vector3(); private readonly basis = new Matrix4(); private readonly teeth = new Vector3(); /** Пропил в осях камеры: отпустил пилу — рука уходит от него плавно. */ private readonly mark = new Vector3(); private readonly way = new Vector3();
  /** Напарник рядом: части тела от глаз, в осях мира. Полотно отворачиваем, чтобы оно не шло сквозь него. */ readonly beside: Part[] = []; private readonly body: Part[] = []; private readonly dir = new Vector3(); private readonly base = new Quaternion(); private swung = 0; private readonly past3 = new Quaternion(); private readonly around = new Aside();
  /** Сколько прошло с начала удара и с касания, с. */ private blow = -1; private since = -1; private past = 0; /** Сколько идёт нынешнее движение, с. */ private age = 0; private gripped = false; private free: Object3D | null = null; private readonly was = new Vector3();
  /** Свой удар пришёлся. Ответ сервера бывает и раньше касания, и позже: отдача ждёт касания, взмах идёт своим чередом. */ struck(): void { if (this.blow >= 0 && this.since < 0) this.since = 0; }
  /** Куда тянется рука: точка от глаз, в осях мира. null — руке хватает своего места. */ grab: Vector3 | null = null; private readonly to = new Vector3(); private gx = 0; private gy = 0; private gz = 0; /** До цели не дотянуться: руку не показываем. */ private miss = false; private readonly mid = new Vector3();
  /** Инструмент на время работы: пила у верстака, молоток у окна. Топор в это время убран. */ job: 'saw' | 'hammer' | null = null;
  /** Кнопки слева: вещь к ним не двигаем. */ lefty = false;
  /** Кто я, 1–6: рукава, кисти и вещь. */ private who = 0; private gift: { kind: number; dur: number } | null = null; private asked = false; /** В руке вещь попутчика: уходит она сама, клипом. */ private gifted = false; private tied = false; private wants = false; private bound = false; private nudge = 0; private jolt = 0;
  hero(who: number): void { if (who === this.who) return; this.who = who; this.plus.hero?.(who); this.meshes = 0; }
  /** Нажали способность. kind 1 — второй вариант (Марта — к другу, Орися — на земле). false — руки заняты, клипа не будет. */
  ability(who: number, kind = 0): boolean {
    this.hero(who); const t = this.plus.timing?.(who, kind); if (!t || this.tied) return false; this.gift = { kind, dur: t.dur }; this.asked = true; return true;
  }
  /** Открыто окно ответа: вещь подрагивает у пояса. */
  answer(on: boolean): void { if (on === this.wants) return; this.wants = on; this.plus.answer?.(on); }
  /** Сервер отказал: рука, не доведя жест, уходит вниз. */
  deny(): void { this.asked = false; if (this.gifted) this.until = Math.min(this.until, 1e-3); }
  /** Бинт на левом запястье, пока идёт лечение. */
  wrap(on: boolean): void { if (on === this.bound) return; this.bound = on; this.plus.wrap?.(on); }
  /** Отклик руки на то, что её вещь сработала, до 0,5 с: 3 — бинт натянулся, 6 — рука ушла от удара, 12 — вздрогнула. */
  held(who: number): void { this.nudge = who; this.jolt = 0; }
  /** Точка на вещи в мире: крышка грелки, свисток, лампа. false — вещи в кадре нет. */
  tip(out: Vector3): boolean { return this.plus.tip?.(out) ?? false; }
  private get plus(): Gifted { return this.view as unknown as Gifted; }
  view: HandsView; private jacket: Jacket = 'mustard'; private meshes = 0; private count = 0; private readonly tally = (o: Object3D) => { if ((o as Mesh).isMesh) this.count++; }; private until = 0; private readonly rig = new Object3D(); private item: string | null | undefined; private down = 1; private next: string | null = null; /** Что должно быть в руке и что в ней видно сейчас. */ private hand: string | null | undefined; private shown: string | null | undefined; private tuck = 0; private span = TUCK; /** Подъём: доля пути, его время и откуда. */ private rise = 1; private lift = RISE; private from = 1; private quick = false; private fall = 0; /** Скорость спуска, 1/с. */ private sink = 0; /** Дело ждёт руку. */ private rush = false; /** Рука сменилась под кадром: на новое место встаёт сразу. */ private fresh = false; private todo = -1; private pace = 0; private anim = -1; private run = 0; private busy = 0;
  constructor(private readonly engine: Engine, private readonly art: Art) { this.view = art.createHands(this.jacket); this.rig.rotation.order = 'YXZ'; this.rig.add(this.view.root); engine.hold(this.rig); }
  set(item: string | null): void { this.next = item; }
  /** Руки уже скачаны: пусть прогрев увидит их такими, какими они выйдут в первом кадре. */
  hold(): void { this.engine.hold(this.rig); }
  /** Где на экране сжатый кулак (x, y от −1 до 1): за ним уходит взятая вещь. */
  fist(to: Vector3): boolean {
    const a = this.view.root.getObjectByName('middle_01_r'), b = this.view.root.getObjectByName('middle_03_r'), c = this.engine.camera; if (!a || !b) return false;
    a.getWorldPosition(to); b.getWorldPosition(this.mid); to.add(this.mid).multiplyScalar(0.5).applyMatrix4(c.matrixWorldInverse); const z = Math.max(0.05, -to.z); to.set(to.x / z / TAN / c.aspect, to.y / z / TAN, z); return true;
  }
  /** Куртку герой выбирает после загрузки: руки берём заново, модель и шейдеры те же. */
  wear(j: Jacket): void {
    if (j === this.jacket) return; this.jacket = j; this.view.dispose(); this.view = this.art.createHands(j); this.rig.add(this.view.root); this.plus.hero?.(this.who); this.plus.answer?.(this.wants); this.plus.wrap?.(this.bound); this.gift = null; this.gifted = this.asked = false; this.item = undefined; this.anim = -1; this.until = this.tuck = 0; this.rise = 1; this.meshes = 0;
  }
  /** Начать движение todo (−1 — прежнее) с вещью hand. Вещь другая — сначала убираем руку вниз. */
  private start(todo: number, hand: string | null, pace: number, sunk = false): void {
    const log = hand === 'wood' && hand !== this.item && !this.shown; this.todo = todo; this.hand = hand; this.pace = pace; if (todo >= 0) this.age = 0;
    if (this.rush) this.lift = RISE; if (hand !== this.shown && sunk) { this.tuck = 0; this.flip(); return; }
    if (hand !== this.shown && !log && this.down < deep(this.shown) - 0.05) { if (this.tuck <= 0 || (this.rush && this.tuck > TUCK)) { this.tuck = this.span = !this.rush ? CALM : hand === 'wood' ? 0.1 /* дальше полено уже видно */ : TUCK; this.from = this.down; this.rise = 1; } return; }
    this.tuck = 0; this.show();
  }
  /** Под кадром: прошлая вещь пропала, новая поднимается. Полено клип поднимает сам. */
  private flip(): void {
    const log = (this.hand === 'wood' && this.item !== 'wood') || this.todo === GIFT; this.down = this.from = log ? 0 : deep(this.hand); this.rise = log ? 1 : 0; this.quick = this.rush; this.lift = this.rush ? RISE : BACK; this.sink = 0; this.fresh = true; this.show(); this.view.cut?.();
  }
  private show(): void {
    if (this.hand !== this.shown) { this.shown = this.hand; this.view.setItem(this.hand ?? null); } if (this.todo === GIFT) this.plus.ability?.(this.who, this.pace); else if (this.todo >= 0) this.view.setState(this.todo, this.pace); this.todo = -1;
  }
  update(dt: number, h: Hero, eyes: Eyes): void {
    if (this.item === undefined) { this.item = this.hand = this.shown = this.next; this.view.setItem(this.item); }
    // Взятая вещь приходит в руку, когда рука её уже унесла: иначе движение обрывалось на полпути.
    const swap = this.next !== this.item && !(this.item !== undefined && (this.anim & 255) === Anim.gather && this.until > TAKEN), hop = h.hop >= 0 && !h.rung, still = Math.min(dt, 1 / 30), under = this.shown ? deep(this.shown) : 1;
    // Уход под кадр и подъём плавные: разгон и торможение, без скачка в первом кадре. Длинный кадр руку не перебрасывает.
    if (swap) { if (!this.fall) this.from = this.down; this.fall += dt; this.down = Math.max(this.down, this.from + (under - this.from) * smooth(clamp(this.fall / (h.busy ? TUCK : SWAP), 0, 1))); this.sink = 0; } else this.fall = 0;
    if (this.tuck > 0) { if (!swap) this.down = Math.max(this.down, this.from + (deep(this.shown) - this.from) * smooth(clamp(1 - (this.tuck - dt) / this.span, 0, 1))); this.sink = 0; }
    else if (swap) this.rise = 1;
    else if (this.rise < 1 && !this.miss && !hop) { const k = this.rise = Math.min(1, this.rise + still / this.lift); this.down = this.from * (this.quick ? (1 - k) * (1 - k) : 1 - smooth(k)); this.sink = 0; }
    else { this.rise = 1; const w = this.miss ? 26 : h.busy && !hop ? 20 : 14, to = this.miss || hop ? 1 : 0, x = this.down - to, q = (this.sink + w * x) * still, e = Math.exp(-w * still); this.sink = (this.sink - w * q) * e; this.down = clamp(to + (x + q) * e, 0, 1); }
    if (swap && this.down > under * 0.98) { this.item = this.hand = this.next; this.until = this.tuck = 0; this.rise = 1; this.fresh = true; this.down = deep(this.item); this.show(); this.view.cut?.(); }
    if (this.tuck > 0 && (this.tuck -= dt) <= 0) { const late = this.rush ? this.span : 0; this.flip(); if (swap) this.down = 1; this.view.update(late); }
    const a = h.rung ? Anim.climb : h.anim & 127, seq = a | (h.beat & 0xffff) << 8, calm = a === Anim.idle || a === Anim.walk || a === Anim.run || a === Anim.crouch;
    // Пилят долго, а движение приходит одно: ход пилы повторяем, пока герой держит дело.
    const plank = a === Anim.build && this.job === 'saw', saw = a === Anim.pull && this.item === 'saw' && this.next === 'saw' /* смена могла кончиться в этом же кадре: иначе рука пилила бы пустой */; if (saw && seq === this.anim && this.tuck <= 0 && this.until <= dt) { this.until = ONCE[Anim.chop]! + dt; this.view.setState(Anim.chop, 0); }
    // Лебёдку и рычаг стрелки держат долго, а клип рывка короткий: кулак замирает на рукояти и едет вместе с ней.
    const grip = a === Anim.pull && h.still && !saw && !this.along && !!this.grab; this.age += dt; if (grip && seq === this.anim) this.until = Math.max(this.until, ONCE[Anim.pull]! - GRIPPED); const off = this.gripped && !grip && this.age > GRIPPED && this.tuck <= 0 && this.until > 0 ? LETGO - GRIPPED : 0; this.gripped = grip; if (off) this.until = Math.max(dt, this.until - off); // отпустил: кисть раскрывается сразу
    const over = this.until > 0 && (this.until -= dt) <= 0;
    this.tied = h.rung !== 0 || (h.busy && TIED.has(a)) || (this.until > 0 && !this.gifted && TIED.has(this.anim & 255)) || !!this.along;
    if (this.asked) {
      this.asked = false; const g = this.gift; // нажали снова раньше конца — клип начинается заново
      if (g && !this.tied) { this.gifted = true; this.anim = seq; this.blow = -1; this.until = g.dur; this.rush = true; this.start(GIFT, GIFTS[this.who]!, g.kind, !this.shown); }
    } else if (this.gifted && ((seq !== this.anim && !calm) || swap)) this.gifted = false; // начали другое дело: оно важнее жеста
    const sunk = calm && this.until <= 0 && (SUNK.has(this.anim & 255) || this.gifted) && this.shown !== this.item; this.rush = this.tuck > 0 ? this.rush : false;
    if (seq !== this.anim && !(calm && this.until > 0)) {
      this.rush = !calm; if (a === Anim.attack || (a === Anim.chop && !saw)) { this.blow = 0; this.since = -1; } else if (!calm) this.blow = -1;
      this.anim = seq; this.until = plank ? SAWING : ONCE[saw ? Anim.chop : a] ?? 0; const log = a === Anim.stoke && this.item !== 'wood', bare = log || (BARE.has(a) && !!this.item && !(saw || a === Anim.stoke));
      this.start(saw ? Anim.chop : a === Anim.crouch ? Anim.walk : a, log ? 'wood' : plank ? 'saw' : a === Anim.build && this.job === 'hammer' ? 'hammer' : bare ? null : this.item, h.rung || h.speed, sunk);
    } else if (over && this.hand !== this.item) { this.gifted = this.rush = false; this.start(-1, this.item, 0, sunk); }
    // Клипы рук сняты для середины экрана. В покое вещь уходит на своё место из SEAT, на дело рука возвращается туда, где её снимали.
    const act = (h.busy || this.until > 0) && (h.hop < 0 || h.rung !== 0), fresh = this.fresh, hide = this.tuck > 0; this.fresh = false; if (fresh) this.busy = act ? 1 : 0; else if (!hide) this.busy += ((act ? 1 : 0) - this.busy) * ease(act ? 22 : 5, dt); const low = 1 - this.busy, seat = SEAT[this.item ?? ''] ?? NONE, k = this.engine.camera.aspect > 1.9 ? 2 : 0;
    // Кисть приходит туда, где дело на экране: у рук угол свой, поэтому сводим по лучу взгляда.
    const c = this.engine.camera, w = swap || hide ? null : a === Anim.build ? this.job : this.until <= 0 || saw ? null : a === Anim.pull ? 'pull' : a === Anim.gather ? 'gather' : null; this.miss = false;
    if (w && this.grab) {
      if (fresh) this.gz = w === 'saw' ? 0 : FAR;
      const t = this.to.copy(this.grab).applyQuaternion(c.getWorldQuaternion(turn).invert()), g = POINT[w], d = g[2] - this.gz, q = d * TAN / Math.tan(c.fov * Math.PI / 360) / Math.max(0.2, -t.z), e = fresh ? 1 : ease(22, dt); let x = t.x * q - g[0], y = t.y * q - g[1];
      // Вещь у самых ног ниже кадра: кулак всё равно мелькает у нижнего края.
      if (w === 'gather') { if (t.z > -0.2) { x = 0; y = -0.2; } t.z = Math.min(t.z, -0.3); x = clamp(x, SPAN[0] * 0.95, SPAN[1] * 0.95); y = clamp(y, -0.2, SPAN[3] * 0.95); }
      this.miss = t.z > -0.2 || x < SPAN[0] || x > SPAN[1] || y < SPAN[2] || y > SPAN[3]; if (!this.miss && fresh && this.quick) this.down = this.from = clamp(0.6 + Math.max(0, y) / 0.5, 0.6, 1.1); /* высокая цель: кулак тоже начинает из-под кадра */ if (!this.miss) { this.gx += (x - this.gx) * e; this.gy += (y - this.gy) * e; } this.gz += ((w === 'saw' ? 0 : FAR) - this.gz) * e;
    } else if (this.until <= 0 || !w) { const e = fresh ? 1 : hide ? 0 : ease(8, dt); this.gx -= this.gx * e; this.gy -= this.gy * e; this.gz -= this.gz * e; }
    if (this.free) { this.free.position.copy(this.was); this.free = null; } this.view.update(grip && this.age > GRIPPED ? 0 : dt + off); this.count = 0; this.rig.traverse(this.tally); if (this.count !== this.meshes) { this.meshes = this.count; this.engine.hold(this.rig); if (this.item?.startsWith('ticket')) this.rig.getObjectByName(this.item)?.traverse(paper); } // модель и вещь приезжают позже: им тоже нужен угол рук, и тени от них быть не должно
    const s = eyes.sway, p = eyes.phase; this.run += ((h.speed > 4.4 ? 1 : 0) - this.run) * ease(6, dt);
    this.rig.position.set(this.gx + low * (this.lefty ? Math.max(0, seat[k]!) : seat[k]!) + Math.sin(p) * 0.011 * s + eyes.lagYaw * 0.12, this.gy + low * seat[k + 1]! - Math.abs(Math.cos(p)) * 0.014 * s - this.down * 0.42 - h.thud * 0.05 + Math.sin(this.engine.time * 1.7) * 0.003, 0.01 * s + this.gz);
    this.rig.rotation.set(-eyes.lagPitch * 0.8 - this.down * 0.5 - this.run * 0.07, -eyes.lagYaw * 0.9, clamp(eyes.lagYaw * 0.7, -0.08, 0.08) + this.run * 0.08);
    if (this.blow >= 0) {
      this.blow += dt; if (this.since >= 0 && this.blow > HIT) this.since += dt; if (this.blow > 0.66) this.blow = -1;
      const k = this.since > 0 ? bounce(this.since) : 0, m = this.past += ((this.since < 0 ? carry(this.blow - HIT - 0.02) : 0) - this.past) * ease(this.since < 0 ? 60 : 30, dt);
      this.rig.position.x -= m * 0.05; this.rig.position.y += k * 0.035 - m * 0.02; this.rig.position.z += k * 0.07; this.rig.rotation.x += k * 0.16 - m * 0.05; this.rig.rotation.z += m * 0.1;
    } else this.past = 0;
    if (this.nudge) { // резко туда, мягко обратно
      const t = this.jolt += dt, r = this.rig; if (t >= 0.5) this.nudge = 0; else { const u = Math.min(1, t / 0.07), k = u * u * (3 - 2 * u) * (1 - clamp((t - 0.09) / 0.41, 0, 1)) ** 2;
        if (this.nudge === 3) { r.position.x -= 0.012 * k; r.position.z += 0.022 * k; r.rotation.z += 0.05 * k; } else if (this.nudge === 6) { r.position.x += 0.055 * k; r.position.y -= 0.03 * k; r.position.z += 0.04 * k; r.rotation.z -= 0.14 * k; } else { const q = Math.sin(t * 58) * k; r.position.y += 0.006 * q - 0.008 * k; r.rotation.x += 0.02 * q; } } }
    { const on = saw && !!this.along && !!this.grab; if (fresh) this.lay = on ? 1 : 0; else if (!hide && !swap) this.lay += ((on ? 1 : 0) - this.lay) * ease(on ? 14 : 6, dt); this.place(on, fresh, dt); } // за кадром ставим сразу, на виду ведём плавно
  }
  /** Полотно лежит на стволе: зубья на луче взгляда к пропилу. */
  private place(on: boolean, fresh: boolean, dt: number): void {
    if (this.lay < 0.003) { this.lay = this.swung = 0; this.around.reset(); return; }
    const c = this.engine.camera, t = this.mark, inv = c.getWorldQuaternion(turn).invert();
    if (on) { t.copy(this.grab!).applyQuaternion(inv); t.z = Math.min(t.z, -0.3); this.way.copy(this.along!).applyQuaternion(inv); if (this.way.z > 0) this.way.negate(); }
    const z = this.axis.copy(this.way).negate(), x = this.side.set(0, 1, 0).applyQuaternion(inv).cross(z).normalize(), y = this.teeth.crossVectors(z, x);
    this.rest.setFromRotationMatrix(this.basis.makeBasis(x, y, z)).multiply(this.tilt.copy(BLADE).invert()); this.base.identity().slerp(this.rest, LAY).multiply(SHOW);
    const d = clamp(-t.z, 0.85, 1.4), q = d * TAN / Math.tan(c.fov * Math.PI / 360) / -t.z, tx = clamp(t.x * q, -0.9, 0.9), ty = clamp(t.y * q, -0.8, 0.8); // ствол сбоку: рука уходит за край, а не улетает на метры
    if (on) {
      const n = this.beside.length; while (this.body.length < n) this.body.push({ at: new Vector3(), r: 0 }); this.body.length = n; for (let i = 0; i < n; i++) { const b = this.body[i]!, o = this.beside[i]!; b.at.copy(o.at).applyQuaternion(inv); b.r = o.r; }
      const past = this.around.update(this.side.set(tx, ty, -d), this.dir.copy(EDGE).applyQuaternion(this.base), this.body, TAN / Math.tan(c.fov * Math.PI / 360), dt); this.swung += ((past ? 1 : 0) - this.swung) * (fresh ? 1 : ease(7, dt));
    }
    this.tilt.slerpQuaternions(this.base, this.past3.setFromAxisAngle(ACROSS, droop(ty)).multiply(ROLL), this.swung); this.rest.identity().slerp(this.tilt, this.lay);
    const p = this.teeth.copy(TEETH).applyQuaternion(this.rest), r = this.rig, k = this.lay;
    r.position.x += (tx - p.x - this.gx) * k; r.position.y += (ty - p.y - this.gy) * k; r.position.z += (-d - p.z - this.gz) * k; r.quaternion.premultiply(this.rest);
    // Левая в этом деле свободна и ждёт под кадром. Рука с пилой поднимает и её: опускаем обратно, на столько же и с запасом.
    const l = this.view.root.getObjectByName('hand_l'); if (l?.parent) { this.free = l; this.was.copy(l.position); l.position.add(this.side.set(0, -0.5 * k, 0).applyQuaternion(c.getWorldQuaternion(turn)).applyQuaternion(l.parent.getWorldQuaternion(this.tilt).invert())); }
  }
  dispose(): void { this.engine.drop(this.rig); this.view.dispose(); }
}
