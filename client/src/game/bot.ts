/** ?bot=1: играет сам — рубит, топит, отбивается. Для проверок: жмёт те же намерения, что и человек. */
import { Kind } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Intents } from '../input/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import { OBJECTS } from './data.ts';
import type { Hero } from './hero.ts';
import { clamp, turn } from './math.ts';

export class Bot {
  private obj = -1; private t = 0; private stuck = 0; private readonly p = { x: 0, y: 0, z: 0 };
  constructor(private readonly net: Net, private readonly beings: Beings) {}
  update(dt: number, it: Intents, h: Hero, world: World): void {
    this.t += dt; const s = this.net.state; let foe: Seen | null = null, d = 7;
    for (const v of this.beings.list) if (v.kind === Kind.monster && Math.sqrt(v.d2) < d && v.e.frame === h.frame) { d = Math.sqrt(v.d2); foe = v; }
    let tx = h.x, tz = h.z, ty = 1.2, near = 1.4, use = false, hit = false, go = false;
    if (foe) { tx = foe.e.x; tz = foe.e.z; hit = true; go = true; }
    else if (h.frame === 0) {
      if (this.obj < 0 || (s.objects.get(this.obj)?.state ?? 0) !== 0 || this.stuck > 3) { this.obj = -1; this.stuck = 0; for (let r = 3; r < 30 && this.obj < 0; r += 4) { const a = this.t * 7 + r, o = world.nearestObject(h.x + Math.sin(a) * r, h.z + Math.cos(a) * r, 4); if (o >= 0 && OBJECTS[world.objectType(o)]?.act === 'chop' && !s.objects.get(o)?.state) this.obj = o; } }
      if (this.obj >= 0) { world.objectPos(this.obj, this.p); tx = this.p.x; tz = this.p.z; use = go = true; }
    } else { const v = this.beings.list.find((q) => q.name === 'firebox'); if (v && h.frame === v.e.frame) { tx = v.e.x; tz = v.e.z; ty = 1.3; near = 1.2; use = go = true; } }
    const dx = tx - h.x, dz = tz - h.z, far = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz) + (this.stuck > 0.7 ? 0.9 : 0);
    it.moveX = it.moveY = it.lookX = it.lookY = 0; it.use = it.attack = it.dodge = it.sprint = false; if (!go) return;
    const off = turn(h.yaw, yaw); it.lookX = -clamp(off, -6 * dt, 6 * dt); it.lookY = clamp(Math.atan2(ty - 1.62, Math.max(0.5, far)) - h.pitch, -3 * dt, 3 * dt);
    if (far > near) { it.moveY = Math.abs(off) < 1 ? 1 : 0; it.sprint = far > 9; this.stuck = h.speed < 0.5 ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5); } else { it.attack = hit && this.t % 0.6 < 0.3; it.use = use; }
  }
}
