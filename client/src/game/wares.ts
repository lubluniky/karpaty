/** Лом и шкафчики вблизи: с тенью и дрожью от удара. Дальше SEEN метров их рисует общий лист (world/things.ts, поле from). Вскрытое не пропадает, а стоит вскрытым. */
import type { Engine } from '../engine/types.ts';
import type { World } from '../world/types.ts';
import type { Art, PropView } from './art.ts';

const KINDS = new Set(['scrap', 'locker']), SEEN = 14, SHUT = -1;
interface Ware { v: PropView; i: number; x: number; z: number; hp: number }

export class Wares {
  private readonly list: Ware[] = [];
  constructor(private readonly engine: Engine, private readonly art: Art) {}
  /** Новая глава: старые убрать, свои расставить на пол или на землю. */
  into(w: World | null): void {
    for (const q of this.list) q.v.dispose(); this.list.length = 0; if (!w) return; const d = w.data;
    for (let i = 0; i < d.count; i++) {
      const kind = d.types[d.type[i]!]!; if (!KINDS.has(kind)) continue;
      const v = this.art.createProp(kind), x = d.x[i]!, z = d.z[i]!; v.root.position.set(x, w.floor(x, z, d.y[i]!), z); v.root.rotation.y = d.yaw[i]!; v.root.scale.setScalar(d.scale[i]!); v.setDamage(0);
      this.engine.world.add(v.root); this.list.push({ v, i, x, z, hp: SHUT });
    }
  }
  /** Слово сервера: вскрыто или только ударили. */
  set(i: number, state: number, hp: number): void { for (const q of this.list) if (q.i === i) { q.v.setDamage(state ? 1 : 0); if (!state && hp !== q.hp && q.v.root.visible) q.v.hit(); q.hp = hp; } }
  update(dt: number): void { const c = this.engine.camera.position; for (let k = 0; k < this.list.length; k++) { const q = this.list[k]!, dx = q.x - c.x, dz = q.z - c.z; if ((q.v.root.visible = dx * dx + dz * dz < SEEN * SEEN)) q.v.update(dt); } }
}
