/** Общее хозяйство эффектов: три вызова отрисовки на всю сцену, сколько бы ни было огней и частиц. */
import type { PerspectiveCamera, Scene } from 'three';
import { Coals, MAX_COALS } from './coals.ts';
import { Fire, type FlameKind } from './fire.ts';
import { Flames, MAX_FLAMES } from './flame.ts';
import { Particles } from './particles.ts';

export type FxQuality = 'low' | 'mid' | 'high';
const STEPS = { low: 10, mid: 16, high: 24 }, RATE = { low: 0.45, mid: 0.75, high: 1 };

export class Fx {
  readonly flames: Flames; readonly particles: Particles; readonly coals = new Coals();
  readonly fires: Fire[] = [];
  /** Доля частиц на этом уровне качества. */ rate = 1;
  /** Топка: искры рядом с шуровкой значат «подбросили». Ставит createFurnace, зовёт burst. */ hearth: (() => void) | null = null;
  constructor(q: FxQuality = 'high') { this.flames = new Flames(STEPS[q]); this.particles = new Particles(3072); this.rate = RATE[q]; }
  setQuality(q: FxQuality): void { this.flames.steps = STEPS[q]; this.rate = RATE[q]; }
  attach(scene: Scene): void { scene.add(this.coals.mesh, this.flames.mesh, this.particles.mesh); }
  fire(level: number): Fire { return new Fire(this, level); }
  flame(kind: FlameKind): Fire { return new Fire(this, 0, kind); }
  /** Раз в кадр, после update самих огней. height — высота кадра в пикселях. */
  update(dt: number, camera: PerspectiveCamera, height: number): void {
    const p = this.particles; p.time += dt;
    const d = this.flames.data; let n = 0, c = 0;
    for (let i = 0; i < this.fires.length; i++) {
      const f = this.fires[i]!;
      if (n < MAX_FLAMES && f.heat > 0.03) {
        const o = n++ * 12;
        d[o] = f.at.x; d[o + 1] = f.at.y; d[o + 2] = f.at.z; d[o + 3] = f.h; d[o + 4] = f.r / f.h; d[o + 5] = f.heat; d[o + 6] = f.seed; d[o + 7] = f.freq;
        d[o + 8] = f.wx; d[o + 9] = f.wz; d[o + 10] = f.turb; d[o + 11] = f.alpha;
      }
      if (f.hasCoals && c < MAX_COALS) this.coals.set(c++, f.coalM, f.coal);
    }
    for (let i = 0; i < 4; i++) p.lamp(i, this.fires[i]?.light);
    this.flames.commit(n, p.time); this.coals.commit(c, p.time);
    p.commit((height * 0.5) * camera.projectionMatrix.elements[5]!);
  }
}
