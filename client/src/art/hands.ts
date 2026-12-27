/** Руки от первого лица. Клипы модели hands: «<вещь>_<состояние>», нет такого — «<вещь>_idle», потом «<состояние>», потом «idle». Вещь висит на socket_r. */
import { AnimationMixer, Group, LoopOnce, LoopRepeat, type AnimationAction, type Object3D } from 'three';
import { AnimNames } from '../net/proto.gen.ts';
import { model } from './assets.ts';
import { near } from './near.ts';
import type { HandsView } from './types.ts';

const ONCE = new Set(['attack', 'chop', 'hit', 'throw', 'gather', 'pull', 'stoke', 'shoot', 'dodge']);
export class Hands implements HandsView {
  readonly root = new Group(); ready = false;
  private mixer: AnimationMixer | null = null; private readonly acts = new Map<string, AnimationAction>(); private cur: AnimationAction | null = null; private socket: Object3D | null = null;
  private item: string | null = null; private held: Object3D | null = null; private anim = 0; private speed = 0; private gone = false;
  constructor(private readonly items: (id: string) => Object3D, tint?: Record<string, number>) {
    void model('hands').then((m) => {
      if (!m || this.gone) return; const o = m.root; o.traverse((n) => { n.castShadow = false; n.frustumCulled = false; if (n.name === 'socket_r') this.socket = n; });
      near(o, tint); this.mixer = new AnimationMixer(o); for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c));
      this.mixer.addEventListener('finished', () => { this.anim = 0; this.play(); });
      this.root.add(o); this.ready = true; const i = this.item; this.item = null; this.setItem(i); this.play();
    });
  }
  setItem(item: string | null): void {
    if (item === this.item) return; this.item = item; this.held?.removeFromParent(); this.held = null; if (!this.mixer) return;
    if (item) { const h = this.held = this.items(item); (this.socket ?? this.root).add(h); } this.play();
  }
  setState(anim: number, speed: number): void { this.anim = anim & 127; this.speed = speed; this.play(true); }
  private play(again = false): void {
    if (!this.mixer) return; const s = AnimNames[this.anim] ?? 'idle', i = this.item, a = this.acts, n = [`${i}_${s}`, ONCE.has(s) && !i ? s : '', `${i}_idle`, s, 'idle'].find((k) => a.has(k)); if (!n) return;
    const act = a.get(n)!, once = ONCE.has(n.split('_').pop()!); if (act === this.cur && !(once && again)) return;
    act.reset(); act.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); act.clampWhenFinished = once; act.timeScale = this.speed < 0 ? -1 : 1; act.play(); // по лестнице вниз руки идут обратно
    if (this.cur && this.cur !== act) this.cur.crossFadeTo(act, once ? 0.07 : 0.2, false); this.cur = act;
  }
  /** Вещь догружается позже рук: без тени и с мягким светом она становится, только когда приехала. */
  update(dt: number): void { this.mixer?.update(dt); const h = this.held; if (h?.children.length && !h.userData.soft) { h.userData.soft = true; near(h); h.traverse((o) => { o.castShadow = false; o.frustumCulled = false; }); } }
  dispose(): void { this.gone = true; this.mixer?.stopAllAction(); this.root.removeFromParent(); this.root.clear(); }
}
