/** Руки от первого лица. Клипы модели hands: «<вещь>_<состояние>», нет такого — «<вещь>_idle», потом «<состояние>», потом «idle». Вещь висит на socket_r. */
import { AnimationMixer, CylinderGeometry, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, Vector3, type AnimationAction, type Object3D } from 'three';
import { Anim, AnimNames } from '../net/proto.gen.ts';
import { model } from './assets.ts';
import { near } from './near.ts';
import type { HandsView } from './types.ts';

/** За что держатся руки на подъёме: перекладины лестницы едут вниз в такт клипу climb, поручни стоят в кулаках клипа board. Свои, а не вагонные: те под этим углом не видны. */
const IRON = new MeshStandardMaterial({ name: 'iron', color: 0x4b4640, roughness: 0.55, metalness: 0.5 }), STEP = 0.2177;
class Rails {
  readonly root = new Group(); private readonly steps = new Group(); private readonly posts = new Group();
  constructor() {
    const bar = (g: CylinderGeometry, to: Group, x: number, y: number, flat: boolean): void => { const m = new Mesh(g, IRON); m.position.set(x, y, 0); if (flat) m.rotation.z = Math.PI / 2; m.castShadow = false; m.frustumCulled = false; to.add(m); };
    const step = new CylinderGeometry(0.0125, 0.0125, 0.46, 10), post = new CylinderGeometry(0.0165, 0.0165, 1.5, 12);
    for (let i = -3; i < 4; i++) bar(step, this.steps, 0, i * STEP, true); for (const x of [-0.23, 0.23]) bar(post, this.steps, x, 0, false); for (const x of [-0.165, 0.165]) bar(post, this.posts, x, 0, false);
    this.root.add(this.steps, this.posts); this.root.visible = false; near(this.root);
  }
  /** clip — что играют руки, t — его время, с. */
  update(clip: string, t: number): void {
    const up = clip === 'climb', on = up || clip === 'board'; this.root.visible = on; if (!on) return; this.steps.visible = up; this.posts.visible = !up;
    if (up) { const k = t / 1.1 * 2; for (let i = 0; i < 7; i++) this.steps.children[i]!.position.y = 0.055 + (i - 3 - (k - Math.floor(k))) * STEP; this.root.position.set(0, 0, -0.43); this.root.rotation.set(0, 0, 0); }
    else { const a = Math.min(1, t / 0.12), b = Math.max(0, Math.min(1, (t - 0.44) / 0.14)); this.root.position.set(0, -1.1 * (1 - a * (2 - a)) - 1.1 * b * b, -0.4916); this.root.rotation.set(-0.236, 0, 0); }
  }
}

/** Полено под пилой и гвоздь в щепоти: лежат в осях рук и ходят по часам клипа, поэтому пила входит в дерево, а молоток бьёт по шляпке. Числа те же, что в clips.py. */
const STEEL = new MeshStandardMaterial({ name: 'nail', color: 0xa39c90, roughness: 0.42, metalness: 0.35 }), LEAN = new Vector3(0.40, 0.20, 0.89).normalize();
class Work {
  readonly root = new Group(); private readonly nail = new Group(); private readonly log = new Group();
  constructor(wood: Object3D) {
    const pin = new Mesh(new CylinderGeometry(0.0034, 0.0018, 0.09, 7), STEEL), head = new Mesh(new CylinderGeometry(0.0068, 0.0068, 0.0032, 12), STEEL); pin.position.y = -0.0425; for (const m of [pin, head]) { m.castShadow = false; m.frustumCulled = false; this.nail.add(m); }
    this.nail.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), LEAN); near(this.nail); // шляпкой к глазам и чуть вбок, иначе стержня не видно
    // Взгляд вниз на 50°: полено лежит от себя, верх к потолку вагона.
    wood.position.y = -0.043; this.log.rotation.set(0.8763, 0, 0); const turn = new Group(); turn.rotation.y = Math.PI / 2 + 0.06; turn.add(wood); this.log.add(turn); this.root.add(this.nail, this.log); this.root.visible = false;
  }
  update(clip: string, t: number): void {
    const saw = clip === 'saw_build', hit = clip === 'hammer_build'; this.root.visible = saw || hit; this.nail.visible = hit; this.log.visible = saw && t < 1.18; if (hit) this.nail.position.set(0.030, 0.030, -0.640).addScaledVector(LEAN, t > 0.65 ? 0.024 : 0.046);
    else if (saw) { const k = Math.min(1, t / 0.18), u = 1 - k * (2 - k); this.log.position.set(-0.08 * u, -0.0836 - 0.40 * u, -0.6946 + 0.10 * u); }
  }
}

/** Железо, которое появляется в руках само: перекладины и гвоздь. Для прогрева, чтобы первый гвоздь не собирал шейдер в кадре. */
export const iron = (): Object3D => { const g = new Group(), b = new CylinderGeometry(0.01, 0.01, 0.02, 5); g.name = 'iron'; g.add(new Mesh(b, IRON), new Mesh(b, STEEL)); near(g); return g; };

const ONCE = new Set(['board', 'attack', 'chop', 'hit', 'throw', 'gather', 'pull', 'stoke', 'shoot', 'dodge']);
/** Своего клипа нет: держим, как похожую вещь. */ const LIKE: Record<string, string> = { nailgun: 'hammer' };
export class Hands implements HandsView {
  readonly root = new Group(); ready = false;
  private mixer: AnimationMixer | null = null; private readonly acts = new Map<string, AnimationAction>(); private cur: AnimationAction | null = null; private socket: Object3D | null = null;
  private item: string | null = null; private held: Object3D | null = null; private log: Object3D | null = null; private rails: Rails | null = null; private work: Work | null = null; private clip = ''; private anim = 0; private speed = 0; private gone = false;
  constructor(private readonly items: (id: string) => Object3D, tint?: Record<string, number>) {
    void model('hands').then((m) => {
      if (!m || this.gone) return; const o = m.root; o.traverse((n) => { n.castShadow = false; n.frustumCulled = false; if (n.name === 'socket_r') this.socket = n; });
      near(o, tint); this.mixer = new AnimationMixer(o); for (const c of m.clips) this.acts.set(c.name, this.mixer.clipAction(c));
      this.mixer.addEventListener('finished', () => { this.anim = 0; this.play(); });
      this.root.add(o); this.ready = true; for (const n of ['wood', 'saw', 'hammer']) items(n); // инструмент берут на ходу: пусть уже лежит в памяти
      const i = this.item; this.item = null; this.setItem(i); this.play();
    });
  }
  setItem(item: string | null): void {
    if (item === this.item) return; this.item = item; this.held?.removeFromParent(); this.held = null; if (!this.mixer) return;
    if (item) { const h = this.held = this.items(item); (this.socket ?? this.root).add(h); } this.play();
  }
  setState(anim: number, speed: number): void { this.anim = anim & 127; this.speed = speed; this.play(true); }
  /** Рука под кадром: прошлая поза пропадает сразу, иначе она ещё 0,2 с подмешивается к новой. */
  cut(): void { const c = this.cur; if (!c) return; for (const a of this.acts.values()) if (a !== c) a.stop(); c.stopFading(); c.setEffectiveWeight(1); }
  private play(again = false): void {
    if (!this.mixer) return; const s = this.anim === Anim.climb && this.speed === 2 ? 'board' : AnimNames[this.anim] ?? 'idle', i = LIKE[this.item ?? ''] ?? this.item, a = this.acts, n = [`${i}_${s}`, ONCE.has(s) && !i ? s : '', `${i}_idle`, s, 'idle'].find((k) => a.has(k)); if (!n) return; this.clip = n; if (!this.rails && (n === 'climb' || n === 'board')) this.root.add((this.rails = new Rails()).root); if (!this.work && (n === 'saw_build' || n === 'hammer_build')) { const w = this.items('wood'); this.root.add((this.work = new Work(w)).root); this.log = w; }
    const act = a.get(n)!, once = n === 'saw_build' || ONCE.has(n.split('_').pop()!); if (act === this.cur && !(once && again)) return;
    act.reset(); act.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); act.clampWhenFinished = once; act.timeScale = this.speed < 0 ? -1 : 1; act.play(); // по лестнице вниз руки идут обратно
    if (this.cur && this.cur !== act) this.cur.crossFadeTo(act, once ? 0.07 : 0.2, false); this.cur = act;
  }
  /** Вещь догружается позже рук: без тени и с мягким светом она становится, только когда приехала. */
  update(dt: number): void { this.mixer?.update(dt); this.rails?.update(this.clip, this.cur?.time ?? 0); this.work?.update(this.clip, this.cur?.time ?? 0); this.soften(this.held); this.soften(this.log); }
  private soften(h: Object3D | null): void { if (h?.children.length && !h.userData.soft) { h.userData.soft = true; near(h); h.traverse((o) => { o.castShadow = false; o.frustumCulled = false; }); } }
  dispose(): void { this.gone = true; this.mixer?.stopAllAction(); this.root.removeFromParent(); this.root.clear(); }
}
