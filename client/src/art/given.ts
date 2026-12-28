/** Вещь попутчика у напарника и у того, кто им притворился: висит на поясе, по нажатию оказывается в руке. Руки ведут дорожки partner-gifts.json (src/partner/gifts.py) поверх любого клипа: способность жмут и на бегу, ноги идут дальше. */
import { Quaternion, type Object3D } from 'three';
import { tracks } from './assets.ts';
import { course, drive, GIFTS, glowing, type Way } from './gifts.ts';

type Keys = [number, number][];
interface Track { gift: string; dur: number; w: Keys; item: number[]; keys: [number, number[]][] }
interface Book { m: Record<string, Track>; f: Record<string, Track> }
interface Ways { parts?: Record<string, Record<string, Keys>>; mv?: Record<string, Record<string, Way>> }
/** Порядок костей в дорожке: правая рука, потом левая. */
export const REACH = ['r', 'l'].flatMap((s) => ['upperarm', 'forearm', 'hand', 'fingers', 'grip', 'thumb'].map((b) => `${b}_${s}`));
const a = new Quaternion(), b = new Quaternion(), up = new Quaternion();
/** Нет гнезда socket_belt — висит у правого бедра, метры для роста 1,75. */
const BELT = [-0.178, -0.012, 0.075] as const;

export class Given {
  /** Сама вещь: к ней цепляют звук, пар и свет. */ thing: Object3D | null = null; private who = 0; private run: Track | null = null; private name = ''; private t = 0; private w = 0; private book: Book | null = null; private ways: Ways | null = null;
  private readonly arms: (Object3D | undefined)[]; private inHand = false; private clock = 0; private waiting = false; private wait = 0; private lamps: { emissiveIntensity: number }[] | null = null;
  constructor(private readonly bones: Map<string, Object3D>, private readonly body: Object3D, private readonly fig: 'm' | 'f', private readonly tall: number, private readonly items: (id: string) => Object3D) {
    this.arms = REACH.map((n) => bones.get(n)); void tracks<Book>('partner-gifts').then((x) => { this.book = x; }); void tracks<Ways>('hands-gifts').then((x) => { this.ways = x; });
  }
  hero(who: number): void { if (who === this.who) return; this.who = who; this.thing?.removeFromParent(); this.thing = this.lamps = null; this.run = null; this.w = 0; const id = GIFTS[who]; if (id) { this.thing = this.items(id); this.belt(); } }
  ability(who: number, kind: number): boolean {
    this.hero(who); const n = `${GIFTS[who]}_use`, all = this.book?.[this.fig], k = kind && all?.[`${n}${kind + 1}`] ? `${n}${kind + 1}` : n, run = all?.[k]; if (!run) return false;
    this.run = run; this.name = k; this.t = 0; return true;
  }
  answer(on: boolean): void { this.waiting = on; }
  /** Из запаса: прошлого жеста нет. */
  stop(): void { this.run = null; this.w = this.wait = 0; this.waiting = false; if (this.inHand) this.belt(); }
  private belt(): void { const o = this.thing, s = this.bones.get('socket_belt') ?? this.bones.get('hips'), k = this.tall / 1.75; if (!o || !s) return; this.inHand = false; s.add(o); o.quaternion.identity(); if (s.name === 'socket_belt') o.position.set(0, 0, 0); else o.position.set(BELT[0] * k, BELT[1] * k, BELT[2] * k); }
  private take(): void { const o = this.thing, s = this.bones.get('socket_hand_r'), i = this.run?.item; if (!o || !s || !i) return; this.inHand = true; s.add(o); o.quaternion.fromArray(i, 0); o.position.fromArray(i, 4); }
  /** После клипа, хвата и перед взглядом. Возвращает, занята ли правая рука вещью: тогда прежнюю прячут. */
  update(dt: number, show: boolean): boolean {
    const o = this.thing, r = this.run; this.clock += dt; if (!o) return false; o.visible = show; this.dress(o);
    if (r) {
      const t = this.t += dt, w = this.w = Math.min(1, Math.max(0, course(r.w, t))); let i = 1; while (i < r.keys.length - 1 && r.keys[i]![0] < t) i++;
      const [t0, k0] = r.keys[i - 1]!, [t1, k1] = r.keys[i]!, u = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0))), m = u * u * (3 - 2 * u), s = w * w * (3 - 2 * w);
      for (let n = 0; n < this.arms.length && n * 4 + 3 < k0.length; n++) {
        const e = this.arms[n]; if (!e) continue; a.fromArray(k0, n * 4).slerp(b.fromArray(k1, n * 4), m);
        if (n % 6 === 0) { up.identity(); for (let p = e.parent; p && p !== this.body; p = p.parent) up.premultiply(p.quaternion); a.premultiply(up.invert()); } // плечо задано в осях фигуры: корпус в беге клонится, вещь остаётся ровной
        e.quaternion.slerp(a, s);
      }
      if (!this.inHand && w > 0.35 && t < r.dur / 2) this.take(); else if (this.inHand && w < 0.35 && t > r.dur / 2) this.belt(); if (t >= r.dur) { this.run = null; this.w = 0; if (this.inHand) this.belt(); }
    }
    const way = this.run ? this.ways?.parts?.[this.name] : undefined;
    drive(o, this.ways?.mv?.[GIFTS[this.who]!], way, this.t);
    for (const l of this.lamps ?? []) l.emissiveIntensity = 0.5 + 2.6 * (way?.glow ? course(way.glow, this.t) : 0.12);
    this.wait += ((this.waiting && !this.inHand ? 1 : 0) - this.wait) * Math.min(1, dt * 8); if (!this.inHand) { const c = this.clock, k = this.wait * Math.max(0, Math.sin(c * 4.4)) ** 3; o.rotation.set(Math.sin(c * 47) * 0.05 * k, 0, Math.sin(c * 53) * 0.07 * k); }
    return this.inHand;
  }
  /** Модель приезжает позже вызова. Светится своим материалом: у игрока в руках такая же вещь. */
  private dress(o: Object3D): void { if (this.lamps || !o.children.length) return; this.lamps = glowing(o); o.traverse((n) => { n.castShadow = false; }); }
}
