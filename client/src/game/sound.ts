/** Что слышно по смыслу момента. Сам звук делает client/src/audio, здесь только «когда»: дождь стихает, перед первым стуком всё замирает, поезд тронулся — отпустило. */
import type { Vector3 } from 'three';
import { Kind, Phase, Weather } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { World } from '../world/types.ts';
import type { audio as Full, LoopHandle } from '../audio/index.ts';
import type { Audio } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import { PEACE } from './data.ts';
import type { Hero } from './hero.ts';
import { Later as Late, scares } from './later.ts';
import { clamp } from './math.ts';
import { car } from './train.ts';
import type { Rolling } from './trainview.ts';

/** Заглушка умеет меньше настоящего звука, поэтому всё сверх договора зовём через ?. */
type Ears = Audio & Partial<Pick<typeof Full, 'preload' | 'theme' | 'threat' | 'loop' | 'floor'>> & { scene(name: string, amount?: number, now?: boolean): void; play(name: string, pos?: Vector3, volume?: number, close?: boolean): void };
interface Spot { x: number; y: number; z: number }
interface Later { t: number; f: () => void }
export const TREES: ReadonlySet<string> = new Set(['spruce', 'deadwood']);
const ROOF = 3.2;
/** Сколько всё молчит до первого стука, с. */
const HOLD = 2.6;
/** Тишина держится, пока звук не кончится, с. */
const LONG: Record<string, number> = { 'hear.breath': 4.6, 'hear.steps': 4.2, 'hear.roof': 6.4 };

export class Sound {
  world: World | null = null;
  private readonly late: Late; private readonly a: Ears; private readonly off: (() => void)[] = []; private readonly later: Later[] = []; private readonly tone = { v: 0, fire: 0, pressure: 0, throttle: 0, brake: 0 };
  private t = 0; private chapter = 0; private placed = false; private wake = 0; private rain = 0; private hush = 0; private tick = 0; private knocked = false; private afraid = 0; private relief = 0; private pole: Spot | null = null; private needle = 0; private danger = 0; private phase = -1; private sawed = -9; private seen: Seen | null = null; private blank = 0; private groan = 0; private wait = 0; private clack = 0; private jolted = false; private hiss: LoopHandle | null = null; private feet = 0; private footAt = 0;

  constructor(private readonly net: Net, audio: Audio, private readonly beings: Beings, private readonly hero: Hero, private readonly roll: Rolling) {
    this.a = audio as Ears;
    this.late = new Late(net, beings, hero, { play: (n, p, v, c) => this.play(n, p, v, c), still: (s) => this.still(s), after: (s, f) => this.after(s, f), glass: () => this.glass(), quiet: () => this.t < this.hush });
    this.off.push(
      net.on('object', (i: number, st: number) => { const w = this.world; if (!this.placed || st !== 1 || !w || !TREES.has(w.objectType(i))) return; const p = { x: 0, y: 0, z: 0 }; w.objectPos(i, p); this.play('tree_fall', p); }),
    );
  }
  dispose(): void { for (const f of this.off) f(); this.late.dispose(); this.hiss?.stop(); }
  private play(name: string, p?: Spot, volume?: number, close?: boolean): void { this.a.play(name, p as Vector3 | undefined, volume, close); }
  after(sec: number, f: () => void): void { this.later.push({ t: this.t + sec, f }); }
  /** Всё вокруг уходит на столько секунд. Остаётся то, что рядом, и голос. */
  /** Столб без проводов договорил, но не выключился: заедает на обрывке вальса, пока поезд стоит. */
  said(key: string, p: Spot | undefined, sec = 3): void { this.late.said(key, sec); if (key === 'scene.ch1.speaker.2' && p) { this.pole = { x: p.x, y: p.y + 4, z: p.z }; this.needle = this.t + 11; } }
  private still(sec: number): void { this.hush = Math.max(this.hush, this.t + sec); }

  // ——— события, у которых есть смысл ———
  /** Звук с сервера. true — его сыграет сам момент, со своей тишиной вокруг. */
  own(key: string, p: Spot | undefined): boolean { return this.late.own(key, p); }
  /** По чему идут вне поезда. */
  ground(x: number, z: number, y: number): string { return this.late.ground(x, z, y, this.world) ?? 'step_forest'; }
  /** Стук в хвостовую дверь. Самый первый: сначала две с половиной секунды полной тишины, потом три удара костяшками. */
  knock(p: Spot, shake: () => void): void {
    const q = { x: p.x, y: p.y, z: p.z };
    if (this.knocked) { this.play('door_knock', q); shake(); return; }
    this.knocked = true; this.still(HOLD + 1.6); this.after(HOLD, () => { this.play('knock_three', q); shake(); });
  }
  /** Пила: сервер шлёт ход от каждого из двоих, а полотно у них одно. */
  saw(p: Spot): void { if (this.t - this.sawed < 0.5) return; this.sawed = this.t; this.play('saw', { x: p.x, y: p.y, z: p.z }); }
  /** Голос, который не Віра: шипение пропадает раньше, чем он заговорит. */
  alone(sec: number): void { this.still(sec + 1.2); }
  /** Чей это шаг и по чему. */
  foot(s: Seen): void {
    if (s.name === 'controller' && this.chapter === 3) return; // его шаги шлёт сервер
    // Толпа у двери топочет, но не пулемётом: дальних слышно, только пока молчат ближние.
    this.feet = Math.min(2.5, this.feet + (this.t - this.footAt) * 7); this.footAt = this.t; if (this.feet < (s.partner || s.name === 'mavka' ? 0 : s.d2 < 16 ? 1 : 1.8)) return; this.feet -= 1;
    const h = s.y; this.play(s.e.frame ? (s.e.y > ROOF ? 'roof_step' : 'step_wood') : this.byTrain(s.x, s.z) ? 'step_gravel' : this.ground(s.x, s.z, s.y), { x: s.x, y: h, z: s.z }, s.partner || s.name === 'mavka' ? 0.7 : this.chapter === 5 ? 0.6 : 0.9); }
  private byTrain(x: number, z: number): boolean { const f = this.net.state.frames; for (let i = 1; i < f.length; i++) { const p = f[i]; if (!p) continue; const dx = x - p.x, dz = z - p.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw), q = car(i); if (Math.abs(dx * c - dz * s) < 4 && Math.abs(dx * s + dz * c) < (q ? q.len / 2 : 5) + 2) return true; } return false; }

  /** hear.*: слышит один. Голоса у этих строк нет: они называют звук, поэтому звучит он сам. true — строку покажем позже, вместе со звуком. */
  hear(key: string, show: () => void): void {
    const h = this.hero, yaw = h.wyaw, bx = -Math.sin(yaw), bz = -Math.cos(yaw), at = (back: number, side: number, up: number): Spot => ({ x: h.at.x + bx * back + bz * side, y: h.at.y + up, z: h.at.z + bz * back - bx * side });
    const wait = key === 'hear.knock' && !this.knocked ? HOLD : key === 'hear.breath' ? 1.4 : 0.9; if (key === 'hear.knock') this.knocked = true;
    this.still(wait + (LONG[key] ?? 2.4)); this.after(wait + 0.5, show);
    this.after(wait, () => {
      switch (key) {
        case 'hear.knock': this.play('window_knock', this.glass() ?? at(1, 1, 1.6), 1, true); break;
        case 'hear.knock_in': this.play('knock_three', at(1.8, 0.8, 1), 0.7); break;
        case 'hear.breath': this.play('glass_breath', this.glass() ?? at(1, 1, 1.6), 1, true); break;
        case 'hear.sigh': this.play('sigh', at(0.9, 0.5, 1.5), 2.4, true); break;
        case 'hear.seat': this.play('seat', at(2.6, 0.8, 0.8), 2.4, true); break;
        // Свои шаги уже кончились, а эти ещё идут.
        case 'hear.steps': for (let i = 0; i < 6; i++) this.after(i * 0.62, () => this.play('step_forest', at(6 - i * 0.55, 1.4, 0), 3.2, true)); break;
        case 'hear.roof': for (let i = 0; i < 6; i++) this.after(i * 1.05, () => this.play('roof_step', at(3 - i * 1.1, 0.3, 2.4), 1.5, true)); break;
        default: break;
      }
    });
  }
  /** Ближайшее окно этого вагона, точка сразу за стеклом. */
  private glass(): Spot | null {
    let best: Seen | null = null, low = 9; const l = this.beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.name === 'window' && v.e.frame === this.hero.frame && v.d2 < low) { low = v.d2; best = v; } } if (!best) return null;
    const p = this.net.state.frames[best.e.frame], s = Math.sign(best.e.x) * 0.3; return { x: best.x + s * Math.cos(p?.yaw ?? 0), y: best.y + 0.4, z: best.z - s * Math.sin(p?.yaw ?? 0) };
  }

  /** Поезд тронулся или осада кончилась: одно дыхание, и дальше только колёса. */
  private ease(): void { if (this.afraid < 0.35) return; this.afraid = 0; this.relief = this.t + 14; this.after(2.4, () => this.play('relief')); }

  /** Глава 5: паровоз под окном замолкает вместе со словами над чашкой и дышит снова, когда позвали домой. Считаем по миру, а не по реплике: вернувшийся после обрыва её не услышит. */
  private cup = 0;
  private quiet(dt: number): boolean {
    const q = this.net.state.quests; let on = false; if (this.chapter === PEACE) for (let i = 0; i < q.length; i++) if (q[i]!.id === 'ch5.wait' && !q[i]!.done) on = true;
    if (on) { on = false; const l = this.beings.list; for (let i = 0; i < l.length; i++) if (l[i]!.name === 'vira' && (l[i]!.e.state & 8) !== 0) on = true; }
    this.cup = on ? this.cup + dt : 0; return this.cup > 4;
  }

  update(dt: number, eye: Vector3): void {
    const { a, net, hero: h } = this, s = net.state; this.t += dt; const t = this.t;
    if (s.chapter && s.chapter !== this.chapter) { this.chapter = s.chapter; this.placed = false; this.blank = 0; void a.preload?.(s.chapter); }
    if (!this.placed && (s.quests[0] || (this.blank += dt) > 1)) { // первый кадр на месте: тема меню уходит, и мы просыпаемся
      this.placed = true; a.theme?.(null); this.phase = s.world.phase; this.knocked = false; this.afraid = 0;
      if (this.asleep() && s.world.t < 25) { this.wake = 7.5; this.rain = 0; this.jolted = false; } else this.rain = this.wet();
    }
    for (let i = this.later.length - 1; i >= 0; i--) { const q = this.later[i]!; if (q.t <= t) { this.later.splice(i, 1); q.f(); } }

    // Просыпаемся под колёса: они ещё стучат, глуше и глуше, толчок — и слышно, что идёт дождь и поезд стоит.
    let ride = clamp(Math.abs(s.train.v) / 14, 0, 1), dream = 0; if (this.wake > 0) { this.wake -= dt; const k = this.wake > 2.6 ? 1 : clamp((this.wake - 1.6) / 1, 0, 1); ride = Math.max(ride, 0.38 * k); dream = 0.3 * clamp((this.wake - 1) / 4, 0, 1); if (k > 0.3 && (this.clack -= dt) <= 0) { this.clack = 0.92 / k; this.a.play('rail_joint', undefined, 0.8 * k); } if (this.wake < 1.9 && !this.jolted) { this.jolted = true; this.play('wagon_jolt', { x: eye.x + Math.sin(h.wyaw) * 2.5, y: eye.y - 1, z: eye.z + Math.cos(h.wyaw) * 2.5 }, 1.2); } }
    // Дождь из сна стихает, пока слушают рацию: в лесу остаются только капли.
    const wet = this.wet(), goal = this.asleep() ? Math.max(wet, this.wake > 0.4 ? 0 : 0.42) : wet; this.rain += clamp(goal - this.rain, -dt / 40, dt / 16);
    a.listener(eye.x, eye.y, eye.z, h.wyaw); a.scene('ride', ride, this.wake > 7.4); a.scene('inside', h.frame > 1 && !h.roof ? 1 : 0); a.scene('cab', h.frame === 1 && !h.roof ? 1 : 0); a.scene('storm', this.rain * (0.78 + 0.22 * Math.sin(t * 0.37) * Math.sin(t * 0.11 + 1))); a.scene('hush', t < this.hush || this.quiet(dt) ? 1 : dream);
    const loco = s.frames[1]; if (loco && a.train) { const q = this.tone, r = s.train; q.v = r.v; q.fire = r.fire / 100; q.pressure = r.pressure / 100; q.throttle = r.throttle / 100; q.brake = r.brake / 100; a.train(loco, loco.yaw, q); }

    let near: Seen | null = null, d2 = 1e9; const l = this.beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind === Kind.monster && v.hp !== 0 && (v.e.state & 1) === 0 && v.d2 < d2 && scares(v, s.chapter)) { d2 = v.d2; near = v; } }
    if (near && d2 < 90) { a.threat?.(near); this.seen = near; } else if (this.seen) { a.threat?.(null); this.seen = null; }
    const close = clamp(1 - Math.sqrt(d2) / 16, 0, 1), calm = t < this.relief && close < 0.5; this.danger = calm ? 0 : Math.max(close, s.world.danger / 100 * 0.6); a.scene('danger', this.danger); this.afraid = Math.max(this.danger, this.afraid - dt / 90);
    if (s.world.phase !== this.phase) { if (this.phase === Phase.stop && s.world.phase !== Phase.stop) this.ease(); this.phase = s.world.phase; }

    // Очередь у поезда ждёт молча, но не беззвучно: переминается, шуршит билетами, шмыгает носом и вежливо откашливается.
    if (s.world.phase === Phase.stop && t > this.wait && t > this.hush) {
      this.wait = t + 3; let n = 0, pick: Seen | null = null; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.kind === Kind.monster && v.hp !== 0 && (v.e.state & 1) !== 0 && v.e.speed < 0.3 && v.d2 > 20 && v.d2 < 1600 && scares(v, s.chapter) && Math.random() * ++n < 1) pick = v; }
      if (pick && n > 1) { const q = Math.random(); this.play(q < 0.4 ? 'queue_shift' : q < 0.62 ? 'queue_paper' : q < 0.84 ? 'queue_sniff' : 'queue_ahem', { x: pick.x, y: pick.y + (q < 0.4 ? 0 : 1.5), z: pick.z }, 1 + Math.random() * 0.6); this.wait = t + (4 + Math.random() * 11) * (1 - s.world.danger / 150); } // чем дольше стоим, тем нетерпеливее
    }
    if (this.placed) { this.late.update(dt, s.chapter, this.world); a.floor?.(this.ground(h.at.x, h.at.z, h.at.y)); }
    if (this.pole && s.world.phase !== Phase.stop) this.pole = null;
    if (this.pole && t > this.needle && t > this.hush) { this.play('pole_waltz', this.pole); this.needle = t + 17 + Math.random() * 16; }
    // Дорога длинная: вагон то скрипнет над головой, то лязгнет сцепкой, то дрогнет железом. Ровный гул усыпляет и врёт.
    if (Math.abs(s.train.v) > 5 && t > this.groan && t > this.hush) { if (this.groan) { const q = Math.random(), c = h.frame || 2, g = this.roll.groups[c], m = g?.matrix.elements, z = q < 0.55 ? Math.random() * 6 - 3 : q < 0.8 ? -5.4 : Math.random() * 8 - 4, y = q < 0.55 ? 2.2 : 0.2; if (m) this.play(q < 0.55 ? 'wagon_creak' : q < 0.8 ? 'wagon_knock' : 'wagon_rattle', { x: m[4]! * y + m[8]! * z + m[12]!, y: m[5]! * y + m[9]! * z + m[13]!, z: m[6]! * y + m[10]! * z + m[14]! }, 0.6 + Math.random() * 0.6); } this.groan = t + 4 + Math.random() * 9; }
    // Часы в салоне: стрелка дёргается на месте.
    if ((this.tick -= dt) <= 0) { this.tick = 1; const p = h.frame === 2 ? this.fitting(2, 'clock') : null; if (p) this.play('clock_tick', p); }
    // Рация в кабине шипит, пока ей не ответили: её находят на слух раньше, чем глазами. Волна то ближе, то дальше.
    if (this.wake <= 1 && this.asleep()) { const p = this.fitting(1, 'radio'); if (p) { this.hiss ??= a.loop?.('radio.static', p, 0, 'near') ?? null; this.hiss?.move(p.x, p.y, p.z); this.hiss?.gain(0.8 + 4 * Math.pow(Math.max(0, Math.sin(t * 0.75)), 3)); } } else if (this.hiss) { this.hiss.stop(); this.hiss = null; }
  }
  /** Где сейчас эта деталь вагона. */
  private fitting(f: number, id: string): Spot | null { const c = car(f)?.fittings.find((x) => x.id === id), g = this.roll.groups[f]; if (!c || !g) return null; const [x, y, z] = c.at, m = g.matrix.elements; return { x: m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, y: m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, z: m[2]! * x + m[6]! * y + m[10]! * z + m[14]! }; }
  private wet(): number { const w = this.net.state.world.weather; return w === Weather.storm ? 1 : w === Weather.rain ? 0.7 : 0; }
  /** Самое начало: проснулись и ещё не поговорили с рацией. */
  private asleep(): boolean { const q = this.net.state.quests; if (this.chapter === 1) for (let i = 0; i < q.length; i++) if (!q[i]!.done && (q[i]!.id.endsWith('wake') || q[i]!.id.endsWith('radio'))) return true; return false; }
}
