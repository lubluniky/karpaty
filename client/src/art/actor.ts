/** Живые: скелет, клипы по именам AnimState, плавные переходы, взгляд, рассыпание, упрощение вдали. */
import { AnimationMixer, Group, LoopOnce, LoopRepeat, Object3D, Quaternion, ShaderChunk, Skeleton, SkinnedMesh, Sphere, Vector3, type AnimationAction, type Bone, type BufferGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { AnimNames } from '../net/proto.gen.ts';
import { model, type Model } from './assets.ts';
import { createBeacon } from './beacon.ts';
import { Luggage } from './luggage.ts';
import { swap } from './surface.ts';
import type { Lod, MonsterView, PartnerView } from './types.ts';

/** Играются один раз и замирают на последнем кадре; дальше состояние меняет сервер. */
const ONCE = new Set(['attack', 'hit', 'die', 'dodge', 'throw', 'down', 'gather', 'wake', 'shoot']);
/** Нет своего клипа — ближайший по смыслу. */
const NEAR: Record<string, string> = { run: 'walk', gallop: 'run', crawl: 'gallop', climb: 'gallop', hang: 'climb', bang: 'attack', chop: 'attack', stoke: 'chop', pull: 'gather', build: 'gather', revive: 'gather', warm: 'crouch', carry: 'walk', flee: 'run', stare: 'idle', peek: 'stare', beckon: 'idle', point: 'idle', sleep: 'sit', wake: 'sit', down: 'die', stunned: 'hit', aim: 'idle', shoot: 'aim', cheer: 'idle', special: 'idle', crouch: 'idle', sit: 'idle' };
/** С какой скоростью, м/с, снят шаг, если в json модели не сказано. */
const PACE: Record<string, number> = { walk: 1.4, run: 4.2, gallop: 6.5, crawl: 1.2, carry: 1.2, flee: 5 };
const FADE = 0.18, q = new Quaternion(), v = new Vector3(), UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0);

/** Облики: файлы вид-1, вид-2… с "share" в json. В них только сетка, остальное общее с основной моделью. */
const LOOKS: Record<string, number> = { faceless: 4 };
/** Кого собрали заранее, те разобрали облики по кругу: на репетиции (game/cast.ts) видеокарта видит все. Сфера одна на сетку: считать её по костям дорого. */
let born = 0; const round = new WeakMap<BufferGeometry, Sphere>();
/** Клип down кладёт вперёд, таз в LAY метрах от ступней. Тело отъезжает назад, пока падает: место существа — под поясом, там же подсказка, и в узком вагоне лежащий меньше лезет в стену. RISE — за сколько секунд встаёт. */
const LAY = 0.75, RISE = 1.1;
/** Чемодан держат, пока стоят на двух ногах. */
const CARRY = new Set(['idle', 'stare', 'walk', 'peek', 'hit']);
interface Moving { [clip: string]: number }
interface Look { lods: Object3D[][]; scale: number; pace: Moving; /** своя сетка облика; у основного она уже в теле */ on: Group | null }
/** Поза по битам State, когда слов Anim мало. clip null — решает anim; gaze — можно ли смотреть на того, кого дал look. Готовые константы, без мусора. */
export interface Pose { clip: string | null; gaze: boolean }
export type Words = (state: number, value: number) => Pose;
export class Actor implements MonsterView, PartnerView {
  readonly root = new Group();
  /** Пока модель едет, на этом месте ничего: создавать лучше после preloadArt. */
  ready = false;
  /** Огонь в руке (info.light): свет к нему вешает игра, маяк издалека уже висит. */
  lamp: { bone: Object3D; offset: readonly [number, number, number]; color: string } | null = null;
  private mixer: AnimationMixer | null = null; private readonly acts = new Map<string, AnimationAction>(); private cur: AnimationAction | null = null; private name = '';
  private want = 0; private seq = -1; private speed = 0; private skip = 0; private owed = 0; private lods: Object3D[][] = []; private lod: Lod = 0; private gone = false;
  private head: Object3D | null = null; private readonly clean = new Map<Object3D, Quaternion>(); private readonly bones = new Map<string, Object3D>(); private readonly gaze = new Vector3(); private hasGaze = false; private yaw = 0; private pitch = 0; private tilt = 0;
  private eyes: { l?: Object3D; r?: Object3D; ll?: Object3D; lr?: Object3D; shut: number } = { shut: 0 }; private blink = 2; private dart = 0; private ex = 0; private ey = 0;
  private readonly dissolve = { value: 0 }; private pace: Moving = PACE; private solo: ReadonlySet<string> = ONCE; private pose: Pose | null = null; private tall = 1.6; private held: Object3D | null = null; private readonly mine: MeshStandardMaterial[] = [];
  /** Сколько ещё вставать, с. */ private rise = 0; private settled = false;
  private body: Group | null = null; private readonly looks: (Look | null)[] = []; private look0 = born++; private shown = -1; private bag: Luggage | null = null; private cased = false;
  constructor(private readonly id: string, private readonly items?: (id: string) => Object3D, private readonly tint?: Record<string, number>, private readonly words?: Words) { if (words) this.mark = (state, value) => { this.pick(words(state, value)); }; void model(id).then((m) => { if (m && !this.gone) this.dress(m); }); }

  private dress(m: Model): void {
    const o = clone(m.root) as Group; this.pace = { ...PACE, ...(m.info.pace as Moving | undefined) }; const seen = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    // Разовый клип у каждой модели свой: у безбилетника stare по кругу, у Стрілочника он поднимает фонарь один раз и держит.
    const once = Object.entries((m.info.clips ?? {}) as Record<string, { loop?: boolean }>).filter(([, c]) => c.loop === false); if (once.length) this.solo = new Set([...ONCE, ...once.map(([n]) => n)]); if (this.words && typeof m.info.height === 'number') this.tall = m.info.height * 0.86;
    o.traverse((n) => {
      if ((n as { isBone?: boolean }).isBone || /^socket/.test(n.name)) this.bones.set(n.name, n);
      const s = n as SkinnedMesh; if (!(n as Mesh).isMesh) return;
      const k = /lod(\d)/.exec(n.name)?.[1] ?? /lod(\d)/.exec(n.parent?.name ?? '')?.[1]; (this.lods[Number(k ?? 0)] ??= []).push(n); if (k) n.visible = k === '0';
      s.frustumCulled = true; const src = s.material as MeshStandardMaterial; let c = seen.get(src); if (!c) { seen.set(src, c = src.alphaTest > 0 ? src.clone() : dissolving(src, this.dissolve, !!m.info.shade)); const t = this.tint?.[src.name]; if (t !== undefined) c.color.set(t); this.mine.push(c); } s.material = c;
    });
    // Поза уходит далеко от покоя (прыжок, стена), поэтому коробка с запасом. Кости должны стоять на местах, иначе шар уедет и живой пропадёт из кадра.
    o.updateMatrixWorld(true); o.traverse((n) => { const s = n as SkinnedMesh; if (s.isSkinnedMesh) { s.computeBoundingSphere(); if (s.boundingSphere) s.boundingSphere.radius *= 1.5; } });
    const b = this.bones, f = m.info.face as { blink?: number } | undefined; this.eyes = { l: b.get('eye_l'), r: b.get('eye_r'), ll: b.get('lid_l'), lr: b.get('lid_r'), shut: f?.blink ?? 0 };
    const li = m.info.light as { bone: string; offset: [number, number, number]; color: string } | undefined, lb = li && b.get(li.bone); if (li && lb) { this.lamp = { bone: lb, offset: li.offset, color: li.color }; createBeacon(lb, li.offset, li.color); }
    this.head = b.get('head') ?? null; for (const n of this.words ? ['chest', 'neck', 'head'] : ['head', 'eye_l', 'eye_r', 'lid_l', 'lid_r']) { const x = b.get(n); if (x) this.clean.set(x, x.quaternion.clone()); } this.mixer = new AnimationMixer(o);
    for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c));
    this.root.add(o); this.ready = true; const w = this.want; this.want = -1; this.setState(w, this.speed); if (this.settled) this.settle(); if (this.held) this.hang(this.held);
    this.body = o; const n = LOOKS[this.id]; if (!n) return; this.looks[0] = { lods: this.lods, scale: 1, pace: this.pace, on: null }; this.shown = 0; this.wear();
    for (let i = 1; i < n; i++) void model(`${this.id}-${i}`).then((l) => { if (!l || this.gone) return; this.looks[i] = this.fit(l); this.wear(); });
  }
  /** Облик по номеру существа: у обоих игроков одно и то же. Можно звать до загрузки и на каждом появлении из пула. */
  setLook(id: number): void { this.look0 = Math.abs(Math.trunc(id)); this.wear(); }
  private wear(): void {
    const n = this.look0 % (LOOKS[this.id] ?? 1), l = this.looks[n], b = this.body; if (!b || !l || n === this.shown) return; const old = this.looks[this.shown]; this.shown = n;
    for (const a of this.lods) for (const o of a) o.visible = false; old?.on?.removeFromParent(); if (l.on) b.add(l.on);
    this.lods = l.lods; this.pace = l.pace; b.scale.setScalar(l.scale);
    this.lods.forEach((a, i) => { for (const o of a) o.visible = i === Math.min(this.lod, this.lods.length - 1); });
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
      const o = new SkinnedMesh(s.geometry, mat); o.name = s.name; o.visible = false; o.castShadow = o.receiveShadow = true; o.bind(k, s.bindMatrix); o.boundingSphere = r.clone(); on.add(o);
      const at = /lod(\d)/.exec(n.name)?.[1] ?? /lod(\d)/.exec(n.parent?.name ?? '')?.[1]; if (at) (lods[Number(at)] ??= []).push(o); else { this.body!.add(o); o.boundingSphere.radius += 0.8; this.bag = new Luggage(o, this.bones.get('hand_r')!); this.show(); }
    });
    return { lods, scale: Number(m.info.size ?? 1), pace: { ...PACE, ...(m.info.pace as Moving | undefined) }, on };
  }
  setState(anim: number, speed: number): void {
    this.speed = speed; const a = anim & 127; if (anim === this.seq && a === this.want) return; this.seq = anim; this.want = a; if (!this.mixer) return;
    let n: string | undefined = this.pose?.clip ?? AnimNames[a] ?? 'idle'; for (let i = 0; i < 6 && n && !this.acts.has(n); i++) n = NEAR[n]; const act = this.acts.get(n ?? 'idle') ?? this.acts.values().next().value; if (!act) return;
    // Встаёт с земли: тот же клип назад, и только потом то, чего просят. Упал снова, не успев встать, — ложится с того же места.
    if (this.rise > 0) { if (n === 'down') this.rise = 0; return; }
    if (this.name === 'down' && this.cur && n !== 'down') { this.rise = RISE; const c = this.cur; c.time = c.getClip().duration; c.paused = false; c.enabled = true; return; }
    const once = this.solo.has(n ?? ''); if (act === this.cur && !once) return;
    act.reset(); act.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); act.clampWhenFinished = once; act.enabled = true; act.setEffectiveWeight(1).play(); if (this.cur && this.cur !== act) this.cur.crossFadeTo(act, once ? 0.08 : FADE, false); this.cur = act; this.name = n ?? 'idle'; this.show();
  }
  /** Разовый клип сразу на последний кадр: вошёл в видимость, а человек уже лежит. */
  settle(): void { this.settled = !this.mixer; if (this.cur && this.solo.has(this.name)) this.cur.time = this.cur.getClip().duration; }
  /** State и Value существа. Есть только у тех, у кого есть words: по нему игра отличает, чей взгляд ведёт сервер. */
  readonly mark?: (state: number, value: number) => void;
  private pick(w: Pose): void { const old = this.pose; if (w === old) return; this.pose = w; if (!w.gaze) this.hasGaze = false; if (w.clip === (old?.clip ?? null)) return; this.seq = -1; this.setState(this.want, this.speed); }
  update(dt: number, lod: Lod): void {
    if (!this.mixer) return;
    if (lod !== this.lod) { this.lod = lod; for (let i = 0; i < this.lods.length; i++) { const on = i === Math.min(lod, this.lods.length - 1); for (const o of this.lods[i] ?? []) o.visible = on; } }
    // Вдали хватает 20 и 12 кадров движения в секунду.
    this.owed += dt; if (this.skip-- > 0) return; this.skip = lod === 0 ? 0 : lod === 1 ? 2 : 4; const d = this.owed; this.owed = 0;
    const p = this.pace[this.name]; if (this.cur) this.cur.timeScale = this.rise > 0 ? -this.cur.getClip().duration / RISE : this.name === 'crouch' && this.speed < 0.2 ? 0 : p ? Math.min(2.2, Math.max(0.35, this.speed / p)) : 1;
    if (this.rise > 0 && (this.rise -= d) <= 0) { this.rise = 0; this.name = ''; this.seq = -1; this.setState(this.want, this.speed); }
    if (this.body) { const c = this.cur, t = c && this.name === 'down' ? Math.min(1, c.time / (c.getClip().duration * 0.7)) : 0; this.body.position.z = -LAY * t * t * (3 - 2 * t); }
    // three пишет в кость, только когда значение клипа изменилось. Взгляд мы домножаем сверху, поэтому сперва возвращаем чистую позу, иначе поворот копится.
    for (const [o, r] of this.clean) o.quaternion.copy(r); this.mixer.update(d); for (const [o, r] of this.clean) r.copy(o.quaternion);
    this.turn(d); if (lod === 0 && this.eyes.l) this.face(d); this.bag?.update(d);
  }
  private turn(dt: number): void {
    const h = this.head; if (!h || (!this.hasGaze && Math.abs(this.yaw) + Math.abs(this.pitch - this.tilt) < 1e-3 && this.tilt === 0)) return; let y = 0, p = this.tilt;
    if (this.hasGaze) { v.copy(this.gaze); v.y -= this.tall; const m = this.words ? 1.75 : 1.35; y = Math.max(-m, Math.min(m, Math.atan2(v.x, v.z))); p = Math.max(-0.7, Math.min(0.7, Math.atan2(v.y, Math.hypot(v.x, v.z)))); }
    const k = 1 - Math.exp(-dt * (this.words && this.hasGaze ? 11 : 3.2)); this.yaw += (y - this.yaw) * k; this.pitch += (p - this.pitch) * k; let own = this.yaw;
    // У кого поворот головы — событие, у того он рывком и всем верхом: 40° берут шея и голова, остальное грудь, иначе на шее скрутка.
    if (this.words) { const c = this.bones.get('chest'), n = this.bones.get('neck'), far = Math.sign(own) * Math.max(0, Math.abs(own) - 0.7); if (c) { c.quaternion.premultiply(q.setFromAxisAngle(UP, far)); own -= far; } if (n) { n.quaternion.premultiply(q.setFromAxisAngle(UP, own * 0.4)); own *= 0.6; } }
    h.quaternion.premultiply(q.setFromAxisAngle(UP, own)); h.quaternion.multiply(q.setFromAxisAngle(RIGHT, -this.pitch));
  }
  /** Живые глаза: мелкие скачки взгляда и моргание раз в 2–6 секунд. */
  private face(dt: number): void {
    const e = this.eyes; if ((this.dart -= dt) < 0) { this.dart = 0.4 + Math.random() * 2.2; this.ex = (Math.random() - 0.5) * 0.12; this.ey = (Math.random() - 0.5) * 0.24; }
    for (const o of [e.l, e.r]) if (o) o.quaternion.multiply(q.setFromAxisAngle(UP, this.ey)).multiply(q.setFromAxisAngle(RIGHT, this.ex));
    if ((this.blink -= dt) < -0.16) this.blink = 2 + Math.random() * 4; const k = this.blink < 0 ? Math.sin(-this.blink / 0.16 * Math.PI) * e.shut : 0; if (k) for (const o of [e.ll, e.lr]) if (o) o.quaternion.multiply(q.setFromAxisAngle(RIGHT, k));
  }
  look(at: Vector3 | number | null): void { if (typeof at === 'number') { this.tilt = at * 0.7; return; } this.hasGaze = at !== null && (!this.words || !!this.pose?.gaze); if (at) this.gaze.copy(at); }
  setDissolve(k: number): void { this.dissolve.value = k; this.root.visible = k < 0.999; if (k === 0 && this.bag) { this.cased = false; this.bag.clear(); } }
  socket(name: string): Object3D | null { return this.bones.get(`socket_${name}`) ?? this.bones.get(name) ?? null; }
  setItem(item: string | null): void { this.held?.removeFromParent(); this.held = item && this.items ? this.items(item) : null; if (this.held) this.hang(this.held); }
  private hang(o: Object3D): void { this.socket('hand_r')?.add(o); }
  setLight(on: boolean): void { this.held?.traverse((o) => { if (o.name.startsWith('glow')) o.visible = on; }); }
  dispose(): void { this.gone = true; this.mixer?.stopAllAction(); this.root.removeFromParent(); this.root.clear(); for (const m of this.mine) m.dispose(); }
}

/** Порог рассыпания лежит в альфе карты цвета: 0 исчезает первым. При нуле проверка ничего не выбрасывает. */
function dissolving(src: MeshStandardMaterial, u: { value: number }, shade: boolean): MeshStandardMaterial {
  const m = src.clone(); m.transparent = false; if (!m.map) return m;
  m.onBeforeCompile = (p) => {
    p.uniforms.uDissolve = u;
    p.fragmentShader = swap(p.fragmentShader, [
      ['#include <common>', '#include <common>\nuniform float uDissolve;'],
      ['#include <map_fragment>', 'vec4 zMap = texture2D( map, vMapUv );\nif ( zMap.a < uDissolve ) discard;\ndiffuseColor.rgb *= zMap.rgb * ( 1.0 - 0.85 * smoothstep( uDissolve + 0.09, uDissolve, zMap.a ) * step( 0.001, uDissolve ) );'],
      // "shade": 1 в json модели: альфа цвета вершин гасит лампы, но не фонарь. Лицо под козырьком чёрное, пока на него не посветят.
      ...(shade ? [['#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', (a) => `${a}\n#ifdef USE_COLOR_ALPHA\ndirectLight.color *= vColor.a;\n#endif\n`)] as [string, string]] : []),
    ]);
  };
  m.customProgramCacheKey = () => shade ? 'actor-shade' : 'actor-1'; return m;
}
