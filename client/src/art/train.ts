/** Поезд целиком: паровоз и два вагона из моделей, рычаги, стрелки, двери, колёса с шатунами, топка. */
import { DoubleSide, Group, Mesh, Vector3, type Material, type MeshStandardMaterial, type Object3D } from 'three';
import { LAYER_SHADOW, shared } from '../engine/shared.ts';
import { model, named, type Move } from './assets.ts';
import type { Batch } from './batch.ts';
import { SWING, swing } from './swing.ts';
import { createFurnace, getFx, Steam, type FurnaceView } from './fx/index.ts';
import type { TrainView } from './types.ts';

/** Из каких файлов собрана единица. Чего ещё нет — пропускаем. */
export const UNITS = [['loco-cab', 'loco-ext'], ['wagon', 'wagon-ext'], ['wagon-shop', 'wagon-shop-ext']] as const;
interface Part { u: number; b: Batch | null; o: Object3D; m: Move; at: [number, number, number]; k: number }
/** Дальше этого — упрощённая модель: первая и вторая ступень, метры. Файлы <имя>-lod1 и -lod2 рядом с моделью; у нутра одна, -lod1. */
const FAR = [28, 75], DARK = 6, HALF = [3.8, 5.25, 5.25], HAS_LOD = /-ext$/, P = new Vector3();
/** Если в json нет слова о детали. */
const USUAL: [RegExp, Move][] = [[/^door|^stove_door/, { axis: 'y', from: 0, to: 1.65 }], [/^firedoor/, { axis: 'y', from: 0, to: -1.9 }], [/needle/, { axis: 'z', from: 2.3, to: -2.3 }], [/^water/, { slide: [0, 0.2, 0] }], [/^(regulator|reverser|whistle)/, { axis: 'z', from: 0, to: 0.9 }], [/^brake|^handbrake/, { axis: 'y', from: 0, to: 1.6 }]];
/** Имена от игры и имена деталей в модели. */
const ALIAS: Record<string, string> = { throttle: 'regulator', pressure: 'needle_boiler', water: 'water_l', brakes: 'needle_brake' };

/** Кто бросает тень: 0 — как в модели, 1 — видно, но тени нет, 2 — только тень. Детали, склеенные в Batch, спрятаны слоем: их слой не трогаем. */
function cast(root: Object3D, how: 0 | 1 | 2): void {
  if ((root.userData.cast ?? 0) === how) return; root.userData.cast = how;
  root.traverse((o) => { if (!(o instanceof Mesh)) return; const own = (o.userData.own ??= { dark: o.castShadow, on: o.layers.mask }) as { dark: boolean; on: number }; o.castShadow = how !== 1 && own.dark; o.layers.mask = how === 2 && own.on === 1 ? 1 << LAYER_SHADOW : own.on; });
}
export class Train implements TrainView {
  private readonly swing = new Map<string, { from: number; to: number; t: number; grip: string }>();
  readonly units: Object3D[] = UNITS.map((_, i) => { const g = new Group(); g.name = `unit${i}`; return g; });
  /** Доехало из файлов: игра прячет заглушку. */
  readonly loaded = new Set<string>();
  private readonly parts = new Map<string, Part[]>(); /** Последнее слово игры о каждой детали: модель приезжает позже и встаёт сразу как надо. */ private readonly want = new Map<string, number>(); private readonly fill = { wood: 1, coal: 1 }; private readonly roll: Part[] = []; private readonly head: MeshStandardMaterial[] = [];
  private furnace: FurnaceView | null = null; private fire = 0; private s = 0; private v = 0; private beam = 1; private gone = false; private readonly bodies: { u: number; inner: boolean; root: Object3D; b: Batch | null; dark: Object3D[] | null }[] = []; private readonly far: { u: number; at: Object3D; inner: boolean; steps: (Object3D | null)[] }[] = []; /** Низкий нос для глаз в кабине вместо loco-ext: за ним видны рельсы. */ private nose: Object3D | null = null; private readonly steam = new Steam(getFx(), this.units[0]!);
  readonly ready: Promise<void>;
  constructor() {
    // Искры и пепел внутри вагона едут вместе с ним.
    for (const u of [1, 2]) getFx().particles.carry(u + 1, this.units[u]!, new Vector3(-1.25, 0.95, -5.25), new Vector3(1.25, 3.5, 5.25));
    this.ready = Promise.all(UNITS.flatMap((ids, u) => ids.map(async (id) => { const m = await model(id); if (!m || this.gone) return; this.add(u, m.root, m.info.mv ?? {}, m.batch); this.loaded.add(id); const y = { u, inner: !HAS_LOD.test(id), root: m.root, b: m.batch, dark: null }; this.bodies.push(y); void this.distant(u, id, m.root); if (y.inner) void this.shade(id, y); }))).then(() => undefined);
  }
  private wire(u: number, root: Object3D, mv: Record<string, Move>, b: Batch | null): void {
    const names = new Set<string>();
    root.traverse((o) => {
      const n = named(o); if (n.startsWith('glow.headlight') && o instanceof Mesh) this.head.push(o.material as MeshStandardMaterial);
      // стекло двери — отдельная деталь с тем же именем: без этого оно оставалось висеть в открытом проёме
      const id = /^(?:mv\.|glass\.(?=door_))(.+)/.exec(o.name)?.[1]; if (!id || names.has(o.name)) return; names.add(o.name); const m = mv[id] ?? USUAL.find(([r]) => r.test(id))?.[1]; if (!m) return;
      const p: Part = { u, b, o, m, at: [o.position.x, o.position.y, o.position.z], k: -1 }; if (m.wheel || m.crank || m.rod || m.piston || m.swing) this.roll.push(p); else { const k = `${u}:${id}`; const l = this.parts.get(k); if (l) l.push(p); else this.parts.set(k, [p]); }
    });
    for (const [k, v] of this.want) if (k.startsWith(`${u}:`)) this.set(k, v);
    if (u === 0) for (const k of ['wood', 'coal'] as const) this.setFill(k, this.fill[k]);
  }
  private add(u: number, root: Object3D, mv: Record<string, Move>, b: Batch | null): void {
    this.wire(u, root, mv, b);
    // Кабину держат топка и приборы, лампа под потолком только намечает стены: так в принятом кадре (docs/look.md).
    if (u === 0) { const seen = new Set<unknown>(); root.traverse((o) => { for (const m of [(o as Mesh).material].flat() as MeshStandardMaterial[]) if (m?.lightMap && !seen.has(m)) { seen.add(m); m.lightMapIntensity *= 0.3; } }); }
    this.units[u]!.add(root); if (u === 0 && root.getObjectByName('glow.firebed')) { this.furnace = createFurnace(getFx(), root); this.furnace.setHeat(this.fire); } this.setHeadlight(this.beam);
  }
  /** Тень нутра для фонаря: <имя>-shadow вместо полной модели; двери и люк бросают свою, чтобы открытая не загораживала луч, а в стекло он проходил. Нет файла — тень даёт сама модель. */
  private async shade(id: string, y: { root: Object3D; dark: Object3D[] | null }): Promise<void> {
    const m = await model(`${id}-shadow`); if (!m || this.gone) return; const dark: Object3D[] = [], leaves = new Set<Mesh>();
    y.root.traverse((o) => { if (/^mv\.(\w*door|hatch)/.test(o.name)) o.traverse((c) => { if (c instanceof Mesh && !/glass|glow/.test(named(c))) leaves.add(c); }); });
    for (const l of leaves) { const s = new Mesh(l.geometry, l.material); l.add(s); dark.push(s); }
    m.root.traverse((o) => { if (o instanceof Mesh) dark.push(o); }); y.root.add(m.root); for (const o of dark) { o.layers.set(LAYER_SHADOW); o.castShadow = true; } y.dark = dark;
  }
  /** Ступени для взгляда из леса: приезжают после поезда и загрузку не держат. */
  private async distant(u: number, id: string, near: Object3D): Promise<void> {
    if (id === 'loco-ext') { const m = await model('loco-nose'); if (this.gone) return; if (m) { m.root.visible = false; m.root.traverse((o) => { o.castShadow = false; }); this.units[u]!.add(m.root); this.nose = m.root; } }
    const steps: (Object3D | null)[] = [near]; const inner = !HAS_LOD.test(id); this.far.push({ u, at: this.units[u]!, inner, steps });
    for (const n of inner ? [1] : [1, 2]) { const m = await model(`${id}-lod${n}`); if (this.gone) return; steps[n] = m?.root ?? null; if (m) { m.root.visible = false; if (inner) m.root.traverse((o) => { o.castShadow = false; }); this.wire(u, m.root, m.info.mv ?? {}, m.batch); this.units[u]!.add(m.root); } }
  }
  /**
   * Зовёт updateArt: где глаза. Далёкое берёт ступень проще, и чужие кузова, пока мы внутри, тоже: их видно лишь краем в окне. Внутри вагона тень бросает только его нутро, снаружи — только кузова:
   * иначе фонарь второй раз рисует весь поезд. Нутро чужого вагона издалека не видно вовсе.
   */
  view(eye: Vector3): void {
    let home = -1, cabin = false; const near = this.units.map((u, i) => { u.worldToLocal(P.copy(eye)); if (i === 0) cabin = Math.abs(P.x) < 1.2 && P.z < -0.9 && P.z > -3.35 && P.y > 0.9 && P.y < 3.3; if (Math.abs(P.x) < 1.3 && Math.abs(P.z) < HALF[i]! && P.y > 0.9 && P.y < 3.7) home = i; return Math.max(0, Math.abs(P.z) - HALF[i]!) + Math.abs(P.x); });
    for (const { u, at, steps, inner } of this.far) { if (inner) continue; const d = at.getWorldPosition(P).distanceTo(eye); let n = d > FAR[1]! ? 2 : d > FAR[0]! || (home >= 0 && u !== home) ? 1 : 0; while (n && !steps[n]) n--; const nose = u === 0 && cabin && this.nose !== null;
      // Снаружи тень кузова дальше DARK рисует следующая ступень, втрое легче; вплотную — он сам. Изнутри чужие кузова тени не дают.
      const m = home < 0 && near[u]! > DARK && steps[n + 1] ? n + 1 : n;
      for (let i = 0; i < steps.length; i++) if (steps[i]) { steps[i]!.visible = (i === n || i === m) && !nose; cast(steps[i]!, i === n ? (m !== n || (home >= 0 && i > 0) ? 1 : 0) : 2); }
    }
    if (this.nose) this.nose.visible = cabin;
    // Солнце светит снаружи: одно нутро пропускает его в щели обшивки, поэтому тень даёт и кузов, обеими сторонами стен.
    const sunny = shared.uSunny.value > 0.5;
    for (const { u, inner, root, b, dark } of this.bodies) { const cast = inner ? u === home : home < 0 ? root.userData.cast !== 1 : sunny && u === home; if (b) { b.mesh.castShadow = cast && !dark; (b.mesh.material as Material).shadowSide = sunny ? DoubleSide : null; } if (dark) for (const o of dark) o.visible = cast; if (!inner) continue;
      // Нутро, в котором мы не стоим, видно лишь в окна и двери: хватает простой ступени, а нет её — полной вблизи.
      const low = this.far.find((f) => f.inner && f.steps[0] === root)?.steps[1], here = u === home || near[u]! < 1.5, seen = near[u]! < (low ? 40 : home < 0 ? 26 : 6); root.visible = here || (seen && !low); if (low) low.visible = !here && seen;
    }
  }
  private set(key: string, k: number): void {
    this.want.set(key, k); const l = this.parts.get(key); if (!l) return;
    for (const p of l) { if (Math.abs(p.k - k) < 1e-4) continue; p.k = k; const { b, o, m, at } = p; if (m.axis) o.rotation[m.axis] = (m.from ?? 0) + ((m.to ?? 1) - (m.from ?? 0)) * k; if (m.slide) o.position.set(at[0] + m.slide[0] * k, at[1] + m.slide[1] * k, at[2] + m.slide[2] * k); b?.sync(o); }
  }
  /** Яркость лампочек и карты света ведёт engine.glow; тут нечего делать, пока лампы вагона не гаснут по одной. */
  setLamp(): void {}
  setFire(k: number): void { this.fire = this.steam.fire = k; this.furnace?.setHeat(k); }
  setHeadlight(k: number): void { this.beam = k; for (const m of this.head) m.emissiveIntensity = 24 * k; }
  setDoor(unit: number, id: string, open: number): void { if (id === 'fire') { this.set('0:firedoor', open); this.furnace?.setDoor(open); } else { const k = `${unit}:door_${id}`, d = this.swing.get(k); if (!d) { this.swing.set(k, { from: open, to: open, t: SWING, grip: k.replace(':door_', ':handle_') }); this.set(k, open); } else if (d.to !== open) { d.from = this.want.get(k) ?? d.to; d.to = open; d.t = 0; } } }
  /** Двери: сначала ручка, потом полотно; закрываясь, полотно разгоняется и встаёт в раму. */
  private doors(dt: number): void {
    for (const [k, d] of this.swing) { if (d.t >= SWING) continue; d.t = Math.min(SWING, d.t + dt); const s = swing(d.t, d.to < d.from); this.set(k, d.from + (d.to - d.from) * s.leaf); this.set(d.grip, s.grip); }
  }
  /** Люк на крышу: 0 закрыт, 1 откинут наверх. */
  setHatch(unit: number, open: number): void { this.set(`${unit}:hatch`, open); }
  gauge(name: string, k: number): void { if (name === 'pressure') this.steam.pressure = k; this.set(`0:${ALIAS[name] ?? name}`, k); if (name === 'water') this.set('0:water_r', k); }
  lever(name: string, k: number): void { if (name === 'gasp') { this.steam.gasp = Math.max(this.steam.gasp, k); return; } const n = ALIAS[name] ?? name; if (n === 'regulator') this.steam.throttle = k; else if (n === 'whistle') this.steam.whistle = k; else if (n === 'brake') this.steam.brake = k; this.set(`0:${n}`, k); if (name === 'handbrake') { this.set('1:handbrake', k); this.set('2:handbrake', k); } }
  /** Топливо в ящиках кабины, 0–1: куча опускается в ящик, при нуле её нет. */
  setFill(kind: 'wood' | 'coal', k: number): void { this.fill[kind] = k; const key = `0:${kind}`; for (const p of this.parts.get(key) ?? []) { const s = k > 0 ? 1 : 0; if (p.o.scale.x !== s) { p.o.scale.setScalar(s); p.k = -1; } } this.set(key, 1 - Math.min(1, Math.max(0, k))); }
  stoke(): void { this.furnace?.stoke(); }
  setSpeed(v: number): void { this.v = this.steam.speed = v; }
  update(dt: number): void {
    this.s += this.v * dt; this.steam.update(dt); this.doors(dt); if (this.furnace) { this.furnace.update(dt); shared.uBake.value.z = this.furnace.glow; }
    // Спарники и шатуны считаем от угла ведущего колеса: радиус — у колеса паровоза, у вагонных он другой.
    const w = this.roll.find((p) => p.u === 0 && p.m.wheel)?.m.wheel ?? 0.4, a = (this.s / w) % (Math.PI * 2);
    if (this.v === 0) return;
    for (const { b, o, m, at } of this.roll) {
      if (m.wheel) o.rotation.x = (this.s / m.wheel) % (Math.PI * 2);
      else if (m.crank) { const q = a + m.crank[1]; o.position.set(at[0], at[1] + m.crank[0] * (Math.cos(q) - Math.cos(m.crank[1])), at[2] + m.crank[0] * (Math.sin(q) - Math.sin(m.crank[1]))); }
      else if (m.swing) { const [r, len, ph, arm] = m.swing, f = (q: number): number => Math.asin((r * Math.sin(q) + Math.sqrt(len * len - (r * Math.cos(q)) ** 2) - len) / arm); o.rotation.x = f(ph) - f(a + ph); }
      else { const [r, len, ph] = (m.rod ?? m.piston)!, q = a + ph, y = r * Math.cos(q), y0 = r * Math.cos(ph); o.position.z = at[2] + r * (Math.sin(q) - Math.sin(ph)) + Math.sqrt(len * len - y * y) - Math.sqrt(len * len - y0 * y0); if (m.rod) o.rotation.x = Math.asin(y / len) - Math.asin(y0 / len); }
      b?.sync(o);
    }
  }
  dispose(): void { this.gone = true; this.furnace?.dispose(); for (const u of [1, 2, 3]) getFx().particles.leave(u); for (const u of this.units) { u.removeFromParent(); u.clear(); } }
}
