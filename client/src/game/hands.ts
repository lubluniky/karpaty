/** Руки: отставание от взгляда, шаг, дыхание, смена предмета. Свой угол 50° и глубину даёт движок (engine.hold), координаты — в осях камеры. */
import { Object3D, Quaternion, Vector3, type Mesh, type MeshStandardMaterial } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Art, HandsView } from './art.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { clamp, ease } from './math.ts';

/** Сколько длится движение руки, с. Герой уже свободен, а рука дотягивает рычаг до конца. */
const ONCE: Record<number, number> = { [Anim.chop]: 0.62, [Anim.attack]: 0.62, [Anim.pull]: 0.8, [Anim.stoke]: 0.95, [Anim.gather]: 0.65 };
/** Делается пустой рукой: вещь на это время убираем. В топку летит полено, что бы ни было в руках: дрова берут из сумки. На щит и доски рука берёт свой инструмент, см. job. */
const BARE = new Set<number>([Anim.pull, Anim.gather, Anim.stoke, Anim.build, Anim.revive, Anim.down, Anim.climb]);
/** За сколько вещь уходит под кадр перед делом пустой рукой, с. Исчезнуть или появиться на виду она не может, а само движение эти доли секунды догоняет: удар и рычаг приходятся на то же мгновение. */
const TUCK = 0.1, RISE = 0.12, SWAP = 0.16, smooth = (k: number): number => k * k * (3 - 2 * k);
/** Место вещи в покое, м в осях камеры: iPad x, y, телефон x, y. Подобрано по снимкам tools/qa/hands.mjs: вещь видна, кнопки свободны, середина экрана пустая. */
const SEAT: Record<string, readonly number[]> = {
  axe: [0, -0.045, -0.03, -0.04], flashlight: [0, 0, -0.08, 0], ticket_left: [-0.04, 0, -0.06, 0], ticket_right: [0.03, 0, 0.04, 0], wood: [-0.03, 0.03, 0, 0.03], bandage: [-0.05, 0.03, -0.08, 0.03],
  saw: [0.03, 0.01, 0.04, 0.01], lantern: [0, 0.06, -0.08, 0.06], spare_lamp: [0, 0.06, -0.08, 0.06], tin: [-0.05, 0.02, -0.09, 0.02], flare: [-0.05, -0.03, -0.06, -0.05], crowbar: [-0.06, 0, -0.03, 0],
}, NONE = [0, 0, 0, 0] as const;

/** Где кулак в клипе pull, пока держит рычаг (0,15–0,50 с), м. */
const GRIP = [0.035, -0.005, 0.56] as const, turn = new Quaternion();
/** Билет читают вслух, а лампы обычно за ним: картон чуть просвечивает, иначе лицо чёрное. Материал свой, чтобы не засветить соседей по набору. */
export const paper = (o: Object3D): void => {
  const m = o as Mesh, src = m.material as MeshStandardMaterial | undefined; if (!m.isMesh || !src?.isMeshStandardMaterial || m.userData.paper) return; m.userData.paper = true;
  const c = src.clone(); c.defines = { ...src.defines }; c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey; c.emissiveMap = c.map; c.emissive.set(0xffffff); c.emissiveIntensity = 0.16; m.material = c;
};

type Jacket = 'mustard' | 'navy';
export class Hands {
  /** Куда тянется рука к рычагу: точка от глаз, в осях мира. null — рычага нет. */ grab: Vector3 | null = null; private readonly to = new Vector3(); private gx = 0; private gy = 0;
  /** Инструмент на время работы: пила у верстака, молоток у окна. Топор в это время убран. */ job: 'saw' | 'hammer' | null = null;
  /** Кнопки слева: вещь к ним не двигаем. */ lefty = false;
  view: HandsView; private jacket: Jacket = 'mustard'; private meshes = 0; private count = 0; private readonly tally = (o: Object3D) => { if ((o as Mesh).isMesh) this.count++; }; private until = 0; private readonly rig = new Object3D(); private item: string | null | undefined; private down = 1; private next: string | null = null; /** Что должно быть в руке и что в ней видно сейчас. */ private hand: string | null | undefined; private shown: string | null | undefined; private tuck = 0; private rise = 1; private fall = 0; private todo = -1; private pace = 0; private anim = -1; private run = 0; private busy = 0;
  constructor(private readonly engine: Engine, private readonly art: Art) { this.view = art.createHands(this.jacket); this.rig.rotation.order = 'YXZ'; this.rig.add(this.view.root); engine.hold(this.rig); }
  set(item: string | null): void { this.next = item; }
  /** Куртку герой выбирает после загрузки: руки берём заново, модель и шейдеры те же. */
  wear(j: Jacket): void {
    if (j === this.jacket) return; this.jacket = j; this.view.dispose(); this.view = this.art.createHands(j); this.rig.add(this.view.root); this.item = undefined; this.anim = -1; this.until = this.tuck = 0; this.meshes = 0;
  }
  /** Начать движение todo (−1 — прежнее) с вещью hand. Вещь другая — сначала убираем руку вниз. */
  private start(todo: number, hand: string | null, pace: number): void {
    const log = hand === 'wood' && hand !== this.item && !this.shown; this.todo = todo; this.hand = hand; this.pace = pace;
    if (hand !== this.shown && !log && this.down < 0.9) { if (this.tuck <= 0) this.tuck = TUCK; return; }
    this.tuck = 0; this.show();
  }
  private show(): void {
    if (this.hand !== this.shown) { this.shown = this.hand; this.view.setItem(this.hand ?? null); } if (this.todo >= 0) this.view.setState(this.todo, this.pace); this.todo = -1;
  }
  update(dt: number, h: Hero, eyes: Eyes): void {
    if (this.item === undefined) { this.item = this.hand = this.shown = this.next; this.view.setItem(this.item); }
    const swap = this.next !== this.item, tuck = this.tuck > 0; if (!swap) { this.down += ((tuck || (h.hop >= 0 && !h.rung) ? 1 : 0) - this.down) * ease(9, dt); this.fall = 0; } else { this.fall += dt; this.down = Math.max(this.down, smooth(clamp(this.fall / SWAP, 0, 1))); }
    // Уход под кадр и подъём плавные: разгон и торможение, без скачка в первом кадре.
    if (tuck) this.down = Math.max(this.down, smooth(clamp(1 - (this.tuck - dt) / TUCK, 0, 1))); else if (this.rise < RISE && !swap) { this.rise += dt; this.down = 1 - smooth(clamp(this.rise / RISE, 0, 1)); }
    if (swap && this.down > 0.92) { this.item = this.hand = this.next; this.until = this.tuck = 0; this.rise = 1; this.show(); }
    if (this.tuck > 0 && (this.tuck -= dt) <= 0) { const log = this.hand === 'wood' && this.item !== 'wood'; this.down = log ? 0 : 1; this.rise = log ? RISE : 0; this.show(); this.view.cut?.(); /* полено клип сам поднимает из-под кадра */ this.view.update(TUCK); }
    const a = h.rung ? Anim.climb : h.anim & 127, seq = a | (h.beat & 0xffff) << 8, calm = a === Anim.idle || a === Anim.walk || a === Anim.run || a === Anim.crouch;
    // Пилят долго, а движение приходит одно: ход пилы повторяем, пока герой держит дело.
    const plank = a === Anim.build && this.job === 'saw', saw = plank || (a === Anim.pull && this.item === 'saw' && !swap); if (saw && seq === this.anim && this.tuck <= 0 && this.until <= dt) { this.until = ONCE[Anim.chop]! + dt; this.view.setState(Anim.chop, 0); }
    const over = this.until > 0 && (this.until -= dt) <= 0;
    if (seq !== this.anim && !(calm && this.until > 0)) {
      this.anim = seq; this.until = ONCE[saw ? Anim.chop : a] ?? 0; const log = a === Anim.stoke && this.item !== 'wood', bare = log || (BARE.has(a) && !!this.item && !(saw || a === Anim.stoke));
      this.start(saw ? Anim.chop : a === Anim.crouch ? Anim.walk : a, log ? 'wood' : plank ? 'saw' : a === Anim.build && this.job === 'hammer' ? 'hammer' : bare ? null : this.item, h.rung || h.speed);
    } else if (over && this.hand !== this.item) this.start(-1, this.item, 0);
    // Клипы montage сняты для середины экрана. В покое вещь уходит на своё место из SEAT, на дело рука возвращается туда, где её снимали.
    const act = (h.busy || this.until > 0) && (h.hop < 0 || h.rung !== 0); this.busy += ((act ? 1 : 0) - this.busy) * ease(act ? 22 : 5, dt); const low = 1 - this.busy, seat = SEAT[this.item ?? ''] ?? NONE, k = this.engine.camera.aspect > 1.9 ? 2 : 0;
    // К рычагу кисть приходит туда, где он на экране: у рук угол свой, поэтому сводим по лучу взгляда.
    const c = this.engine.camera, pull = a === Anim.pull && !saw && this.until > 0;
    if (pull && this.grab) { const t = this.to.copy(this.grab).applyQuaternion(c.getWorldQuaternion(turn).invert()), q = GRIP[2] * Math.tan(25 * Math.PI / 180) / Math.tan(c.fov * Math.PI / 360) / Math.max(0.3, -t.z), e = ease(18, dt); this.gx += (clamp(t.x * q - GRIP[0], -0.25, 0.25) - this.gx) * e; this.gy += (clamp(t.y * q - GRIP[1], -0.25, 0.25) - this.gy) * e; }
    else if (!pull) { const e = ease(8, dt); this.gx -= this.gx * e; this.gy -= this.gy * e; }
    this.view.update(dt); this.count = 0; this.rig.traverse(this.tally); if (this.count !== this.meshes) { this.meshes = this.count; this.engine.hold(this.rig); if (this.item?.startsWith('ticket')) this.rig.getObjectByName(this.item)?.traverse(paper); } // модель и вещь приезжают позже: им тоже нужен угол рук, и тени от них быть не должно
    const s = eyes.sway, p = eyes.phase; this.run += ((h.speed > 4.4 ? 1 : 0) - this.run) * ease(6, dt);
    this.rig.position.set(this.gx + low * (this.lefty ? Math.max(0, seat[k]!) : seat[k]!) + Math.sin(p) * 0.011 * s + eyes.lagYaw * 0.12, this.gy + low * seat[k + 1]! - Math.abs(Math.cos(p)) * 0.014 * s - this.down * 0.42 - h.thud * 0.05 + Math.sin(this.engine.time * 1.7) * 0.003, 0.01 * s);
    this.rig.rotation.set(-eyes.lagPitch * 0.8 - this.down * 0.5 - this.run * 0.07, -eyes.lagYaw * 0.9, clamp(eyes.lagYaw * 0.7, -0.08, 0.08) + this.run * 0.08);
  }
  dispose(): void { this.engine.drop(this.rig); this.view.dispose(); }
}
