/** Руки: свой угол обзора 50°, отставание от взгляда, шаг, дыхание. Рисуются в общей сцене перед глазом, но не режутся о стены. */
import { Object3D, type PerspectiveCamera } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Art, HandsView } from './art.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { clamp, ease } from './math.ts';

const HANDS = Math.tan(25 * Math.PI / 180), NEAR = 0.35;
export class Hands {
  readonly view: HandsView; private readonly rig = new Object3D(); private item: string | null | undefined; private down = 1; private next: string | null = null; private anim = -1; private run = 0;
  constructor(private readonly engine: Engine, art: Art) { this.view = art.createHands(); this.rig.add(this.view.root); engine.scene.add(this.rig); this.rig.rotation.order = 'YXZ'; this.view.root.rotation.order = 'YXZ'; }
  set(item: string | null): void { this.next = item; }
  update(dt: number, h: Hero, eyes: Eyes, cam: PerspectiveCamera): void {
    // Смена предмета: опустили, поменяли, подняли.
    if (this.item === undefined) { this.item = this.next; this.view.setItem(this.item); }
    const swap = this.next !== this.item; this.down += ((swap || h.hop >= 0 ? 1 : 0) - this.down) * ease(swap ? 16 : 9, dt);
    if (swap && this.down > 0.92) { this.item = this.next; this.view.setItem(this.item); }
    const a = h.anim & 127, seq = a | (h.beat & 0xffff) << 8; if (seq !== this.anim) { this.anim = seq; this.view.setState(a === Anim.sneak ? Anim.walk : a, h.speed); }
    this.view.update(dt);
    // Тот же вид под другим углом: по экрану растянуть, всё вместе поднести к глазу, чтобы стены не резали.
    const k = Math.tan(cam.fov * Math.PI / 360) / HANDS; this.rig.scale.set(k * NEAR, k * NEAR, NEAR); this.rig.position.copy(cam.position); this.rig.quaternion.copy(cam.quaternion);
    const s = eyes.sway, p = eyes.phase; this.run += ((h.speed > 4.4 ? 1 : 0) - this.run) * ease(6, dt);
    const r = this.view.root; r.position.set(Math.sin(p) * 0.011 * s + eyes.lagYaw * 0.12, -Math.abs(Math.cos(p)) * 0.014 * s - this.down * 0.42 - h.thud * 0.05 + Math.sin(this.engine.time * 1.7) * 0.003 - h.crouch * 0.01, 0.01 * s);
    r.rotation.set(-eyes.lagPitch * 0.8 - this.down * 0.5 - this.run * 0.16, -eyes.lagYaw * 0.9, clamp(eyes.lagYaw * 0.7, -0.08, 0.08) + this.run * 0.08);
  }
  dispose(): void { this.engine.scene.remove(this.rig); this.view.dispose(); }
}
