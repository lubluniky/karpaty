/** Поезд на рельсах: ставит вагоны по готовым местам из сети и качает их. Качание — только картинка: в координаты и в сеть оно не попадает. */
import { Color, Object3D, Vector3 } from 'three';
import type { Engine, Room } from '../engine/types.ts';
import type { ReplicatedState } from '../net/types.ts';
import type { Art, TrainView } from './art.ts';
import { clamp, ease } from './math.ts';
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
  private jolt = 0; private v = 0; private t = 0;
  onJoint: ((f: number, power: number) => void) | null = null;

  constructor(private readonly engine: Engine, art: Art) {
    this.view = art.createTrain();
    for (let f = 1; f <= CARS; f++) {
      const g = new Object3D(); g.rotation.order = 'YXZ'; const u = this.view.units[f - 1]; if (u) { u.position.set(0, 0, 0); g.add(u); engine.reflects(u); }
      this.groups.push(g); engine.world.add(g);
      // Внутри своя погода: ни луны, ни тумана.
      const d = car(f)!; for (const r of d.rooms) if (r.roofed && r.z[1] - r.z[0] > 1.5) { const q: Room = { object: g, min: new Vector3(-d.half, d.floor - 0.1, r.z[0] - 0.08), max: new Vector3(d.half, d.roof, r.z[1] + 0.08), sky: new Color(f === 1 ? '#5a3a24' : '#6b5038'), ground: new Color('#1d130c'), power: 0.25, glow: engine.glow(d.id) }; this.rooms.push(q); engine.room(q); }
    }
  }
  update(dt: number, s: ReplicatedState): void {
    const q = s.train, v = q.v, k = clamp(Math.abs(v) / 14, 0, 1); this.t += dt;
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
      g.position.set(p.x, p.y + this.seat[i]!, p.z); g.rotation.set(-p.pitch + this.jolt + b * 0.0016, p.yaw + Math.sin(w * 0.6) * 0.0022 * k, this.seat[i + 1]!);
      g.updateMatrix();
    }
    const a = this.view; a.setFire(q.fire / 100); a.setHeadlight(q.flags & 2 ? 1 : 0); a.setSpeed(v); a.gauge('pressure', q.pressure / 100); a.gauge('water', q.water / 100); a.lever?.('throttle', q.throttle / 100); a.lever?.('brake', q.brake / 100); a.update(dt);
  }
  dispose(): void { for (const r of this.rooms) this.engine.unroom(r); for (const g of this.groups) g.removeFromParent(); this.view.dispose(); }
}
