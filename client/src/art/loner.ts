/**
 * Loner: фигура, которую игрок уже видел издали. Сетка и карты — основного безликого (облик 0, те же объекты в памяти), клипы свои (assets/models/loner.glb, собирает src/loner/build.py).
 * Чужих клипов у него нет нарочно: у безликого stare, idle и walk с рывками, а этот медленный. Не тает и не поворачивается рывком.
 */
import { Group, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { Actor, type Pose, type Words } from './actor.ts';
import { model, type Model } from './assets.ts';
import { shared } from '../engine/shared.ts';
import { getFx } from './fx/index.ts';
import type { Lod } from './types.ts';

/** Биты State: держит, протягивает. */
const HOLDS = 1, GIVES = 2;
const IDLE: Pose = { clip: 'idle', gaze: false }, HELD: Pose = { clip: null, gaze: false }, GIVE: Pose = { clip: 'give', gaze: false }, LOWER: Pose = { clip: 'lower', gaze: false, next: 'idle' };
/** Сколько ещё видно вещь после того, как State погас: у того, кто берёт, она появляется через столько же. Рывка нет, пустого мига тоже. */
const PASS = 0.45;
/** Пустая рука опускается, только если перед этим была протянута; поэтому слова помнят прошлое состояние. С HELD клип выбирает Anim: walk — идёт, stare — стоит, в обоих вещь в руке. */
export class LonerWords {
  private now = 0; private was = 0; private left = 0;
  readonly say: Words = (state) => { if (state !== this.now) { this.was = this.now; this.now = state; if (this.was & HOLDS && !(state & HOLDS)) this.left = PASS; } return state & GIVES ? GIVE : state & HOLDS ? HELD : this.was & GIVES ? LOWER : IDLE; };
  /** Берут из руки: 1 — ещё его, 0 — отпустил. */
  get grip(): number { return this.now & HOLDS ? 1 : this.left / PASS; }
  /** Видна ли вещь в руке. */
  shows(dt: number): boolean { this.left = Math.max(0, this.left - dt); return (this.now & HOLDS) !== 0 || this.left > 0; }
}
/** Поворот: сервер ставит угол сразу, на углах пути это 90°. Тело догоняет: рад/с не больше, и мягко у цели. */
const SPIN = 2.1, EASE = 5;
/** Пальто мокрое: с подола и рукавов капает, капель в секунду. */
const DRIPS = 8, WET = ['coat_f2_l', 'coat_f2_r', 'coat_s2_l', 'coat_s2_r', 'coat_b2_l', 'coat_b2_r', 'coat_b2_l', 'hand_l'], v = new Vector3(), at = new Vector3();

let made: Promise<Model | null> | null = null;
const load = (): Promise<Model | null> => made ??= (async () => {
  const [own, like] = await Promise.all([model('loner'), model('faceless')]); if (!own || !like) return null;
  let far = 0; own.root.traverse((o) => { const b = o.name && like.root.getObjectByName(o.name); if (b) far = Math.max(far, b.position.distanceTo(o.position)); }); if (far > 0.002) console.error(`loner: у faceless сдвинулись кости (${(far * 1000).toFixed()} мм), запусти assets/models/src/loner/rebuild`);
  return { root: like.root, clips: own.clips, batch: null, info: { ...like.info, ...own.info } };
})();
/** Вещь светлая, её видно через всю комнату: у этой копии свой материал. Остальные такие же вещи в игре остаются как были. */
/** Пока он идёт и протягивает, светится полностью; пока берут, свечение уходит в ноль: у половины в руке vira (src/vira/paint.py) его нет, и под слабой тёплой лампой тон прыгал. */
const GLOW = [0.2, 0.16, 0.08] as const;
function bright(o: Object3D, mine: MeshStandardMaterial[]): void { o.traverse((n) => { const m = n as Mesh; if (!m.isMesh) return; const src = m.material as MeshStandardMaterial, c = src.clone(); c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey; c.color.multiplyScalar(2.8); c.emissive.setRGB(...GLOW); m.material = c; mine.push(c); }); }
interface Card { bone: string; at: [number, number, number]; turn: [number, number, number, number] }

export class Loner extends Actor {
  private readonly card = new Group(); private spun: number | null = null; private drops = 0; private readonly paper: MeshStandardMaterial[] = [];
  constructor(item: (id: string, then: (o: Object3D) => void) => Object3D, private readonly words5 = new LonerWords()) { super(load(), undefined, undefined, words5.say); this.card.visible = false; this.card.add(item('half', (o) => { bright(o, this.paper); })); }
  protected override dress(m: Model): void { super.dress(m); const c = m.info.card as Card; this.card.position.set(...c.at); this.card.quaternion.set(...c.turn); this.socket(c.bone)?.add(this.card); }
  override update(dt: number, lod: Lod): void {
    this.card.visible = this.words5.shows(dt); for (const m of this.paper) m.emissiveIntensity = this.words5.grip; super.update(dt, lod);      // к концу передачи тон тот же, что у бумаги в чужой руке
    const goal = this.root.rotation.y, d = Math.atan2(Math.sin(goal - (this.spun ??= goal)), Math.cos(goal - this.spun)); this.spun += Math.sign(d) * Math.min(Math.abs(d), Math.min(SPIN, Math.abs(d) * EASE + 0.05) * dt); if (this.body) this.body.rotation.y = this.spun - goal; if (lod === 0) this.drip(dt);
  }
  private drip(dt: number): void {
    const p = getFx().particles, r = (k: number): number => (p.rnd() * 2 - 1) * k; this.drops = Math.min(3, this.drops + dt * DRIPS * p.rnd() * 2);
    for (; this.drops >= 1; this.drops--) {
      const n = WET[Math.floor(p.rnd() * WET.length)]!, b = this.socket(n); if (!b) return; v.set(r(0.06), n === 'hand_l' ? -0.04 : -0.22, r(0.03)); b.localToWorld(v); const floor = this.root.getWorldPosition(at).y + shared.uOrigin.value.y; v.add(shared.uOrigin.value);
      p.spawn('drip', v.x, v.y, v.z, r(0.03), -0.1, r(0.03), 1, 1, floor + 0.01, p.frameOf(v));
    }
  }
  /** Он не тает: уходит из кадра целым. */
  override setDissolve(k: number): void { this.spun = null; super.setDissolve(k < 1 ? 0 : 1); }
}
