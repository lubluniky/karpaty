/** Поезд на рельсах: ставит вагоны по готовым местам из сети и качает их. Качание — только картинка: в координаты и в сеть оно не попадает. */
import { Color, type Material, Matrix4, type Mesh, Object3D, Vector3 } from 'three';
import type { Engine, Room, System } from '../engine/types.ts';
import type { ReplicatedState } from '../net/types.ts';
import { Weather } from '../net/proto.gen.ts';
import { createGlass, frontGlass, panesOf, type Glass, type Pane } from '../world/glass/index.ts';
import type { Art, TrainView } from './art.ts';
import { boardAt, Boards } from './gather.ts';
import { Jerk } from './jerk.ts';
import { Latches } from './latches.ts';
import { clamp, ease } from './math.ts';
import { shared } from '../engine/shared.ts';
import { Saloon } from './saloon.ts';
import { tailgate } from './tailgate.ts';
import { CARS, car } from './train.ts';

/** Стык рельса каждые 9 метров: два удара тележек. */
const RAIL = 9;
export class Rolling {
  readonly view: TrainView;
  /** Группы вагонов по номеру frame: всё, что внутри, висит на них. [0] пустует. */
  readonly groups: Object3D[] = [new Object3D()];
  private readonly seat = new Float32Array((CARS + 1) * 2);
  private readonly bump = new Float32Array(CARS + 1); private readonly last = new Int32Array(CARS + 1);
  private readonly rooms: Room[] = [];
  /** Стекло вагона по номеру frame: один вызов на вагон. */
  private readonly glass: { f: number; g: Glass; panes: Pane[] }[] = [];
  /** Жилые вагоны по номеру frame: свет, отражения, вещи, видение за окном. */
  private dry = 0;
  /** 0–1: солнце сушит окна, туман их больше не мочит. now — сразу, без высыхания. */
  dryness(k: number, now: boolean): void { this.dry = k; if (now) for (const w of this.glass) w.g.rain = Math.min(w.g.rain, 0.25 * (1 - k)); }
  readonly saloons = new Map<number, Saloon>();
  /** Рычаги идут за рукой: сервер отвечает сразу, а кисть ложится на рукоять к 0,2 с. По четыре числа на рычаг: где он, откуда, куда, сколько прошло. */
  private readonly arms = [-1, 0, 0, 9, -1, 0, 0, 9];
  private arm(n: number, goal: number, dt: number): number {
    const a = this.arms, i = n * 4; if (a[i]! < 0) a[i] = a[i + 1] = a[i + 2] = goal; if (goal !== a[i + 2]) { a[i + 1] = a[i]!; a[i + 2] = goal; a[i + 3] = 0; }
    const t = (a[i + 3] = Math.min(9, a[i + 3]! + dt)), k = clamp((t - 0.2) / 0.26, 0, 1); return (a[i] = a[i + 1]! + (a[i + 2]! - a[i + 1]!) * k * k * (3 - 2 * k));
  }
  /** Рывок по вагонам, когда трогаемся и встаём: его же читают взгляд и лампы. */
  readonly jerk = new Jerk();
  private jolt = 0; private v = 0; private t = 0; private toot = 0; private cord = 0;
  private gate: Mesh | null = null;
  /** Засовы вагона f. */ readonly latches = new Map<number, Latches>();
  /** Связка: окна вагона f белеют от пара снаружи, 0–1. */ fog(f: number, k: number): void { this.mist[f] = k; } private readonly mist = new Float32Array(CARS + 1);
  /** Удар по вагону f: пол, стены и всё, что на них, подпрыгивает. Только картинка. */ knock(f: number, power: number): void { if (f > 0 && f <= CARS) this.bump[f] = power; }
  /** Место в мире → в осях вагона f. */ inside(f: number, p: Vector3): Vector3 { return p.applyMatrix4(this.back.copy(this.groups[f]!.matrix).invert()); } private readonly back = new Matrix4();
  onJoint: ((f: number, power: number) => void) | null = null;

  /** Щиты вагона по номеру frame: все окна одним вызовом. */
  private readonly boards = new Map<number, Boards>();
  /** Щиты, часы и стакан собираются в партии до прогрева: движок ждёт init, прежде чем показать первый кадр. */
  private readonly parts: System = { init: () => this.gather(), update() {} };

  constructor(private readonly engine: Engine, private readonly art: Art) {
    this.view = art.createTrain();
    for (let f = 1; f <= CARS; f++) {
      const g = new Object3D(); g.rotation.order = 'YXZ'; const u = this.view.units[f - 1]; if (u) { u.position.set(0, 0, 0); g.add(u); engine.reflects(u); }
      this.groups.push(g); engine.world.add(g);
      if (f === 1) for (const k of ['cab-things', 'cab-print']) { const v = art.createProp(k); g.add(v.root); engine.reflects(v.root); } // куртка, кружка, пам'ятка кочегару
      if (f === CARS) { this.gate = tailgate(car(f)!); g.add(this.gate); }
      const in0 = car(f)!, win = in0.windows ?? [];
      if (win.length && f > 1) { const panes = panesOf(win), r = in0.rooms.find((q) => q.roofed && q.z[1] - q.z[0] > 1.5)!, gl = createGlass({ panes, min: new Vector3(r.x[0], in0.floor, r.z[0]), max: new Vector3(r.x[1], in0.roof, r.z[1]), quality: engine.quality, mirror: f === 2 }); gl.dirt = 0.55; gl.steam = 0.12; g.add(gl.root); this.glass.push({ f, g: gl, panes }); this.boards.set(f, new Boards(g, art.createProp('shutter'), panes.map((p) => [p.id, boardAt(p.x, p.y, p.z)] as const))); }
      if (f > 1 && in0.doors) this.latches.set(f, new Latches(g, in0));
      // Внутри своя погода: ни луны, ни тумана.
      const d = car(f)!; for (const r of d.rooms) if (r.roofed && r.z[1] - r.z[0] > 1.5) { const q: Room = { object: g, min: new Vector3(-d.half, d.floor - 0.1, r.z[0] - 0.08), max: new Vector3(d.half, d.roof, r.z[1] + 0.08), sky: new Color('#6b5038'), ground: new Color('#1d130c'), power: f === 1 ? 1.4 : 0.25, fire: f === 1 ? 1 : 0, glow: engine.glow(d.id) }; const row = win.filter((o) => o.x < 0).sort((a, b) => a.z - b.z), one = row[0]; if (one) q.windows = { y: one.y, h: one.h, w: one.w, z: one.z, step: row[1] ? row[1].z - one.z : 1, n: row.length }; this.rooms.push(q); engine.room(q); const w = this.glass.find((x) => x.f === f); if (w) this.saloons.set(f, new Saloon(engine, art, f, d, g, u!, q, w.g, w.panes)); }
    }
    engine.add(this.parts);
  }
  /** Модели уже скачаны, но в вещь приезжают чуть позже вызова. */
  private async gather(): Promise<void> {
    const left = new Set<{ build(): boolean }>([...this.boards.values(), ...this.saloons.values()]);
    for (let i = 0; i < 100 && left.size; i++) { for (const q of left) if (q.build()) left.delete(q); if (left.size) await new Promise((r) => setTimeout(r, 20)); }
  }
  /** Мокрое стекло передних окон кабины. Деталь glass.front есть только в модели паровоза: у болванки окна останутся сухими. */
  private front(): void {
    const u = this.view.units[0], d = car(1)!, r = d.rooms.find((q) => q.roofed); if (!u || !r || this.glass.some((w) => w.f === 1)) return;
    const w = frontGlass(u, new Vector3(r.x[0], d.floor, r.z[0]), new Vector3(r.x[1], d.roof, r.z[1]), this.engine.quality); if (!w) return;
    this.glass.push({ f: 1, ...w }); this.shootFront = () => { // в отражении только кабина: без героя, вагонов и леса
      const e = this.engine, off = [...e.world.children, ...e.scene.children, ...this.groups[1]!.children].filter((o) => o !== this.groups[1] && o !== u && o !== e.world && o.visible && !(o as { isLight?: boolean }).isLight);
      for (const o of off) o.visible = false; w.g.shoot(e.renderer, e.scene); for (const o of off) o.visible = true;
    };
  }
  private shootFront: (() => void) | null = null;
  /** Кто-то из двоих дёрнул гудок: шнур натянут, из свистка бьёт пар. */
  blow(sec = 2.6): void { this.toot = sec; }
  update(dt: number, s: ReplicatedState): void {
    const q = s.train, v = q.v, k = clamp(Math.abs(v) / 14, 0, 1); this.t += dt; this.jerk.update(dt);
    // Рывок состава, когда трогается или тормозит.
    const acc = dt > 0 ? (v - this.v) / dt : 0; this.v = v; this.jolt += (clamp(acc * 0.004, -0.02, 0.02) - this.jolt) * ease(5, dt);
    for (let f = 1; f <= CARS; f++) {
      const g = this.groups[f]!, p = s.frames[f], d = car(f)!; if (!p) continue;
      const at = q.s + d.offset, n = Math.floor((at + d.bogies / 2) / RAIL) * 2 + Math.floor((at - d.bogies / 2) / RAIL);
      if (n !== this.last[f]) { this.last[f] = n; if (Math.abs(v) > 0.6) { this.bump[f] = 1; this.onJoint?.(f, k); } }
      this.bump[f]! *= Math.exp(-dt * 13);
      const w = at * 0.42 + f * 1.7, b = this.bump[f]!, i = f * 2;
      this.seat[i] = -b * 0.011 * (0.4 + k) + Math.sin(this.t * 9 + f) * 0.0009 * Math.min(1, q.pressure / 60);
      this.seat[i + 1] = (Math.sin(w) * 0.6 + Math.sin(w * 0.37 + 2) * 0.4) * 0.011 * k + b * 0.003 * (n & 1 ? 1 : -1);
      const lag = this.jerk.lag(f); g.position.set(p.x - Math.sin(p.yaw) * lag, p.y + this.seat[i]!, p.z - Math.cos(p.yaw) * lag); g.rotation.set(-p.pitch + this.jolt + b * 0.0016, p.yaw + Math.sin(w * 0.6) * 0.0022 * k, this.seat[i + 1]!);
      g.updateMatrix();
    }
    const wet = s.world.weather === Weather.storm ? 1 : s.world.weather === Weather.rain ? 0.7 : s.world.weather === Weather.fog ? 0.25 * (1 - this.dry) : 0.1 * (1 - this.dry);
    for (const w of this.glass) { w.g.rain += (wet - w.g.rain) * ease(0.4, dt); w.g.speed = v; const m = this.mist[w.f]!, dry = w.g.steam; if (m > 0) w.g.steam = dry + (1 - dry) * m; w.g.update(dt, this.engine); w.g.steam = dry; }
    shared.uVeil.value = 0; for (const w of this.saloons.values()) w.update(dt); for (const b of this.boards.values()) b.update(dt); for (const l of this.latches.values()) l.update(dt);
    const a = this.view; a.setFire(q.fire / 100); a.setHeadlight(q.flags & 2 ? 1 : 0); a.setSpeed(v); a.gauge('pressure', q.pressure / 100); a.gauge('water', q.water / 100); a.lever?.('throttle', this.arm(0, q.throttle / 100, dt)); a.lever?.('brake', this.arm(1, q.brake / 100, dt)); this.toot = Math.max(0, this.toot - dt); this.cord += ((this.toot > 0 ? 1 : 0) - this.cord) * ease(14, dt); a.lever?.('whistle', this.cord < 0.02 ? 0 : this.cord); a.update(dt);
  }
  /** Кто и что появится в вагонах потом: стекло кабины сразу на место, гости — на сцену репетиции. Звать, когда модели уже приехали. */
  stage(to: Object3D): void { this.front(); for (const w of this.saloons.values()) to.add(...w.cast()); }
  /** Снять отражения вагонов под экраном загрузки или потери видеокарты: в кадре это заметная остановка. Видеокарта ответила ошибкой — отражение вышло бы пустым до конца игры, снимаем ещё, всего до трёх раз. */
  shoot(left = 2): void {
    const g = this.engine.renderer.getContext(), wrong = (): boolean => { let n = 0; while (n < 8 && g.getError()) n++; return n > 0; }; wrong();
    for (const w of this.saloons.values()) w.shoot(); this.shootFront?.();
    if (wrong() && !g.isContextLost()) { console.warn(`отражения вагонов не сняты: ошибка видеокарты, осталось попыток ${left}`); if (left) setTimeout(() => { if (!g.isContextLost()) this.shoot(left - 1); }, 700); }
  }
  /** Лампа вагона f: яркость 0–1 ведёт и карту света, и отражения. */
  lamp(f: number, no: number, k: number): void { this.view.setLamp(f - 1, no, k); this.saloons.get(f)?.lamp(no, k); }
  /** Окно вагона f рядом с точкой: разбито, заколочено; wear — насколько щит уже расшатан, 0–1. Щит ставим изнутри, модель смотрит +Z в салон. */
  window(f: number, x: number, z: number, broken: boolean, boarded: boolean, wear = 0): void {
    for (const w of this.glass) if (w.f === f) for (const p of w.panes) if (Math.abs(p.x - x) < 0.4 && Math.abs(p.z - z) < 0.4) {
      w.g.crack(p.id, broken ? 1 : 0); w.g.shut(p.id, boarded ? 1 : 0); if (boarded) this.saloons.get(f)?.calm(p.id); this.boards.get(f)?.set(p.id, boarded, wear); return;
    }
  }
  /** Точка доски, которую сейчас прибивают к окну у (x, z), в мире. Щита у окна нет — середина окна. */
  nailing(f: number, x: number, y: number, z: number, to: Vector3): Vector3 {
    let ok = false; for (const w of this.glass) if (!ok && w.f === f) for (const p of w.panes) if (!ok && Math.abs(p.x - x) < 0.4 && Math.abs(p.z - z) < 0.4) ok = this.boards.get(f)?.nail(p.id, to) ?? false;
    if (!ok) to.set(x, y, z); const g = this.groups[f]; return g ? g.localToWorld(to) : to;
  }
  /** Иней на окнах вагона f, 0–1: 1 паровоз (лобовые), 2 вагон, 3 мастерская. Можно звать каждый кадр; now — сразу, без нарастания; id — одно окно. */
  frost(f: number, power: number, now = false, id: string | null = null): void { for (const w of this.glass) if (w.f === f) w.g.frost(id, power, now); }
  /** Окна вагона f вздрогнули и держат: z — у какого места, wide — на сколько метров вокруг. */
  shiver(f: number, z: number, power: number, wide: number): void { for (const w of this.glass) if (w.f === f) w.g.shiver(z, power, wide); }
  private readonly dew = new Vector3();
  /** Конденсат на окне вагона f: место в осях вагона. */
  breath(f: number, x: number, y: number, z: number, r: number, power: number): void { const g = this.groups[f]; if (g) for (const w of this.glass) if (w.f === f) w.g.breathe(g.localToWorld(this.dew.set(x, y, z)), r, power); }
  /** Стереть с окна всё, что на нём надышали; keep — какая доля остаётся. */
  wipe(f: number, id: string, keep = 0): void { for (const w of this.glass) if (w.f === f) w.g.wipe(id, keep); }
  /** Окна вагона f от головы к хвосту, по паре с двух бортов. */
  sills(f: number): readonly Pane[] { let l = this.rows.get(f); if (!l) { const g = this.glass.find((w) => w.f === f); if (!g) return []; this.rows.set(f, l = [...g.panes].sort((a, b) => b.z - a.z)); } return l; }
  private readonly rows = new Map<number, readonly Pane[]>();
  /** Ладонь или дыхание на стекле: точка в сцене. */
  palm(at: Vector3, turn = 0): void { for (const w of this.glass) if (w.g.palm(at, turn)) return; }
  dispose(): void { this.engine.remove(this.parts); if (this.gate) { this.gate.geometry.dispose(); (this.gate.material as Material).dispose(); this.gate = null; } for (const w of this.saloons.values()) w.dispose(); for (const v of this.boards.values()) v.dispose(); this.boards.clear(); for (const l of this.latches.values()) l.dispose(); this.latches.clear(); for (const w of this.glass) { w.g.root.removeFromParent(); (w.g as { dispose?: () => void }).dispose?.(); } for (const r of this.rooms) this.engine.unroom(r); for (const g of this.groups) g.removeFromParent(); this.view.dispose(); }
}
