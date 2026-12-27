/**
 * Третий: игрок один сидит у чёрного окна, лампа моргнула, и в стекле за его спиной кто-то стоит. Обернулся — никого.
 * Фигуры в вагоне нет ни в одном кадре: её видит только зеркальный снимок, один на всю сцену. Дальше стекло рисует готовую картинку, поэтому кадр стоит столько же, сколько без неё.
 */
import { Matrix4, PerspectiveCamera, Quaternion, Vector3, Vector4, type Mesh, type MeshStandardMaterial, type Object3D, type PointLight, type SpotLight } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Glass, Pane } from '../world/glass/index.ts';
import type { Art, MonsterView } from './art.ts';

/** Мигание: секунда → яркость лампы. Снимок делаем в нулевой миг, при полном свете: в темноте отражение вышло бы чёрным. */
const COME: readonly (readonly [number, number])[] = [[0, 1], [0.03, 0.3], [0.08, 0.8], [0.13, 0.04], [0.4, 1]], GO: readonly (readonly [number, number])[] = [[0, 0.35], [0.07, 0.8], [0.12, 0.04], [0.34, 1]];
const DARK = 0.2, TALL = 1.78, /** Рама закрывает верх стекла. */ SASH = 0.09, FAR = 3.2, STEP = 0.1, WIDTH = 1024;
/** Спинка лавки над полом и от прохода; что над ней должно быть видно: голова и плечи. Штора выступает от стекла внутрь. */
const BACK = 1.15, AISLE = 0.3, BUST = 1.47, CURTAIN = 0.12;
const at = (l: readonly (readonly [number, number])[], t: number): number => { let k = 1; for (const [s, v] of l) if (t >= s) k = v; return k; };
const e = new Vector3(), d = new Vector3(), c = new Vector4(), size = new Vector3(), turn = new Quaternion(), back = new Matrix4();

type Guest = MonsterView & { ready?: boolean };
export interface Stage {
  /** Есть ли у стекла зеркало: без него снимать не во что. */ on: boolean;
  engine: Engine; art: Art; group: Object3D; glass: Glass; panes: readonly Pane[]; floor: number; z: readonly [number, number]; /** Плоскости спинок по борту: x, z. */ benches: readonly (readonly [number, number])[];
  /** Спрятать улицу и всех людей, кроме keep, сделать f и вернуть как было. */
  alone(f: () => void, keep: Object3D): void;
}
export class Third {
  private who: Guest | null = null; private pane: Pane | null = null; private free: () => boolean = () => true;
  private phase: 'off' | 'wait' | 'come' | 'stay' | 'go' = 'off'; private t = 0; private held = 0; private long = 0; private strength = 0;
  private readonly from = new Vector3(); private readonly spot = new Vector3(); private look = 0;
  /** Камера в осях вагона. Поезд уже сдвинут на этот кадр, а камера ещё нет: без last снимок отстал бы на шаг. */ private readonly last = new Matrix4(); private readonly cam = new Matrix4(); private readonly eye = new PerspectiveCamera();
  constructor(private readonly q: Stage) {}

  /** Он уже в стекле или вот-вот будет: другой гость за окном подождёт. */
  get busy(): boolean { return this.phase !== 'off' && this.phase !== 'wait'; }

  /**
   * С этого мига он может прийти: сам дождётся, пока игрок сядет у окна и посмотрит в него. wait — сколько секунд ждать, sec — сколько стоять.
   * free — рядом никого: напарник на своём экране ничего не увидит, и вдвоём сцена разваливается.
   */
  arm(window: string, sec: number, wait: number, free: () => boolean): boolean {
    const w = this.q.panes.find((x) => x.id === window); if (!w || !this.q.on || this.phase !== 'off') return false;
    this.pane = w; this.long = sec; this.t = wait; this.held = 0; this.free = free; this.phase = 'wait'; this.fresh = true; void this.prepare(); return true;
  }
  /** Под экраном загрузки: видеокарта готовит его вместе со всей труппой. */
  cast(): Object3D[] { if (!this.q.on) return []; const g = this.who ??= this.guest(); if (g.ready !== false) this.dim(g); return [g.root]; }
  private guest(): Guest { const g = this.q.art.createMonster('passenger') as Guest; g.setState(Anim.stare, 0); return g; }
  /** Почти чёрный и без блеска: виден тем, что закрывает собой. */
  private dim(g: Guest): void {
    if (this.dark) return; this.dark = true;
    g.root.traverse((o) => { o.castShadow = false; const l = (o as Mesh).material; for (const m of (Array.isArray(l) ? l : l ? [l] : []) as MeshStandardMaterial[]) { m.color?.multiplyScalar(0.07); m.roughness = 1; m.metalness = 0; m.roughnessMap = m.metalnessMap = null; m.envMapIntensity = 0; m.needsUpdate = true; } });
  }
  private async prepare(): Promise<void> {
    if (this.warm) return; const g = this.who ??= this.guest(); for (let i = 0; i < 100 && g.ready === false; i++) await new Promise((r) => setTimeout(r, 100));
    this.dim(g); for (let i = 0; i < 60; i++) g.update(1 / 30, 0); await this.q.engine.warm(g.root); if (this.who === g) this.warm = true;
  }
  private warm = false; private dark = false; private fresh = false;

  /** Возвращает яркость ламп 0–1. calm — ничего другого в вагоне сейчас не происходит и лампы горят. */
  update(dt: number, calm: boolean): number {
    if (this.phase === 'off') return 1;
    const w = this.pane!, { group, engine } = this.q; this.cam.makeTranslation(engine.origin).multiply(engine.camera.matrixWorld).premultiply(this.last.invert()); group.updateMatrix(); this.last.copy(group.matrix); e.setFromMatrixPosition(this.cam);
    if (this.fresh) { this.fresh = false; return 1; }
    if (this.phase === 'wait') {
      if ((this.t -= dt) < 0) { this.phase = 'off'; return 1; }
      this.held = this.warm && calm && this.free() && this.gaze(w) && this.place(w) ? this.held + dt : 0;
      if (this.held > 0.8) { this.shoot(w); this.phase = 'come'; this.t = 0; } return 1;
    }
    this.t += dt;
    if (this.phase === 'come') { if (this.t >= DARK) this.show(true); if (this.t < 0.45) return at(COME, this.t); this.phase = 'stay'; this.t = 0; }
    if (this.phase === 'stay') {
      // Отвернулся — его нет, и лампа тут ни при чём.
      if (!this.seen(w)) { this.end(); return 1; }
      // Картинка верна только оттуда, где сидели: сдвинулся или засмотрелся — лампа моргнёт ещё раз.
      if (this.t > this.long || e.distanceTo(this.from) > 0.3 || !calm || !this.free()) { this.phase = 'go'; this.t = 0; } return 1;
    }
    if (this.t > 0.16) this.show(false); if (this.t > 0.36) this.end(); return at(GO, this.t);
  }
  /** Взгляд упирается в стекло. Заодно запоминаем, куда именно. */
  private gaze(w: Pane): boolean {
    d.set(0, 0, -1).transformDirection(this.cam); const k = (w.x - e.x) / (d.x || 1e-6); if (k < 0.1 || k > 1.6) return false;
    this.look = e.z + d.z * k; return Math.abs(this.look - w.z) < w.w * 0.5 && Math.abs(e.y + d.y * k - w.y) < w.h * 0.6;
  }
  /** Место в проходе: в стекле видна голова, стоит подальше и не там, куда смотрят, чтобы заметили не сразу; но и не у самой рамы, там его прячет отражение шторы. */
  private place(w: Pane): boolean {
    const { floor, z } = this.q, x = -Math.sign(w.x) * 0.06, ex = 2 * w.x - e.x, k = (w.x - ex) / (x - ex); let best = 1e9;
    if (e.y + (floor + TALL - e.y) * k > w.y + w.h / 2 - SASH) return false;
    for (let g = z[0] + 0.4; g < z[1] - 0.4; g += STEP) {
      const p = e.z + (g - e.z) * k, side = p + (e.z - p) * Math.min(1, CURTAIN / Math.abs(e.x - w.x));
      if (Math.abs(p - w.z) > w.w / 2 - 0.12 || Math.abs(side - w.z) > w.w / 2 - 0.04 || Math.hypot(x - e.x, g - e.z) < 0.95 || !this.clear(ex, x, g, w)) continue;
      const s = Math.abs(Math.hypot(x - ex, g - e.z) - FAR) + 3 * Math.max(0, 0.16 - Math.abs(p - this.look)) + 9 * Math.max(0, Math.abs(p - w.z) - 0.2); if (s < best) { best = s; this.spot.set(x, floor, g); }
    }
    return best < 1e9;
  }
  /** Не закрыт ли спинкой: в стекле лавки этого борта стоят перед ним. ex — глаз по ту сторону стекла. */
  private clear(ex: number, x: number, g: number, w: Pane): boolean {
    const { floor, benches } = this.q;
    for (const [bx, bz] of benches) {
      if (Math.sign(bx) !== Math.sign(w.x)) continue; const t = (bz - e.z) / (g - e.z); if (!(t > 0 && t < 1)) continue;
      const at = Math.abs(ex + (x - ex) * t); if (at > AISLE && at < Math.abs(w.x) && e.y + (floor + BUST - e.y) * t < floor + BACK) return false;
    }
    return true;
  }
  private shoot(w: Pane): void {
    const { engine, glass, group } = this.q, g = this.who!; this.from.copy(e); this.strength = glass.mirrored;
    g.root.position.copy(this.spot); g.root.rotation.set(0, Math.atan2(e.x - this.spot.x, e.z - this.spot.z), 0); group.add(g.root); g.root.visible = true;
    const { eye } = this, cam = engine.camera as PerspectiveCamera; group.updateWorldMatrix(true, false); eye.copy(cam, false); this.world(eye.matrixWorld).decompose(eye.position, turn, size); eye.quaternion.copy(turn);
    this.q.alone(() => {
      // Фонарь и огни у пути гасим, как в обычном отражении: кроме него, в стекле не должно измениться ничего. Силу вернёт следующий кадр.
      engine.scene.traverse((o) => { const l = o as PointLight | SpotLight; if ('isSpotLight' in l || ('isPointLight' in l && l.decay > 0)) l.intensity = 0; });
      glass.mirror(engine.renderer, engine.scene, eye, w.id, WIDTH);
    }, g.root); g.root.removeFromParent(); this.show(false);
  }
  private show(on: boolean): void { const u = (this.q.glass.root.material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms; u.uSnapOn!.value = on ? 1 : 0; this.q.glass.mirrored = on ? this.strength + 1 : this.strength; }
  private world(out: Matrix4): Matrix4 { return out.multiplyMatrices(this.q.group.matrixWorld, this.cam); }
  /** Видно ли это окно: в других он с того же места не отражается. */
  private seen(w: Pane): boolean {
    const m = (this.q.engine.camera as PerspectiveCamera).projectionMatrix, v = back.copy(this.cam).invert(); let l = 0, r = 0, u = 0, b = 0, behind = 0;
    for (let i = 0; i < 4; i++) { c.set(w.x, w.y + (i & 1 ? w.h : -w.h) / 2, w.z + (i & 2 ? w.w : -w.w) / 2, 1).applyMatrix4(v).applyMatrix4(m); if (c.w <= 0) behind++; if (c.x < -c.w) l++; if (c.x > c.w) r++; if (c.y < -c.w) b++; if (c.y > c.w) u++; }
    return behind < 4 && l < 4 && r < 4 && u < 4 && b < 4;
  }
  private end(): void { this.show(false); this.q.glass.mirror(this.q.engine.renderer, this.q.engine.scene, null); this.phase = 'off'; this.pane = null; const g = this.who; this.who = null; this.warm = this.dark = false; g?.dispose(); }
  /** Игрок вышел: он пропадает, но ждать продолжает, второй раз сервер не позовёт. Окно заколотили: ждать нечего. */
  calm(window?: string): void { if (window && this.pane?.id !== window) return; if (this.busy) this.end(); else if (window) this.phase = 'off'; }
  dispose(): void { this.phase = 'off'; this.who?.dispose(); this.who = null; }
}
