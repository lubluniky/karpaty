/** Руки: отставание от взгляда, шаг, дыхание, смена предмета. Свой угол 50° и глубину даёт движок (engine.hold), координаты — в осях камеры. */
import { Object3D } from 'three';
import type { Engine } from '../engine/types.ts';
import { Anim } from '../net/proto.gen.ts';
import type { Art, HandsView } from './art.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { clamp, ease } from './math.ts';

export class Hands {
  readonly view: HandsView; private readonly rig = new Object3D(); private item: string | null | undefined; private down = 1; private next: string | null = null; private anim = -1; private run = 0; private busy = 0;
  constructor(private readonly engine: Engine, art: Art) { this.view = art.createHands(); this.rig.rotation.order = 'YXZ'; this.rig.add(this.view.root); engine.hold(this.rig); }
  set(item: string | null): void { this.next = item; }
  update(dt: number, h: Hero, eyes: Eyes): void {
    if (this.item === undefined) { this.item = this.next; this.view.setItem(this.item); }
    const swap = this.next !== this.item; this.down += ((swap || h.hop >= 0 ? 1 : 0) - this.down) * ease(swap ? 16 : 9, dt);
    if (swap && this.down > 0.92) { this.item = this.next; this.view.setItem(this.item); }
    const a = h.anim & 127, seq = a | (h.beat & 0xffff) << 8; if (seq !== this.anim) { this.anim = seq; this.view.setState(a === Anim.crouch ? Anim.walk : a, h.speed); }
    // Билет держим на виду: его читают вслух. В покое руки внизу и по краям: середина экрана — для того, кто стоит между елями. Вверх идут только на дело.
    const act = h.busy && h.hop < 0; this.busy += ((act ? 1 : 0) - this.busy) * ease(act ? 22 : 5, dt); const paper = this.item?.startsWith('ticket') ?? false, low = paper ? -0.9 : 1 - this.busy, wide = this.engine.camera.aspect > 1.9 ? 1 : 0;
    this.view.update(dt); const s = eyes.sway, p = eyes.phase; this.run += ((h.speed > 4.4 ? 1 : 0) - this.run) * ease(6, dt);
    this.rig.position.set(low * (0.05 + wide * 0.05) + Math.sin(p) * 0.011 * s + eyes.lagYaw * 0.12, low * (-0.055 - wide * 0.03) - Math.abs(Math.cos(p)) * 0.014 * s - this.down * 0.42 - h.thud * 0.05 + Math.sin(this.engine.time * 1.7) * 0.003, 0.01 * s);
    this.rig.rotation.set(-eyes.lagPitch * 0.8 - this.down * 0.5 - this.run * 0.16, -eyes.lagYaw * 0.9, clamp(eyes.lagYaw * 0.7, -0.08, 0.08) + this.run * 0.08);
  }
  dispose(): void { this.engine.drop(this.rig); this.view.dispose(); }
}
