/**
 * Салон вагона: одна яркость на карту света, лампочки и отражения, вещи на столике и тот, кого в окне быть не должно.
 * Поезд и стекло делают другие; здесь они только живут вместе.
 */
import { FACE, outside, PALM } from './omen.ts';
import { AdditiveBlending, Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type MeshStandardMaterial, type Object3D, type PointLight, type SpotLight } from 'three';
import type { Engine, Glow, Light, Quality, Room } from '../engine/types.ts';
import { bulbHot } from '../art/assets.ts';
import { shared } from '../engine/shared.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Glass, Pane } from '../world/glass/index.ts';
import type { Art, MonsterView, PropView } from './art.ts';
import { gather, type Whole } from './gather.ts';
import { ease } from './math.ts';
import { Third } from './third.ts';
import type { FrameDef } from './train.ts';

/** Столик у окна r2 в модели вагона. */
const TABLE = new Vector3(-0.95, 1.767, 2.16);
/** Мигание перед темнотой: секунда → яркость. */
const BLINK: [number, number][] = [[0, 1], [0.05, 0.25], [0.14, 0.9], [0.2, 0.12], [0.33, 0.7], [0.4, 0.07]];
const FRONT = new Vector3(0, 1.62, 3);
const p = new Vector3();

export class Saloon {
  readonly glow: Glow; /** Мигание поверх яркости ламп: им же гаснут блики. */ private readonly blink: Glow;
  private readonly power = [1, 1]; /** Лампы как их видно: 0 передняя, 1 задняя. Сглажены каждая сама, level — их среднее. */ private readonly shine = [1, 1]; private readonly things: PropView[] = []; private readonly whole: Whole[] = []; /** Часы, их сборка и строка схемы, которой до поры нет. */ private clock: PropView | null = null; private face: Whole | null = null; private line: PropView | null = null; private steam: Mesh | null = null;
  private lit = false; private level = 1;
  private ghost: MonsterView | null = null; private readonly pale: Light = { kind: 'point', pos: new Vector3(), color: 0x9fc4ff, intensity: 0, range: 2.4 };
  private quality: Quality; private pane: Pane | null = null; private t = 0; private long = 0; private breath = 0;
  /** Отражение того, кого нет. quiet — сколько секунд за окном никого не было: две страшилки подряд не показываем. */ private readonly ghostly: Third; private quiet = 999; private shown = 0;

  constructor(private readonly engine: Engine, private readonly art: Art, frame: number, private readonly def: FrameDef, private readonly group: Object3D, private readonly unit: Object3D, private readonly room: Room, private readonly glass: Glass, private readonly panes: Pane[]) {
    this.quality = engine.quality; this.glow = engine.glow(def.id); this.blink = engine.glow(`blink${frame}`); this.pale.parent = group; glass.dirt = 0.35; glass.steam = 0.24; glass.mirrored = 2; glass.veil = 0.45;
    this.ghostly = new Third({ on: frame === 2, engine, art, group, glass, panes, floor: def.floor, z: [room.min.z, room.max.z], benches: def.fittings.filter((x) => x.id === 'bench').map((x) => [x.at[0], x.at[2]] as const), alone: (f, keep) => this.alone(f, keep) });
    room.sky.set('#9a7450'); room.ground.set('#6a4a30'); room.power = 0.55;
    const at = def.fittings.filter((x) => x.id === 'lamp').map((x) => x.at[2]).sort((a, b) => b - a); if (at.length === 2) room.lamps = { z: [at[1]!, at[0]!], level: [1, 1] };
    const clock = def.fittings.find((x) => x.id === 'clock'); if (!clock) return;
    for (const k of ['saloon-bags', 'saloon-things', 'saloon-print']) this.put(k, [0, 0, 0], 0); // багаж, вещи, таблички: уже в координатах вагона
    this.clock = this.put('clock', clock.at, Math.PI); this.put('tea', [TABLE.x, TABLE.y, TABLE.z], 0.9); this.steam = steam(); this.steam.position.copy(TABLE).y += 0.19; group.add(this.steam);
  }
  private put(kind: string, at: readonly number[], yaw: number): PropView { const v = this.art.createProp(kind); v.root.position.set(at[0]!, at[1]!, at[2]!); v.root.rotation.y = yaw; this.group.add(v.root); this.engine.reflects(v.root); this.things.push(v); return v; }

  /** За окном светает, 0–1: лампа больше не слепит, улица видна, отражение в стекле бледнеет. */
  daylight(k: number): void { this.glass.veil = 0.8 * (1 - k); this.glass.mirrored = 3 - 2.2 * k; this.glass.steam = 0.24 - 0.18 * k; this.glass.dirt = 0.35 - 0.2 * k; }
  /** Часы и стакан — по одному вызову каждый. Зовёт поезд, пока модели едут; true — собрано. */
  build(): boolean { for (const v of this.things) if (!v.root.children.length) return false; for (const v of this.things) { const q = gather(v.root); if (q) this.whole.push(q); if (v === this.clock) this.face = q; } return true; }

  /** Value часов на сервере: 1 — стрелки ушли на минуту вперёд, а на схеме появилась последняя строка. До этого её нет вовсе. */
  late(on: boolean): void {
    if (!this.clock || on === !!this.line) return;
    this.clock.setLevel(on ? 1 : 0); this.face?.sync(this.clock.root);
    if (on) { this.line = this.art.createProp('saloon-line'); this.group.add(this.line.root); this.engine.reflects(this.line.root); } else { this.line?.dispose(); this.line = null; }
  }

  /** Лампа номер no горит на k, 0–1. */
  lamp(no: number, k: number): void { if (no < 2) this.power[no] = k; }

  /** Кто-то стоит за окном: лампа мигает, гаснет, и он виден. Зажглась — за окном пусто, на стекле тает дыхание. sec — вся сцена. */
  figure(window: string, sec: number): boolean {
    const w = this.panes.find((x) => x.id === window); if (!w || this.pane || this.lurks || this.ghostly.busy) return false;
    this.pane = w; this.t = 0; this.long = Math.max(1.5, sec); this.breath = 0; return true;
  }
  /** Кто-то ждёт за стеклом, лампы при этом горят как горели. near 0–1 — насколько он у самого окна, меньше нуля — ушёл. */
  lurk(window: string, near: number): void {
    const w = this.panes.find((x) => x.id === window), g = near < 0 ? this.ghost : this.ghost ??= this.guest(); if (!g || this.pane) return;
    if (near < 0 || !w) { if (this.lurks) { g.press?.(null); g.root.removeFromParent(); } this.lurks = false; return; }
    const side = Math.sign(w.x); g.root.position.set(w.x + side * outside(near), w.y - 1.62, w.z + side * FACE); this.group.localToWorld(this.hand.set(w.x + side * 0.03, w.y + 0.02, w.z + side * PALM)); g.press?.(this.hand); if (!this.lurks) { g.setLook?.(0); g.look?.(FRONT); this.lurks = true; g.root.rotation.set(0, -side * Math.PI / 2, 0); this.group.add(g.root); g.setState(Anim.idle, 0); }
  }
  private lurks = false; /** где его ладонь на стекле, в осях сцены */ private readonly hand = new Vector3();
  /** Он может отразиться в окне, когда игрок сядет у него один: миг выбирает сам. wait — сколько секунд ждать, free — рядом никого. */
  third(window: string, sec: number, wait: number, free: () => boolean): boolean { return this.ghostly.arm(window, sec, wait, free); }
  /** Окно заколотили, игрок вышел: видения больше нет. */
  calm(window?: string): void { this.ghostly.calm(window); if (this.pane && (!window || this.pane.id === window)) this.t = Math.max(this.t, this.long); }

  update(dt: number): void {
    if (!this.lit) this.collect(); if (this.lurks && !this.pane) this.ghost?.update(dt, 0);
    if (this.quality !== this.engine.quality) this.glass.setQuality(this.quality = this.engine.quality);
    this.quiet = this.pane ? 0 : this.quiet + dt; let dip = this.ghostly.update(dt, this.quiet > 120 && this.power[0]! + this.power[1]! > 1.6);
    if (this.pane) {
      const t = this.t += dt, left = this.long - t; for (const [at, k] of BLINK) if (t >= at) dip = k;
      if (left < 0.12) dip = left < 0 ? 1 : 0.6;
      const seen = t > 0.4 && left > 0.12; this.stand(this.pane, seen, dt);
      // Дышит он уже в темноте: след переживёт его самого.
      if (seen && t > 0.9 && (this.breath -= dt) < 0) { this.breath = 0.7; const w = this.pane; this.glass.breathe(this.group.localToWorld(p.set(w.x, w.y - 0.05, w.z)), 0.085, 0.9); }
      if (left < -0.5) this.pane = null;
    }
    const { shine } = this, e = ease(dip < 1 || this.pane || this.ghostly.busy ? 45 : 14, dt); for (let i = 0; i < 2; i++) shine[i]! += (this.power[i]! * dip - shine[i]!) * e;
    this.level = (shine[0]! + shine[1]!) / 2; this.halves(shine[1]!, shine[0]!);
    // лес за окном угадывается силуэтами; когда в стекле кто-то стоит, отражение берёт верх
    this.shown += ((this.ghostly.busy ? 1 : 0) - this.shown) * ease(30, dt); this.glass.mirrored = 2 + this.shown; this.glass.veil = 0.45 + 0.35 * this.shown;
    this.glow.level = this.glass.inside = this.level; this.blink.level += (dip - this.blink.level) * ease(45, dt);
    // туман за окном рисует воздух поверх кадра, поэтому глаз в салоне приглушает и его
    const eye = this.group.worldToLocal(this.engine.camera.getWorldPosition(p)), { min, max } = this.room;
    if (eye.x > min.x && eye.x < max.x && eye.y > min.y && eye.y < max.y && eye.z > min.z && eye.z < max.z) shared.uVeil.value = this.glass.veil * Math.min(1, this.level);
    // Дальше нутро вагона не рисуется (art/train.ts), и вещи в нём тоже.
    const near = Math.max(0, Math.abs(eye.z) - 5.25) + Math.abs(eye.x) < 40; for (const v of this.things) v.root.visible = near;
    if (this.steam && (this.steam.visible = near)) this.steam.lookAt(this.engine.camera.getWorldPosition(p));
  }
  private halves(rear: number, front: number): void { const l = this.room.lamps?.level; if (l) { l[0] = rear; l[1] = front; } }
  /** Карта света и лампочки приезжают вместе с моделью, поэтому ждём её. */
  private collect(): void { this.unit.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m && !Array.isArray(m) && m.lightMap) this.lit = true; }); if (this.lit) this.glow.add(this.unit); }
  private guest(): MonsterView { const g = this.art.createMonster('passenger'); g.root.traverse((o) => { o.castShadow = false; }); return g; }
  private stand(w: Pane, on: boolean, dt: number): void {
    if (on) this.ghost ??= this.guest(); const g = this.ghost; if (!g) return;
    if (on && !g.root.parent) {
      const side = Math.sign(w.x); g.root.position.set(w.x + side * 0.52, w.y - 1.62, w.z); g.root.rotation.set(0, -side * Math.PI / 2, 0); this.group.add(g.root); g.setState(Anim.stare, 0);
      this.pale.pos.set(w.x + side * 0.12, w.y + 0.75, w.z - 0.45); this.pale.intensity = 0.55; this.engine.light(this.pale);
    }
    if (!on && g.root.parent) { g.root.removeFromParent(); this.engine.unlight(this.pale); }
    if (on) g.update(dt, 0);
  }

  /** Кого видеокарта готовит под экраном загрузки: гость за окном и тот, кто отразится в стекле. */
  cast(): Object3D[] { return [(this.ghost ??= this.guest()).root, ...this.ghostly.cast()]; }
  /** Снять что-то в пустом салоне при полном свете; keep — кого из стоящих в вагоне всё-таки оставить. */
  alone(f: () => void, keep?: Object3D): void {
    const { engine: e, group, glass } = this, off: Object3D[] = [], hide = (o: Object3D): void => { if (o !== group && o !== e.world && o.visible && !(o as { isLight?: boolean }).isLight) { o.visible = false; off.push(o); } };
    for (const o of e.world.children) hide(o); for (const o of e.scene.children) hide(o);
    // в самом вагоне остаются стены и вещи салона: человек у точки съёмки вышел бы в стекле великаном
    for (const o of group.children) if (o !== keep && o !== this.unit && o !== glass.root && o !== this.steam && !this.things.some((v) => v.root === o)) hide(o);
    // снимаем при полном свете: потом яркость отражения ведёт inside
    const shadow = e.renderer.shadowMap, auto = shadow.autoUpdate, a = this.glow.level, b = this.blink.level; shadow.autoUpdate = false; this.glow.level = this.blink.level = 1; this.halves(1, 1); group.updateWorldMatrix(true, false);
    f(); this.halves(this.shine[1]!, this.shine[0]!); this.glow.level = a; this.blink.level = b; shadow.autoUpdate = auto; for (const o of off) o.visible = true;
  }
  /**
   * Отражение салона в окнах и блики на дереве: один раз, под экраном загрузки, когда шейдеры уже собраны. Улицу, соседние вагоны и всех людей прячем: в отражении только пустой салон, и от того, кто где стоит, оно не зависит.
   */
  shoot(): void {
    if (!this.lit) this.collect();
    this.alone(() => {
      const { engine: e, group, glass } = this, old = this.room.env;
      glass.root.visible = false; bulbHot.value = 1; this.room.env = e.capture(group.localToWorld(p.set(0, this.def.floor + 1.3, 1)).add(e.origin)); bulbHot.value = 0; old?.dispose(); glass.root.visible = true;
      // Сразу следом: полный свет до материалов доносит именно capture, а при погашенных лампах отражение вышло бы чёрным.
      // Живой свет (фонарь в руке, огни у пути) сейчас здесь, а через минуту нет: в стекле остаются только лампы вагона. Силу вернёт следующий кадр.
      e.scene.traverse((o) => { const l = o as PointLight | SpotLight; if ('isSpotLight' in l || ('isPointLight' in l && l.decay > 0)) l.intensity = 0; });
      glass.shoot(e.renderer, e.scene);
    });
  }
  dispose(): void { this.ghostly.dispose(); this.engine.unlight(this.pale); this.ghost?.root.removeFromParent(); this.ghost?.dispose(); for (const q of this.whole) { q.mesh.dispose(); (q.mesh.material as MeshStandardMaterial).dispose(); } for (const v of this.things) v.dispose(); this.line?.dispose(); this.steam?.removeFromParent(); (this.steam?.material as ShaderMaterial | undefined)?.dispose(); this.room.env?.dispose(); }
}

/** Пар над стаканом: одна карточка лицом к глазам. */
export function steam(): Mesh {
  const m = new Mesh(new PlaneGeometry(0.11, 0.2), new ShaderMaterial({ uniforms: { uT: shared.uTime, uC: { value: new Color('#ffb878') } }, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT; uniform vec3 uC; varying vec2 vU;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
void main(){ float y = vU.y, x = vU.x - .5 + (n(vec2(y * 2.6 - uT * .5, 1.)) - .5) * .5 * y, w = .1 + .22 * y;
float a = smoothstep(w, 0., abs(x)) * n(vec2(x * 9., y * 4. - uT * .9)) * n(vec2(x * 16. + 4., y * 7. - uT * 1.2));
gl_FragColor = vec4(uC * a * smoothstep(0., .1, y) * smoothstep(1., .25, y) * .11, 1.); }` }));
  m.renderOrder = 61; m.name = 'steam'; return m;
}
