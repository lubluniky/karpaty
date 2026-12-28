/** Звук «Кінцевої». Игра зовёт unlock, listener, play, scene; остальное движок додумывает сам: стук колёс, выхлоп, тишину после остановки.
 *  Слушатель всегда стоит в нуле, а мир двигаем вокруг него: так не нужны AudioListener.positionX, которых нет в части Safari. */
import type { Vector3 } from 'three';
import { decode, markAt, type Bank, type Clip, type Loaded } from './bank.ts';
import { NAMES, WAVE } from './names.ts';
import { ABILITY, BREATH, BURST, CHOOSE, COOL, DENY, ECHO, HELD, HUM, PAIRS, RIDE, SEAT, WINDOW, groups, night as dusk, weak, type Beat, type ChooseStep, type From, type Night } from './heroes.ts';
import { keepAudio } from '../platform/audio.ts';

export interface TrainSound { v: number; fire?: number; pressure?: number; throttle?: number; brake?: number }
export interface LoopHandle { move(x: number, y: number, z: number): void; gain(k: number): void; rate(k: number): void; stop(): void }
interface P3 { x: number; y: number; z: number }
type Bus = 'world' | 'near' | 'amb' | 'voice' | 'music';

let inTunnel = false;
const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
const soft = (x: number): number => { const t = clamp(x); return t * t * (3 - 2 * t); };
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const BASE = typeof location !== 'undefined' && location.pathname.includes('/sandbox/') ? '../assets/audio/' : './assets/audio/';
/** Ход на полной скорости: едут десять минут подряд, и поверх говорит Віра. */
const TRIP = 0.62;
/** Путь на один выхлоп, стык рельса, шаг вагонов, база тележки, м. Выхлоп вдвое реже настоящего: частый на слух — швейная машинка, а не тяжёлый паровоз. */
const BEAT = 2.36 / 2, JOINT = 9, CAR = 10.85, AXLE = 1.1;

/** Съёмка ролика кладёт сюда OfflineAudioContext и шагает по кадрам: время тогда стоит, пока его не сдвинут. */
const given = (): AudioContext | undefined => (globalThis as { karpatyAudioContext?: AudioContext }).karpatyAudioContext;
let filming = false;
/** Проверка звука слушает, что и когда прозвучало: assets/audio/src/ear.mjs. */
const spy = (globalThis as { karpatySpy?: (id: string, t: number, loud: number, far: number, what: string) => void }).karpatySpy;
let ctx: AudioContext | null = null, bank: Bank | null = null, bankWait: Promise<Bank | null> | null = null;
const files = new Map<string, Loaded>(), wanted = new Set<string>();
const me = { x: 0, y: 0, z: 0, sin: 0, cos: 1 };
/** Чего хочет игра. Сглаживает движок. */
const want: Record<string, number> = { ride: 0, inside: 0, cab: 0, tunnel: 0, bridge: 0, danger: 0, night: 1, storm: 0, viaduct: 0, hush: 0, snow: 0 };
const now_: Record<string, number> = { ...want };
const vol = { sound: 1, music: 1 };

// ——— граф ———
interface Graph { bus: Record<Bus, GainNode>; lp: BiquadFilterNode; worldG: GainNode; ambLp: BiquadFilterNode; duck: GainNode; sfx: GainNode; say: GainNode; music: GainNode; forest: GainNode; room: GainNode; tunnel: GainNode; out: GainNode }
let G: Graph | null = null;

/** Отклик места: редкие ранние отражения и хвост. dark — насколько хвост глуше к концу. */
function impulse(c: BaseAudioContext, sec: number, dark: number, taps: number, spread: number, pre = 0): AudioBuffer {
  const r = c.sampleRate, n = Math.ceil(sec * r), b = c.createBuffer(2, n, r);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let y = 0;
    for (let i = Math.floor(pre * r); i < n; i++) { const t = i / r, k = Math.exp(-6.9 * t / sec), a = Math.min(0.98, dark * (0.35 + 0.65 * t / sec)); y += (1 - a) * ((Math.random() * 2 - 1) - y); d[i] = y * k * Math.min(1, (t - pre) / 0.02) / Math.sqrt(1 - a + 0.02); }
    for (let i = 0; i < taps; i++) { const t = pre + spread * (i + Math.random()) / taps; d[Math.min(n - 1, Math.floor(t * r))]! += (Math.random() < 0.5 ? -1 : 1) * 3 * Math.exp(-3 * t / spread); }
    let e = 0; for (let i = 0; i < n; i++) e += d[i]! * d[i]!; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i]! *= g;
  }
  return b;
}

function build(c: AudioContext): Graph {
  const gain = (v = 1): GainNode => { const g = c.createGain(); g.gain.value = v; return g; };
  const low = (f: number): BiquadFilterNode => { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = f; q.Q.value = 0.5; return q; };
  const conv = (b: AudioBuffer): ConvolverNode => { const q = c.createConvolver(); q.normalize = false; q.buffer = b; return q; };
  const out = gain(0.9), lim = c.createDynamicsCompressor(), sfx = gain(), say = gain(), music = gain(), duck = gain(), worldG = gain(), lp = low(18000), ambLp = low(18000);
  lim.threshold.value = -7; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.16;
  lim.connect(out).connect(c.destination);
  const bus: Graph['bus'] = { world: gain(), near: gain(), amb: gain(), voice: gain(), music: gain() };
  bus.world.connect(lp).connect(worldG).connect(duck); bus.near.connect(duck); bus.amb.connect(ambLp).connect(duck); duck.connect(sfx).connect(lim);
  bus.voice.connect(say).connect(lim); bus.music.connect(music).connect(lim);
  const forest = gain(), room = gain(0), tunnel = gain(0);
  // Лес отвечает поздно и глухо, вагон — сразу и коротко, тоннель — долго.
  forest.connect(conv(impulse(c, 1.9, 0.86, 9, 0.5, 0.05))).connect(bus.world);
  room.connect(conv(impulse(c, 0.24, 0.6, 14, 0.03))).connect(duck);
  tunnel.connect(conv(impulse(c, 2.6, 0.7, 20, 0.12))).connect(duck);
  return { bus, lp, worldG, ambLp, duck, sfx, say, music, forest, room, tunnel, out };
}

// ——— голоса: постоянный запас, на звук создаётся только источник ———
interface Voice { g: GainNode; send: GainNode; p: PannerNode | null; bus: AudioNode | null; room: AudioNode | null; src: AudioBufferSourceNode | null; end: number; loud: number; x: number; y: number; z: number; /** едет вместе с нами: x, y, z — сдвиг от слушателя */ ride: boolean }
const pools: { flat: Voice[]; world: Voice[]; head: Voice[] } = { flat: [], world: [], head: [] };
function pool(c: AudioContext, n: number, kind: '' | PanningModelType): Voice[] {
  return Array.from({ length: n }, () => {
    const g = c.createGain(), send = c.createGain(); let p: PannerNode | null = null; g.connect(send);
    if (kind) { p = c.createPanner(); p.panningModel = kind; p.distanceModel = 'inverse'; p.rolloffFactor = 1; p.maxDistance = 1000; g.connect(p); }
    return { g, send, p, bus: null, room: null, src: null, end: 0, loud: 0, x: 0, y: 0, z: 0, ride: false };
  });
}
/** Свободный голос, а если все заняты — самый тихий. Громче нас никого не глушим. t — сейчас, а не когда зазвучит новый: иначе отложенный звук обрывает тот, что ещё слышен. */
function take(from: Voice[], loud: number, t: number): Voice | null {
  let best: Voice | null = null, low = loud * 1.1;
  for (const v of from) { if (v.end <= t) return v; const k = v.loud * clamp((v.end - t) * 3, 0.2, 1); if (k < low) { low = k; best = v; } }
  return best;
}
function aim(p: PannerNode, x: number, y: number, z: number): void {
  const dx = x - me.x, dz = z - me.z; // yaw 0 смотрит в +Z, правая рука — в −X
  p.positionX.value = -dx * me.cos + dz * me.sin; p.positionY.value = y - me.y; p.positionZ.value = -(dx * me.sin + dz * me.cos);
}
const FAR: Record<string, number> = { knock_three: 16, door_knock: 9 };
const last = new Map<string, number>();
function variant(id: string, n: number, every = 1, at = 0): number {
  const m = Math.max(1, Math.floor(n / every)); let k = Math.floor(Math.random() * m); const key = every > 1 ? id + at : id;
  if (m > 1 && k === last.get(key)) k = (k + 1) % m; last.set(key, k); return k * every + at;
}

interface Shot { pos?: P3 | null; gain?: number; at?: number; rate?: number; bus?: Bus; beat?: number; dry?: boolean; buf?: Loaded; dur?: number; ref?: number; head?: boolean; pick?: number; name?: string }
function shot(id: string, o: Shot = {}): number {
  if (!ctx || !G) return 0; if (asked > 1 && bank?.sounds['late.' + id]) id = 'late.' + id; // вне главы 1 группы ch1 в памяти нет, у этих звуков своя маленькая копия
  const c: Clip | undefined = bank?.sounds[id], pick = c?.rare && c.v && !o.buf ? o.pick ?? variant(id, c.v.length) : -1, key = pick < 0 ? c?.f ?? '' : `${id}.${pick}`, b = o.buf ?? files.get(key);
  if (!b || (!c && !o.buf)) {
    if (!c || !bank) return 0; if (pick < 0) { void load([bank.files[c.f]!.group]); return 0; }
    const pos = o.pos ? { ...o.pos } : null; if (o.pick === undefined) void thaw(key).then((q) => { if (q) shot(id, { ...o, pos, pick }); });
    return Math.max(ctx.currentTime, o.at ?? 0) + c.v![pick]![1];
  }
  const t = Math.max(ctx.currentTime, o.at ?? 0), v = c?.v, cut = v ? v[pick >= 0 ? pick : variant(id, v.length, o.beat === undefined ? 1 : 4, o.beat ?? 0) % v.length]! : [0, o.dur ?? b.buf.duration] as [number, number];
  const pos = c?.flat ? null : o.pos ?? null, ref = o.ref ?? c?.ref ?? 2.5, d = pos ? Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z) : 0, att = pos ? ref / Math.max(d, ref) : 1;
  const g = (o.gain ?? 1) * (c?.g ?? 1), loud = (o.gain ?? 1) * att; if (loud < 0.003) return 0;
  const from = !pos ? pools.flat : c?.hrtf || o.head ? pools.head : pools.world, q = take(from, loud, ctx.currentTime); if (!q) return 0;
  if (q.src) { q.src.onended = null; try { q.src.stop(); } catch { /* уже кончился */ } q.src.disconnect(); }
  const bus = G.bus[o.bus ?? (pos ? 'world' : 'near')], room = o.bus === 'near' || !pos ? G.room : G.forest;
  if (q.bus !== bus) { const n = q.p ?? q.g; if (q.bus) n.disconnect(q.bus); n.connect(bus); q.bus = bus; }
  if (q.room !== room) { if (q.room) q.send.disconnect(q.room); q.send.connect(room); q.room = room; }
  const rate = (o.rate ?? 1) * (o.buf || c?.fix ? 1 : rnd(0.965, 1.035)), s = ctx.createBufferSource(); s.buffer = b.buf; s.playbackRate.value = rate; s.connect(q.g);
  q.g.gain.cancelScheduledValues(0); q.g.gain.value = g * (o.buf || c?.fix ? 1 : rnd(0.86, 1.08)); q.send.gain.value = o.dry ? 0 : clamp(0.14 + d / 70) * Math.sqrt(att); // чем дальше, тем больше леса и меньше самого звука
  if (q.p && pos) { q.p.refDistance = ref; q.ride = now_.ride! > 0.04 && d < 40; q.x = pos.x; q.y = pos.y; q.z = pos.z; aim(q.p, q.x, q.y, q.z); if (q.ride) { q.x -= me.x; q.y -= me.y; q.z -= me.z; } }
  spy?.(id || `голос ${o.name}`, t, loud, d, id ? String(v ? v.indexOf(cut as [number, number]) : '-') : cut[1].toFixed(2)); s.start(t, cut[0] + b.off, cut[1]); q.src = s; q.end = t + cut[1] / rate; q.loud = loud; s.onended = () => { if (q.src === s) { s.disconnect(); q.src = null; } };
  return q.end;
}

// ——— петли ———
class Loop {
  private src: AudioBufferSourceNode | null = null; private g: GainNode | null = null; private p: PannerNode | null = null; private set = -1; private idle = 0; private to = 0; private speed = 1; private was = 1;
  private at: P3 | null = null; dead = false;
  readonly id: string; private readonly bus: Bus; private readonly tau: number;
  constructor(id: string, bus: Bus, tau = 0.25) { this.id = id; this.bus = bus; this.tau = tau; }
  gain(k: number): this { this.to = k; return this; }
  rate(k: number): this { this.speed = k; return this; }
  move(x: number, y: number, z: number): this { if (this.at) { this.at.x = x; this.at.y = y; this.at.z = z; } else this.at = { x, y, z }; return this; }
  tick(t: number): void {
    const c = bank?.sounds[this.id], b = c && files.get(c.f); if (!ctx || !G || !c?.loop || !b) return;
    if (this.to < 0.0015) { if (!this.src) return; if (this.set !== 0) { this.g!.gain.setTargetAtTime(0, t, this.tau); this.set = 0; this.idle = t + this.tau * 7; } else if (t > this.idle) { this.src.stop(); this.src.disconnect(); this.src = null; } return; }
    if (!this.g) { this.g = ctx.createGain(); this.g.gain.value = 0; if (this.at) { this.p = ctx.createPanner(); this.p.panningModel = 'equalpower'; this.p.distanceModel = 'inverse'; this.p.refDistance = c.ref ?? 4; this.g.connect(this.p).connect(G.bus[this.bus]); } else this.g.connect(G.bus[this.bus]); }
    if (!this.src) { const s = this.src = ctx.createBufferSource(), [a, z] = c.loop; s.buffer = b.buf; s.loop = true; s.loopStart = a + b.off; s.loopEnd = z + b.off; s.playbackRate.value = this.was = this.speed; s.connect(this.g); s.start(t, a + b.off + Math.random() * (z - a)); this.set = -1; }
    if (Math.abs(this.to - this.set) > 0.012 * Math.max(this.to, this.set)) { this.g.gain.setTargetAtTime(this.to * c.g, t, this.tau); this.set = this.to; }
    if (Math.abs(this.speed - this.was) > 0.004) { this.src.playbackRate.setTargetAtTime(this.speed, t, 0.12); this.was = this.speed; }
    if (this.p && this.at) aim(this.p, this.at.x, this.at.y, this.at.z);
  }
  end(): void { this.to = 0; this.dead = true; }
  get level(): number { return this.set; }
  get on(): boolean { return !!this.src; }
  get done(): boolean { return this.dead && !this.src; }
}
const L = {
  roll: new Loop('train.roll', 'world'), rollIn: new Loop('train.roll.in', 'near'), bridge: new Loop('train.bridge', 'world'), body: new Loop('train.body', 'near', 0.5), brake: new Loop('train.brake', 'world', 0.12),
  run: new Loop('loco.run', 'world'), drift: new Loop('loco.drift', 'world'), idle: new Loop('steam.idle', 'world'), fire: new Loop('fire.roar', 'world', 0.4), fireIn: new Loop('fire.roar', 'near', 0.4),
  wind: new Loop('amb.wind', 'amb', 1.2), drops: new Loop('amb.drops', 'amb', 1.6), rush: new Loop('amb.rush', 'amb', 0.5), rain: new Loop('amb.rain', 'amb', 1.5), roof: new Loop('rain.roof', 'near', 1.5),
  ghost: new Loop('ghost.breath', 'near', 0.5), wheels: new Loop('empty.wheels', 'near', 0.5), night: new Loop('choose.room', 'near', 0.5), viaduct: new Loop('amb.viaduct', 'amb', 1.2), emptyIn: new Loop('empty.in', 'world', 0.09), emptyOut: new Loop('empty.out', 'world', 0.09), dread: new Loop('dread.low', 'music', 1.8), heart: new Loop('body.heart', 'voice', 0.6),
};
const own = Object.values(L), extra: Loop[] = [];

// ——— поезд ———
/** Паровоз: место, ход, нагрузка. Пока игра не зовёт train(), догадываемся по движению слушателя. */
const T = { x: 0, y: 0, z: 0, dx: 0, dz: 1, v: 0, a: 0, fire: 0.6, pressure: 1, throttle: -1, brake: 0, known: false, seen: false, beat: 0, left: 0.1, moving: false, stopAt: -1e3, goneAt: -1e3, tick: 0, front: false, lastYaw: 0, curve: 0, turn: 0 };
const at: P3 = { x: 0, y: 0, z: 0 };
/** Точка поезда в dist метрах позади будки. */
function back(dist: number, up = 0.6): P3 { at.x = T.x - T.dx * dist; at.y = T.y + up; at.z = T.z - T.dz * dist; return at; }

function joint(power: number): void {
  if (!ctx) return; power *= TRIP * (1 - 0.85 * now_.hush!); const t = ctx.currentTime, v = Math.max(1, T.v), inside = now_.inside! > 0.5, gap = AXLE / v; T.front = !T.front;
  const side = T.front ? 3 : -3; at.x = me.x + T.dx * side; at.y = me.y - 1.6; at.z = me.z + T.dz * side; const x = at.x, y = at.y, z = at.z;
  for (let i = 0; i < 2; i++) { const o: Shot = { gain: power * (i ? 0.8 : 1), at: t + i * gap, pos: { x, y, z }, ref: 4 }; if (inside) shot('train.joint.in', { ...o, bus: 'near' }); else shot('train.joint', o); }
  for (const d of darks) if (d.n.rail && T.v > 1) { const p = dark(d); strike(d.n.beats[0]![0], d.n.beats[0]![1], { ...p }, t); strike(d.n.beats[1]![0], d.n.beats[1]![1], { ...p }, t + gap); }
  // Те же стыки под соседними вагонами: их слышно раньше и позже нашего.
  for (const k of v > 9 ? [1, -1] : [1, -1, 2]) {
    const wait = ((((k * CAR) % JOINT) + JOINT) % JOINT) / v, p = { x: me.x - T.dx * k * CAR, y, z: me.z - T.dz * k * CAR };
    shot('train.joint', { gain: power * 0.8, at: t + wait, pos: p }); if (v < 9) shot('train.joint', { gain: power * 0.6, at: t + wait + gap, pos: p });
  }
}

/** Сцепка номер i: первая сразу за паровозом, третья — хвост. В своём вагоне её слышно и телом, поэтому мимо стены, которая глушит улицу; к ней низ — удар рамы. */
const HITCH = [3, 14, 24.5] as const;
function clank(t: number, gain: number): void {
  const home = now_.inside! > 0.5 || now_.cab! > 0.5;
  for (let i = 0; i < 3; i++) {
    const pos = { ...back(HITCH[i]!) }, near = home && Math.hypot(pos.x - me.x, pos.z - me.z) < 9, o: Shot = { at: t + WAVE[i]!, pos, gain: gain * (1 - i * 0.14), bus: near ? 'near' : undefined, ref: 8 };
    shot('train.couple', o); if (near) shot('train.couple', { ...o, at: o.at! + 0.03, gain: gain * 0.6, rate: 0.55 });
  }
}
function halt(t: number): void {
  if (t - T.stopAt < 2) return; // событие остановки и сам ход говорят об одном
  // Всё обрывается слоями: буфера, пар, потом металл остывает, и только потом возвращается лес.
  T.stopAt = t; T.tick = t + 3.2; clank(t, 0.7);
  shot('steam.burst', { at: t + 0.8, pos: { ...back(-3) }, gain: 0.9 }); shot('steam.burst', { at: t + 3.1, pos: { ...back(-2) }, gain: 0.4 });
  shot('metal.settle', { at: t + 2.2, pos: { ...back(9) }, gain: 0.8 }); shot('metal.settle', { at: t + 6.5, pos: { ...back(1) }, gain: 0.6 });
}
/** Тронулись: цилиндры выдыхают, сцепки натягиваются одна за другой, кузов скрипит, и сразу первый удар поршня. Дальше такт считает путь: удары редкие и учащаются сами. */
function start(t: number): void {
  T.goneAt = t; T.left = 0.05; clank(t, 0.95); shot('steam.burst', { at: t, pos: { ...back(-5, 0.4) }, gain: 1, bus: 'near', ref: 9 });
  if (now_.inside! > 0.5 || now_.cab! > 0.5) shot('forest.creak', { at: t + 0.5, pos: { x: me.x, y: me.y + 0.6, z: me.z }, gain: 0.5, bus: 'near', rate: 0.8 });
}

function train(t: number, dt: number): void {
  const v = now_.ride! * 14, a = dt > 0 ? (v - T.v) / dt : 0; T.v = v; T.a += (a - T.a) * clamp(dt * 3);
  if (!T.moving && v > 0.35) { T.moving = true; } else if (T.moving && v < 0.12) { T.moving = false; halt(t); } T.seen = true;
  const inside = now_.inside!, cab = now_.cab!, out = 1 - inside, k = v / 14, load = T.throttle >= 0 ? clamp(T.throttle * 1.2 + (T.a > 0.05 ? 0.25 : 0)) : T.a > 0.04 ? 1 : T.a < -0.25 ? 0 : 0.55;
  // Выхлоп слышен порознь, пока ухо их различает, дальше сливается в гул.
  // Такт считаем по пути, а не по времени: на первых сантиметрах следующий выхлоп был бы через пять секунд.
  T.left -= v * dt; if (T.left < -BEAT) T.left = 0;
  while (v > 0.05 && T.left < v * 0.1) {
    const first = 1 - clamp((t - T.goneAt - 6) / 6); // первые удары несут на себе всю минуту: в салоне их слышно сквозь стену
    const g = (0.45 + 0.55 * load) * (1 - clamp((v - 6) / 5)) * (1 + 0.35 * first); T.beat = (T.beat + 1) & 3;
    if (load > 0.02 && g > 0.05) shot('loco.chuff', { at: t + Math.max(0, T.left) / v, pos: { ...back(-5.5, 2.6) }, gain: g, beat: T.beat, rate: 1 + k * 0.12, ref: 7 + 9 * first * inside }); T.left += BEAT;
  }
  const nose = back(-5.5, 2.6); L.run.move(nose.x, nose.y, nose.z).gain(clamp((v - 4.5) / 4) * (0.35 + 0.65 * load) * TRIP).rate(clamp(v / 10, 0.55, 1.45)); L.drift.move(nose.x, nose.y, nose.z).gain(clamp(v / 3) * (1 - load) * 0.8).rate(0.8 + k * 0.4);
  const boiler = back(-2, 1.2); L.idle.move(boiler.x, boiler.y, boiler.z).gain((0.75 - 0.45 * clamp(v / 4)) * (0.06 + 0.94 * Math.sqrt(clamp(T.pressure))));
  const box = back(0.2, 1.4), roar = 0.05 + 0.95 * Math.sqrt(clamp(T.fire)), close = (1 - 0.96 * now_.hush!) * (t < hushTill ? 0.45 : 1); L.fire.move(box.x, box.y, box.z).gain(roar * (1 - cab)); L.fireIn.move(box.x, box.y, box.z).gain(roar * cab * close);
  L.roll.gain(out * Math.pow(k, 0.8) * (1 - cab * 0.35) * TRIP).rate(0.72 + 0.5 * k); L.rollIn.gain(inside * Math.pow(k, 0.8) * TRIP * close).rate(0.75 + 0.42 * k); L.body.gain((inside + cab * 0.5) * clamp(k * 1.6) * TRIP * close).rate(0.9 + 0.2 * k);
  L.bridge.gain(now_.bridge! * clamp(v / 3)).rate(0.8 + 0.4 * k);
  L.brake.move(at.x, at.y - 1, at.z).gain(v > 0.2 ? clamp((-T.a - 0.35) / 1.1 + T.brake * 0.5) * clamp(v / 1.2) * (0.35 + 0.65 * Math.exp(-v / 5)) : 0).rate(0.92 + 0.12 * k);
  if (v > 3 && T.curve > 0.004 && t > T.turn) { T.turn = t + rnd(1.4, 5); shot('train.flange', { pos: { ...back(rnd(2, 26), 0.2) }, gain: clamp(T.curve * 90, 0.2, 0.8) }); }
  // Остывает: щелчки всё реже, минуты полторы.
  const since = t - T.stopAt; if (!T.moving && since < 95 && t > T.tick) { T.tick = t + rnd(0.25, 1.3) * (1 + since / 9); shot('metal.tick', { pos: { ...back(rnd(-4, 16), rnd(0.3, 2)) }, gain: rnd(0.3, 0.9) * (1 - since / 140) }); }
}

// ——— лес, страх, дыхание ———
let scatter = 0, stepAt = 0, tired = 0, puffAt = 0;
function mood(t: number, dt: number): void {
  const out = 1 - now_.inside!, still = 1 - clamp(now_.ride! * 5), since = t - T.stopAt, d = now_.danger!, hush = 1 - 0.75 * soft((d - 0.35) / 0.5);
  L.wind.gain((0.35 + 0.65 * still) * (1 - 0.85 * now_.tunnel!) * hush * soft((since - 2.5) / 8) * (1 + now_.storm! * 0.6)); L.drops.gain(still * hush * 0.8 * (1 - now_.tunnel!) * (1 - now_.snow!) * soft((since - 8) / 8) * (0.4 + 0.6 * out)); L.rain.gain(now_.storm! * (1 - now_.snow!)); L.roof.gain(now_.inside! * now_.storm! * (1 - now_.snow!) * (1 - now_.tunnel!) * (1 - 0.94 * now_.hush!)); L.viaduct.gain(now_.viaduct! * 0.9);
  L.rush.gain(out * Math.pow(now_.ride!, 1.5) * (1 - now_.cab! * 0.6) * TRIP).rate(0.85 + now_.ride! * 0.3);
  const mute = 1 - 0.97 * now_.hush!; L.dread.gain(soft((d - 0.15) / 0.7) * 0.9 * mute); L.heart.gain(soft((d - 0.6) / 0.35) * 0.9 * mute).rate(0.85 + clamp((d - 0.6) / 0.4) * 0.45);
  if (still > 0.7 && since > 14 && d < 0.55 && now_.tunnel! < 0.5 && now_.viaduct! < 0.5) {
    if (!scatter) scatter = t + rnd(3, 8);
    if (t > scatter) {
      scatter = t + rnd(7, 21); const a = rnd(0, Math.PI * 2), r = rnd(14, 48), q = Math.random(), p = { x: me.x + Math.sin(a) * r, y: me.y + rnd(-1, 3), z: me.z + Math.cos(a) * r };
      shot(q < 0.4 && now_.snow! < 0.5 ? 'forest.twig' : q < 0.7 ? 'forest.creak' : q < 0.84 ? 'forest.knock' : 'forest.owl', { pos: p, gain: rnd(0.6, 1), ref: 9 });
    }
  } else scatter = 0;
  const w = weak(H.mine, now_.inside! > 0.5), slow = w.down < 1; tired = Math.max(0, tired - dt * 0.14 * w.down);
  if (tired > (slow ? 0.3 : 0.45) && t > puffAt) { puffAt = t + 1.5 - tired * 0.55 + (slow ? 0.5 : 0); shot(H.mine === 1 ? 'breath.heavy' : 'breath.run', { gain: 0.35 + tired * 0.5, bus: 'voice', rate: BREATH[H.mine] ?? 1 }); }
}

// ——— голоса ———
const raw = new Map<string, Promise<ArrayBuffer | null>>(), queue: { key: string; pos: P3 | null }[] = []; let sayEnd = 0, hushTill = 0, busy = false;
const fetchLine = (key: string, url = `voice/${key}.m4a`): Promise<ArrayBuffer | null> => { let p = raw.get(key); if (!p) raw.set(key, p = fetch(BASE + url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => { raw.delete(key); return null; })); return p; };
const ready = new Map<string, AudioBuffer>();
async function decodeLine(key: string): Promise<AudioBuffer | null> {
  const b = await fetchLine(key); if (!b) return null; const buf = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(b.slice(0));
  ready.delete(key); ready.set(key, buf); if (!filming && ready.size > 8) ready.delete(ready.keys().next().value!); return buf;
}
function line(key: string, pos: P3 | null, wait: boolean): Promise<void> | void {
  const b = ready.get(key); if (b) { sound(key, b, pos, wait); return; } return decodeLine(key).then((q) => { if (q) sound(key, q, pos, wait); });
}
function sound(key: string, buf: AudioBuffer, pos: P3 | null, wait: boolean): void {
  const whisper = key.startsWith('passenger'), far = pos ? Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z) : 0, end = shot('', { name: key, buf: { buf, off: 0 }, dur: buf.duration, bus: whisper ? 'near' : 'voice', pos, head: whisper, ref: whisper ? 3 : clamp(far * 0.62, 4, 90), dry: !whisper }); // рацию и столб слышно и издалека: тише, но не тише −4 дБ
  if (wait && end) sayEnd = end; if (whisper && end && far < 6) hushTill = end; // шепчут рядом: мир на миг прислушивается
}
function speak(key: string, pos: P3 | null): void {
  if (key.startsWith('passenger')) { void line(key, pos, false); return; }
  if (queue.length > 3) queue.shift(); queue.push({ key, pos });
}
function talk(t: number): void {
  if (busy || t < sayEnd + 0.12 || !queue.length) return; const q = queue.shift()!, w = line(q.key, q.pos, true); if (!w) return; busy = true;
  void w.catch(() => undefined).finally(() => { busy = false; });
}

// ——— шестеро: способности, связки, экран выбора ———
interface Wait { t: number; id: string; gain: number; x: number; y: number; z: number; flat: boolean; ride: boolean }
const H = { mine: 0, mate: 0, choosing: false, groups: ['hero', 'pair', 'night'] as string[], used: 0, a: null as P3 | null, b: null as P3 | null, at: null as P3 | null, lit: 0, lit2: 0, x: 0, x2: 0, rideAt: 0, timer: 0 as ReturnType<typeof setInterval> | 0 };
const waits: Wait[] = [], spot: P3 = { x: 0, y: 0, z: 0 }, naps = [0, 0, 0, 0, 0, 0, 0];
const moving = (): boolean => now_.ride! > 0.04;
/** Ближе вытянутой руки — это мы сами: звук идёт в ушах, без места. */
const away = (p: P3 | null | undefined): P3 | null => (p && Math.hypot(p.x - me.x, p.z - me.z) > 0.7 ? p : null);
/** Откуда звук. true — точка в spot, false — у нас в руках. */
function from(f: From | undefined): boolean {
  if (f === undefined) return false;
  if (typeof f === 'number') { const s = f % 2 ? 1.1 : -1.1; spot.x = me.x + T.dx * f + T.dz * s; spot.y = me.y + 0.2; spot.z = me.z + T.dz * f - T.dx * s; return true; }
  if (f === 'wood') { const q = rnd(0, Math.PI * 2), r = rnd(24, 38); spot.x = me.x + Math.sin(q) * r; spot.y = me.y + 2; spot.z = me.z + Math.cos(q) * r; return true; }
  const p = away(f === 'a' ? H.a : f === 'b' ? H.b : H.at); if (!p) return false; spot.x = p.x; spot.y = p.y; spot.z = p.z; return true;
}
function strike(id: string, gain: number, pos: P3 | null, at: number): void {
  const near = pos && (now_.inside! > 0.5 || now_.cab! > 0.5) && Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z) < 11; shot(id, { gain, pos, at, bus: near ? 'near' : undefined });
}
/** Разложить удары по времени. Далёкие по времени ждут своей секунды: место за это время уедет вместе с вагоном. */
function cue(beats: readonly Beat[], pos: P3 | null, k = 1): void {
  if (!ctx) return; const t = ctx.currentTime;
  for (const [id, g, wait = 0, f] of beats) {
    const far = f === undefined ? pos !== null : from(f); if (far && f === undefined) { spot.x = pos!.x; spot.y = pos!.y; spot.z = pos!.z; }
    if (wait < 0.25) { strike(id, g * k, far ? { ...spot } : null, t + wait); continue; }
    const ride = far && moving(); waits.push({ t: t + wait, id, gain: g * k, x: spot.x - (ride ? me.x : 0), y: spot.y - (ride ? me.y : 0), z: spot.z - (ride ? me.z : 0), flat: !far, ride });
  }
}
/** Вещь зовёт: тихая петля с её места. till — когда замолчит сама. */
interface Hum { l: Loop; who: number; till: number; far: boolean; ride: boolean; x: number; y: number; z: number }
const hums: Hum[] = [];
function hum(who: number, pos: P3 | null, k: number, sec: number): void {
  const id = HUM[who]; if (!id || !ctx) return; const l = new Loop(id, pos && !(now_.inside! > 0.5) ? 'world' : 'near', 0.12), ride = !!pos && moving(); if (pos) l.move(pos.x, pos.y, pos.z); l.gain(k); extra.push(l);
  hums.push({ l, who, till: ctx.currentTime + sec, far: !!pos, ride, x: (pos?.x ?? 0) - (ride ? me.x : 0), y: (pos?.y ?? 0) - (ride ? me.y : 0), z: (pos?.z ?? 0) - (ride ? me.z : 0) });
}
/** Ночные вещи стоят в вагоне долго, а поезд едет: место помним от паровоза, вдоль и поперёк хода. */
interface Dark { n: Night; next: number; frame: number; id: number; l: Loop | null; car: boolean; x: number; y: number; z: number }
const darks: Dark[] = [];
function dark(d: Dark): P3 { if (d.car) { spot.x = T.x + T.dx * d.x + T.dz * d.z; spot.z = T.z + T.dz * d.x - T.dx * d.z; spot.y = T.y + d.y; } else { spot.x = d.x; spot.y = d.y; spot.z = d.z; } return spot; }
const undark = (i: number): void => { darks[i]!.l?.end(); darks.splice(i, 1); };
function hush(who = 0): void { for (const h of hums) if (!who || h.who === who) h.till = 0; }
const calls = (who: number): boolean => { for (const h of hums) if (h.who === who && h.till > 0) return true; return false; };
/** Место на экране выбора: x −1…1 слева направо, метрах в двух перед нами. */
function seat(x: number): P3 { const s = x * 2.4, f = 2.2; return { x: me.x - s * me.cos + f * me.sin, y: me.y - 0.3, z: me.z + s * me.sin + f * me.cos }; }
function heroes(t: number): void {
  for (let i = waits.length - 1; i >= 0; i--) { const w = waits[i]!; if (w.t > t + 0.03) continue; waits.splice(i, 1); const r = w.ride; strike(w.id, w.gain, w.flat ? null : { x: w.x + (r ? me.x : 0), y: w.y + (r ? me.y : 0), z: w.z + (r ? me.z : 0) }, w.t); }
  for (let i = hums.length - 1; i >= 0; i--) { const h = hums[i]!; if (t > h.till) { h.l.end(); hums.splice(i, 1); } else if (h.ride) h.l.move(h.x + me.x, h.y + me.y, h.z + me.z); }
  for (const d of darks) {
    if (d.l) { const p = dark(d); d.l.move(p.x, p.y, p.z); }
    if (t <= d.next || (d.n.rail && T.v > 1)) continue; const p = dark(d), n = d.n; d.next = !n.every ? Infinity : n.even && t - d.next < n.every ? d.next + n.every : t + n.every * (n.even ? 1 : rnd(0.75, 1.35)); cue(n.beats, { x: p.x, y: p.y, z: p.z });
  }
  if (!H.choosing) return;
  if (H.rideAt) { if (t > H.rideAt) audio.choose('close'); return; }
  // Страницу обновили, и экран открылся раньше касания: вещь под лучом зазвучит, как только появится звук.
  if (H.lit && !calls(H.lit)) hum(H.lit, seat(H.x), 1.6, 1e6); if (H.lit2 && !calls(H.lit2)) hum(H.lit2, seat(H.x2), 0.9, 1e6);
  // Шестеро спят каждый в своём ритме. Под лучом дыхание чуть ближе и сбивается.
  for (let w = 1; w <= 6; w++) if (t > naps[w]!) { const first = !naps[w], lit = w === H.lit || w === H.lit2; naps[w] = t + (first ? rnd(0.2, 3.4) : rnd(3.3, 4.6) / BREATH[w]!) * (lit ? 0.85 : 1); if (!first) shot('sleep', { pos: seat(SEAT[w]!), gain: lit ? 1.5 : 0.9, rate: BREATH[w]!, bus: 'near' }); }
}
function regroup(): void {
  H.groups = groups(H.mine, H.mate, H.choosing); for (const [k, f] of Object.entries(bank?.files ?? {})) if (/^(h\d|choose)$/.test(f.group) && !stays(f.group)) { files.delete(k); wanted.delete(k); }
  void load(H.groups);
}

// ——— каждый кадр ———
/** Топор слишком громкий: после удара лес молчит дольше, чем надо. */
let before = 0, opened = 0, numbFrom = 0, numbTill = 0; const goal = { lp: 0, wg: 0, amb: 0, ag: 0, duck: 0, room: 0, tun: 0, forest: 0 };
function to(p: AudioParam, k: keyof typeof goal, v: number, t: number, tau: number): void { if (Math.abs(goal[k] - v) > 0.01 * Math.max(Math.abs(v), 0.05)) { goal[k] = v; p.setTargetAtTime(v, t, tau); } }
function tick(): void {
  if (!ctx || !G || (ctx.state !== 'running' && !filming)) return; const t = ctx.currentTime, dt = Math.min(0.2, t - before); if (dt < 0.012) return; before = t;
  for (const k in want) { const w = want[k]!, s = k === 'ride' ? 12 : k === 'danger' ? 1.5 : k === 'hush' ? (w > now_[k]! ? 2.2 : 0.9) : 6; now_[k]! += (w - now_[k]!) * (1 - Math.exp(-s * dt)); if (Math.abs(w - now_[k]!) < 0.002) now_[k] = w; }
  const i = now_.inside!, cab = now_.cab!, open = soft((opened - t) / 1.2), shut = i * (1 - open * 0.7);
  // Стены вагона держат верх: снаружи остаются гул и удары. Открыли дверь — мир ворвался.
  to(G.lp.frequency, 'lp', 18000 * Math.pow(850 / 18000, shut) * (1 - cab * 0.6), t, 0.08); const still = (1 - now_.hush! * 0.97) * (t < hushTill ? 0.45 : 1) * (H.choosing && !H.rideAt ? 0.08 : 1); // тишина по просьбе сюжета: поезд и лес уходят, остаются голос и то, что рядом
  to(G.worldG.gain, 'wg', (1 - shut * 0.35 - cab * 0.1) * still, t, 0.1);
  to(G.ambLp.frequency, 'amb', 18000 * Math.pow(620 / 18000, shut) * (1 - cab * 0.5), t, 0.1); const numb = t > numbFrom && t < numbTill; to(G.bus.amb.gain, 'ag', (1 - shut * 0.45) * (0.12 + 0.88 * still) * (numb ? 0.15 : 1), t, numb ? 0.05 : numbTill > t - 4 ? 0.8 : 0.12);
  to(G.duck.gain, 'duck', t < sayEnd ? 0.52 - 0.2 * now_.ride! : 1, t, t < sayEnd ? 0.12 : 1.1); to(G.room.gain, 'room', clamp(i * 0.55 + cab * 0.3), t, 0.15); to(G.forest.gain, 'forest', 0.7 - 0.4 * now_.ride!, t, 0.3); to(G.tunnel.gain, 'tun', now_.tunnel! * 0.6, t, 0.25);
  if (now_.tunnel! > 0.01 !== inTunnel) { inTunnel = !inTunnel; for (const b of [G.bus.world, G.bus.near]) if (inTunnel) b.connect(G.tunnel); else b.disconnect(G.tunnel); }
  train(t, dt); mood(t, dt); talk(t); heroes(t);
  for (const l of own) l.tick(t); for (let k = extra.length - 1; k >= 0; k--) { extra[k]!.tick(t); if (extra[k]!.done) extra.splice(k, 1); }
  for (const l of [pools.world, pools.head]) for (const v of l) if (v.end > t) { if (v.ride) aim(v.p!, me.x + v.x, me.y + v.y, me.z + v.z); else aim(v.p!, v.x, v.y, v.z); }
}

// ——— загрузка ———
const getBank = (): Promise<Bank | null> => (bankWait ??= fetch(BASE + 'bank.json').then((r) => (r.ok ? r.json() as Promise<Bank> : null)).then((b) => (bank = b)).catch(() => { bankWait = null; return null; }));
/** Редкий звук: сжатым он лежит всегда, распакованными держим четыре последних. */
const warm: string[] = [];
async function thaw(key: string): Promise<Loaded | null> {
  const f = bank?.files[key]; if (!f || !bank) return null; const d = await fetchLine(key, f.url), was = files.get(key); if (was) return was; if (!d) return null;
  try { const buf = await decode('', f.rate, d.slice(0)), q = { buf, off: markAt(buf, bank.mark) }; files.set(key, q); warm.push(key); if (warm.length > 4 && !filming) files.delete(warm.shift()!); return q; } catch (e) { console.warn('звук не раскрылся', key, e); return null; }
}
async function load(groups: string[], withRare = filming || background): Promise<void> {
  const b = await getBank(); if (!b) return;
  for (const g of groups) for (const [k, f] of Object.entries(b.files)) {
    if (f.group !== g || wanted.has(k)) continue;
    if (f.rare) {
      if (!withRare) continue;
      wanted.add(k);
      if (filming) await thaw(k); else void fetchLine(k, f.url);
      continue;
    }
    wanted.add(k);
    try { const buf = await decode(BASE + f.url, f.rate); if (!stays(f.group)) { wanted.delete(k); continue; } files.set(k, { buf, off: markAt(buf, b.mark) }); } catch (e) { wanted.delete(k); console.warn('звук не загрузился', k, e); }
  }
}
// Нужны всегда; остальные группы живут в памяти только в своей главе.
const GROUPS = ['core', 'train', 'bed', 'more'], CHAPTER: Record<number, string[]> = { 1: ['ch1'], 2: ['ch2', 'late'], 3: ['ctl', 'ch3', 'late'], 4: ['empty', 'ch4', 'late'], 5: ['ch5', 'late'] };
// Порядок предзагрузки первых 45 секунд главы 1 (по data/chapters/ch1.json и журналу прохода):
// 1) theme.open.0, 2) steam.burst + metal.settle, 3) ch1 (часы, стук, пила), 4) первые реплики,
// 5) tree.fall + лес + мигание лампы, 6) реплики 30–45 с, затем всё остальное.
const CH1_VOICE_P1 = ['scene.ch1.call.', 'scene.ch1.first.', 'vira.help.radio.', 'scene.ch1.second.1'];
const CH1_VOICE_P2 = ['scene.ch1.second.', 'scene.ch1.axe.', 'vira.help.axe.', 'vira.help.wood.', 'scene.ch1.speaker.'];
const CH1_RARE_P1 = ['theme.open.', 'steam.burst.', 'metal.settle.'];
const CH1_RARE_P2 = ['tree.fall.', 'forest.creak.', 'forest.twig.', 'forest.knock.', 'forest.owl.', 'lamp.flicker.'];
const rankOf = (key: string, lists: readonly (readonly string[])[]): number => {
  for (let i = 0; i < lists.length; i++) if (lists[i]!.some((p) => key.startsWith(p))) return i;
  return lists.length;
};
let asked = 1, background = false;
/** Нужна ли группа сейчас. Пока файл раскрывался, глава могла смениться. */
const stays = (g: string): boolean => GROUPS.includes(g) || H.groups.includes(g) || !!CHAPTER[asked]?.includes(g);
async function fetchRare(keys: string[], b: Bank): Promise<void> {
  let i = 0;
  const run = async (): Promise<void> => {
    while (i < keys.length) {
      const k = keys[i++]!, f = b.files[k];
      if (!f || !f.rare || wanted.has(k)) continue;
      wanted.add(k);
      if (filming) await thaw(k); else await fetchLine(k, f.url);
    }
  };
  await Promise.all([run(), run()]);
}
async function preload(chapter: number): Promise<void> {
  asked = chapter; want.snow = now_.snow = chapter === 4 ? 1 : 0; const b = await getBank(); if (!b || asked !== chapter) return; const need = CHAPTER[chapter] ?? [];
  // Прошлая глава уходит вся: и раскрытое, и сжатое. То, что ещё звучит, доиграет: источник держит свой буфер. Тему оставляем сжатой, она нужна в конце каждой главы.
  for (const [k, f] of Object.entries(b.files)) if (!stays(f.group)) { files.delete(k); wanted.delete(k); if (f.group !== 'music') raw.delete(k); }
  for (const k of raw.keys()) if (k.startsWith('scene.') && !k.startsWith(`scene.ch${chapter}.`)) { raw.delete(k); ready.delete(k); }
  const keys = Object.keys(b.voice).filter((k) => !k.startsWith('scene.') || k.startsWith(`scene.ch${chapter}.`));
  if (chapter === 1) keys.sort((a, z) => rankOf(a, [CH1_VOICE_P1, CH1_VOICE_P2]) - rankOf(z, [CH1_VOICE_P1, CH1_VOICE_P2]));
  if (chapter === 1 && !filming) {
    // 1–2: тема + остановка поезда (6-я секунда), 3: ch1 (часы с 1-й секунды), 4: первые реплики, 5: ель/лес, 6: остальные реплики и редкие.
    const rares = Object.entries(b.files).filter(([k, f]) => f.rare && (GROUPS.includes(f.group) || need.includes(f.group) || k === 'theme.open.0')).map(([k]) => k);
    await fetchRare(rares.filter((k) => rankOf(k, [CH1_RARE_P1]) === 0), b);
    if (asked !== chapter) return;
    await load(need, false);
    if (asked !== chapter) return;
    const earlyV = keys.filter((k) => rankOf(k, [CH1_VOICE_P1]) === 0);
    await Promise.all(earlyV.map((k) => fetchLine(k)));
    if (asked !== chapter) return;
    await fetchRare(rares.filter((k) => rankOf(k, [CH1_RARE_P2]) === 0), b);
    if (asked !== chapter) return;
    const restV = keys.filter((k) => rankOf(k, [CH1_VOICE_P1]) > 0);
    let i = 0; const runV = async (): Promise<void> => { while (i < restV.length && asked === chapter) { const k = restV[i++]!; await fetchLine(k); } };
    await Promise.all([runV(), runV(), runV()]);
    if (asked !== chapter) return;
    await fetchRare(rares.filter((k) => rankOf(k, [CH1_RARE_P1, CH1_RARE_P2]) === 2), b);
    return;
  }
  await load([...GROUPS, ...need], true); if (asked !== chapter) return;
  let i = 0; const run = async (): Promise<void> => { while (i < keys.length) { const k = keys[i++]!; if (filming) await decodeLine(k); else await fetchLine(k); } }; await Promise.all([run(), run(), run()]);
}

let all: Promise<void> | null = null, themeId = 0, tune: { s: AudioBufferSourceNode; g: GainNode } | null = null;

/** По чему идём сами вне поезда: доски, камень. Снег важнее. */
let under = 'step_forest';
const DOORS = new Set(['door', 'glass_break']), STEPS = new Set(['step_wood', 'step_gravel', 'step_forest', 'step_roof', 'step_snow', 'step_stone']);
export const audio = {
  /** Зовётся из касания: до него Safari молчит. До первого кадра грузим только основные паки, редкие и реплики — после него. */
  unlock(): void {
    if (ctx) return;
    const film = given(); filming = !!film; ctx = film ?? new AudioContext({ latencyHint: 'interactive' }); G = build(ctx); pools.flat = pool(ctx, 10, ''); pools.world = pool(ctx, 24, 'equalpower'); pools.head = pool(ctx, 5, 'HRTF'); audio.volume(vol.sound, vol.music);
    const q = ctx.createBufferSource(); q.buffer = ctx.createBuffer(1, 128, ctx.sampleRate); q.connect(ctx.destination); q.start();
    if (!filming) keepAudio(ctx); // первое касание, звонок, блокировка, сворачивание, бесшумный режим: всё там, второго будильника нет
    if (filming || background) all = load(GROUPS, true).then(() => preload(asked));
    else all = load(GROUPS, false); // редкие и реплики главы стартуют после первого кадра через warmup()
    if (film) (film as AudioContext & { karpatyReady?: Promise<void> }).karpatyReady = all;
  },
  /** После первого кадра: догрузить редкие звуки и реплики главы в порядке первых 45 секунд, не мешая загрузке сцены. */
  warmup(chapter = asked): void {
    asked = chapter;
    if (background) { void preload(chapter); return; }
    background = true;
    const base = all ?? load(GROUPS, false);
    all = base.then(() => preload(asked));
  },
  floor(name: string): void { under = name; },
  /** Кто мы и кто с нами, 1–6; 0 — ещё не выбран. Грузит вещи этих двоих и отпускает чужие, заодно решает, кто как дышит. Звать, когда выбор известен или сменился. */
  hero(mine: number, mate = 0): void { if (mine === H.mine && mate === H.mate) return; H.mine = mine; H.mate = mate; regroup(); },
  /** Способность. own — нажали мы: звук ближе и суше, места не нужно. at — где напарник. inCar — нажавший в вагоне или кабине, без него смотрим, где мы. */
  ability(who: number, own: boolean, at: P3 | null = null, inCar = now_.inside! > 0.5 || now_.cab! > 0.5): void {
    const s = ABILITY[who]; if (!s || !ctx) return; if (!H.groups.includes(`h${who}`)) { H.groups.push(`h${who}`); void load(H.groups); }
    const p = own ? null : at; H.used = who; hush(who); cue(own ? s.own : s.mate, p); const more = inCar ? s.car : s.ground; if (more) cue(more, p, own ? 1 : 0.9);
  },
  /** Связка сработала, id 1–15. a — где тот из пары, чей номер меньше, b — второй, at — где сработало (старая точка манка). Своё место можно не давать. */
  combo(id: number, w: { a?: P3 | null; b?: P3 | null; at?: P3 | null } = {}): void {
    const p = PAIRS[id]; if (!p || !ctx) return; hush(); H.a = w.a ?? null; H.b = w.b ?? null; H.at = w.at ?? null;
    const first = H.used === p.a ? p.b : p.a; hum(first, away(first === p.a ? H.a : H.b), 1.8, 1.1); // первый нажал до пяти секунд назад: его вещь напоминает о себе
    cue(p.beats, null);
  },
  /** Связка 1: крышка вспыхнула у манка. Связка 6: манок свистнул ещё раз. Время знает сервер. */
  burst(at: P3 | null): void { cue(BURST, away(at)); },
  echo(at: P3 | null): void { cue(ECHO, away(at)); },
  /** Окно ответа: вещь этого человека еле слышно зовёт. at — где он, без места — в нашей ладони. 0 — окно закрылось. Замолчит и сама: через пять секунд, от нажатия, от связки. */
  answer(who: number, at: P3 | null = null): void { hush(); if (who) { const p = away(at); hum(who, p, p ? 1.2 : 1, WINDOW); } },
  /** Способность снова готова: пряжка, один раз и только у себя. */
  cool(): void { cue([COOL], null); },
  /** Нажали, а рано. */
  deny(): void { cue(DENY, null); },
  /** Защита сработала: 3 бинт смягчил, 5 окно удержано, 6 ушли от удара, 12 (или 112) второй пульс. at — у кого. */
  held(what: number, at: P3 | null = null): void { const b = HELD[what]; if (b) cue(b, away(at)); },
  /** Ночная вещь: fx появился или сменился, 1 — получилось, 0 — снялся или упустили. at — где вещь, frame — вагон: 2 салон, 3 мастерская. id — номер вещи: по нему и узнаём, чей это fx. Без номера — по месту, а оно на кривой уходит: в салоне до 0,7 м, в мастерской до 2,4. */
  night(fx: number, at: P3 | null = null, frame = 0, id = 0): void {
    if (!at) { if (!fx) while (darks.length) undark(0); return; }
    let best = -1, low = frame === 2 ? 0.8 : 1.5; for (let i = 0; i < darks.length; i++) { const q = darks[i]!; if (id && q.id) { if (id === q.id) { best = i; break; } continue; } const p = dark(q), d = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z); if (d < low && (!frame || !q.frame || frame === q.frame)) { low = d; best = i; } }
    if (best >= 0) undark(best); const n = dusk(fx, frame); if (!n) return; if (!n.every && !n.hold) { cue(n.beats, away(at)); return; }
    const dx = at.x - T.x, dz = at.z - T.z, car = T.known && (Math.abs(T.v) > 0.05 || Math.abs(dx * T.dz - dz * T.dx) < 2), d: Dark = { n, next: ctx ? ctx.currentTime - 0.001 : 0, frame, id, l: null, car, x: at.x, y: at.y, z: at.z };
    if (car) { d.x = dx * T.dx + dz * T.dz; d.z = dx * T.dz - dz * T.dx; d.y = at.y - T.y; }
    if (n.hold) { d.l = new Loop(n.hold, now_.inside! > 0.5 ? 'near' : 'world', 0.35).move(at.x, at.y, at.z).gain(1); extra.push(d.l); } darks.push(d); if (darks.length > 12) undark(0);
  },
  /** Экран выбора. x — где человек на экране, −1…1; mate — это луч или выбор второго игрока. light с who = 0 — луч ни на ком. */
  choose(step: ChooseStep, who = 0, x = SEAT[who] ?? 0, mate = false): void {
    if (step === 'open') {
      if (H.choosing) return; H.choosing = true; H.lit = H.lit2 = 0; H.rideAt = 0; naps.fill(0); want.inside = 1; audio.theme(null); regroup(); L.night.gain(1); if (!filming && typeof setInterval === 'function') H.timer = setInterval(tick, 50); return;
    }
    if (step === 'close') { if (!H.choosing) return; H.choosing = false; if (H.timer) clearInterval(H.timer); H.timer = 0; hush(); L.night.gain(0); regroup(); return; }
    if (!H.choosing) audio.choose('open');
    if (step === 'ride') { hush(); L.night.gain(0); H.rideAt = (ctx?.currentTime ?? 0) + RIDE; cue(CHOOSE.ride, null); return; }
    const p = who ? seat(x) : null, was = mate ? H.lit2 : H.lit;
    if (step === 'light') { if (was === who) return; if (was && was !== (mate ? H.lit : H.lit2)) hush(was); if (mate) { H.lit2 = who; H.x2 = x; } else { H.lit = who; H.x = x; } cue(CHOOSE.light, null, mate ? 0.35 : who ? 1 : 0.6); return; }
    cue(CHOOSE[step], p, mate ? 0.6 : 1);
  },
  listener(x: number, y: number, z: number, yaw: number): void {
    if (!T.known) { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (want.ride! > 0.05 && d > 0.02 && d < 3) { T.dx += (dx / d - T.dx) * 0.1; T.dz += (dz / d - T.dz) * 0.1; const n = Math.hypot(T.dx, T.dz) || 1; T.dx /= n; T.dz /= n; } if (want.ride! > 0.05 || want.inside! > 0.5 || !T.seen) { T.x = x + T.dx * 9; T.y = y - 1.7; T.z = z + T.dz * 9; } }
    me.x = x; me.y = y; me.z = z; me.sin = Math.sin(yaw); me.cos = Math.cos(yaw); tick();
  },
  /** close: звук идёт мимо стен и мимо тишины, которую для него и устроили. */
  play(name: string, pos?: Vector3 | P3, volume = 1, close = false): void {
    if (!ctx || !bank) return; const t = ctx.currentTime;
    if (name === 'rail_joint') { joint(volume); return; } if (name === 'depart') { start(t); return; } if (name === 'arrive') { halt(t); return; }
    if (now_.snow! > 0.5 && (name === 'step_forest' || name === 'step_gravel')) name = 'step_snow'; if (!pos && name === 'step_forest') name = under;
    const say = name in bank.voice ? name : `${name}@0` in bank.voice ? `${name}@${Math.random() < 0.5 && `${name}@1` in bank.voice ? 1 : 0}` : '';
    if (say) { speak(say, pos ? { x: pos.x, y: pos.y, z: pos.z } : null); return; }
    if (DOORS.has(name)) opened = t + 1.5;
    if (STEPS.has(name) && !pos) { const gap = t - stepAt; stepAt = t; tired = gap < 0.42 ? Math.min(1, tired + 0.09 * weak(H.mine, now_.inside! > 0.5).up) : tired; }
    if (now_.inside! < 0.5 && (name === 'chop' || name === 'tree_fall')) { numbFrom = t + (name === 'chop' ? 0 : 1.6); numbTill = numbFrom + (name === 'chop' ? 1.5 : 3); }
    const p = pos ? { x: pos.x, y: pos.y, z: pos.z } : null, near = p && name !== 'roof_step' && (now_.inside! > 0.5 || now_.cab! > 0.5) && Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < 7;
    const ls = NAMES[name]; if (!ls) { shot(name, { pos: p, gain: volume }); return; }
    const far = FAR[name]; // стук в дверь слышен через весь поезд и сквозь тишину, которую сам же и принёс
    for (const [id, g, wait = 0] of ls) shot(id, { pos: p, gain: g * volume, at: t + wait, bus: near || far || close ? 'near' : undefined, ref: far });
  },
  /** ride, inside, danger — как зовёт игра; ещё понимает cab, tunnel, bridge, viaduct, storm, snow (шаги по снегу; preload(4) включает сам) и hush (1 — почти полная тишина вокруг). now — сразу, без разгона. */
  scene(name: string | Record<string, number>, amount = 1, now = false): void {
    if (typeof name === 'string') { want[name] = amount; if (now) { now_[name] = amount; if (name === 'ride') { T.v = amount * 14; T.a = 0; } /* уже едем, а не тронулись рывком */ } else now_[name] ??= amount; } else for (const k in name) audio.scene(k, Number(name[k]));
  },
  /** Необязательное: где паровоз и как он идёт. С ним выхлоп и топка стоят на своём месте. pos — середина паровоза, yaw — куда едет, доли 0…1. */
  train(pos: P3, yaw: number, s?: Partial<TrainSound>): void {
    T.known = true; T.dx = Math.sin(yaw); T.dz = Math.cos(yaw); T.x = pos.x - T.dx; T.y = pos.y; T.z = pos.z - T.dz;
    const v = Math.abs(s?.v ?? want.ride! * 14); if (v > 1) { let d = yaw - T.lastYaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; T.curve += (clamp(Math.abs(d) * 60 / v, 0, 0.05) - T.curve) * 0.06; } T.lastYaw = yaw;
    if (s?.fire !== undefined) T.fire = s.fire; if (s?.pressure !== undefined) T.pressure = s.pressure; if (s?.throttle !== undefined) T.throttle = s.throttle; if (s?.brake !== undefined) T.brake = s.brake;
  },
  /** Необязательное: где ближайший безбілетник. Его дыхание и шорох одежды слышно метров с семи; null — никого. */
  threat(pos: P3 | null): void { if (!pos) { L.ghost.gain(0); return; } const d = Math.hypot(pos.x - me.x, pos.y - me.y, pos.z - me.z); L.ghost.move(pos.x, pos.y + 1.5, pos.z).gain(soft((8 - d) / 6)); },
  /** Порожняк дышит. phase 0…1 — та же, по которой ходят его бока (art/empty.ts): 0…0.34 выдох, 0.34…1 вдох. Темп задаёт сама фаза. null — молчит. */
  breath(pos: P3 | null, phase = 0): void {
    const i = L.emptyIn, o = L.emptyOut; if (!pos) { i.gain(0); o.gain(0); return; }
    const f = phase - Math.floor(phase), b = clamp(f / 0.34), a = clamp((f - 0.34) / 0.66), dn = Math.sin(Math.PI * Math.pow(b, 0.7)), up = Math.sin(Math.PI * Math.pow(a, 1.25));
    i.move(pos.x, pos.y, pos.z).gain(up * up).rate(0.9 + 0.16 * a); o.move(pos.x, pos.y, pos.z).gain(dn * dn).rate(1.06 - 0.2 * b);
  },
  /** Второй ритм колёс за хвостом. Метры — Value у deadtrain: 60 едва слышно, 25 уже не спутаешь, 5 в полный рост. null — никого. */
  chase(pos: P3 | null, metres = 60): void {
    const w = L.wheels; if (!pos) { w.gain(0); return; } const dx = pos.x - me.x, dz = pos.z - me.z, d = Math.hypot(dx, dz) || 1, near = Math.min(d, 7);
    w.move(me.x + dx / d * near, me.y - 1, me.z + dz / d * near).gain(1.25 * Math.pow(clamp(1 - metres / 66), 0.8)).rate(clamp(Math.abs(T.v) / 9, 0.62, 1.5));
  },
  /** Тема из трёх нот. open — меню и конец главы, без последней ноты; end — только конец игры; null — тихо увести. */
  theme(which: 'open' | 'end' | null): void {
    if (which && !ctx) audio.unlock(); // меню просит тему первым касанием, до него звука ещё нет
    const mine = ++themeId; if (ctx && tune) { const { s, g } = tune; g.gain.setTargetAtTime(0, ctx.currentTime, 0.5); s.stop(ctx.currentTime + 3); tune = null; } if (!which) return;
    void getBank().then(() => thaw(`theme.${which}.0`)).then((b) => {
      const c = bank?.sounds[`theme.${which}`]; if (!b || !c?.v || !ctx || !G || mine !== themeId) return; const s = ctx.createBufferSource(), g = ctx.createGain(), [a, d] = c.v[0]!;
      s.buffer = b.buf; g.gain.value = c.g; s.connect(g).connect(G.bus.music); s.start(ctx.currentTime, a + b.off, d); s.onended = () => { g.disconnect(); if (tune?.s === s) tune = null; }; tune = { s, g };
    });
  },
  loop(id: string, pos?: P3, k = 1, bus: Bus = pos ? 'world' : 'near'): LoopHandle {
    const l = new Loop(id, bus); if (pos) l.move(pos.x, pos.y, pos.z); l.gain(k); extra.push(l);
    return { move: (x, y, z) => { l.move(x, y, z); }, gain: (g) => { l.gain(g); }, rate: (r) => { l.rate(r); }, stop: () => { l.end(); } };
  },
  /** Догрузить группы банка. Вещи шестерых, взятые так, живут до следующего hero() или choose(): это для съёмки и проверок. */
  load(groups: string[], withRare?: boolean): Promise<void> { for (const g of groups) if (!H.groups.includes(g)) H.groups.push(g); return load(groups, withRare); },
  preload,
  /** Банк, все группы и реплики главы скачаны; на съёмке ещё и раскодированы. */
  async ready(chapter = 1): Promise<void> { background = true; if (all) await all; await load(GROUPS, true); await preload(chapter); },
  volume(sound: number, music: number): void { vol.sound = sound; vol.music = music; if (!G || !ctx) return; const t = ctx.currentTime; G.sfx.gain.setTargetAtTime(sound * sound, t, 0.05); G.say.gain.setTargetAtTime(sound, t, 0.05); G.music.gain.setTargetAtTime(music * music, t, 0.05); },
  /** Для песочницы. */
  stats(): { calls: number; held: string[]; said: number; state: string; shots: number; loops: string[]; levels: Record<string, number>; pcm: number; files: string[]; bank: Bank | null; scene: Record<string, number>; tap: AudioNode | null } {
    const t = ctx?.currentTime ?? 0; let n = 0, pcm = 0; for (const p of Object.values(pools)) for (const v of p) if (v.end > t) n++; for (const f of files.values()) pcm += f.buf.length * 4 / 1e6;
    let said = 0; for (const q of ready.values()) said += q.length * 4 / 1e6; let calling = 0; for (const h of hums) if (h.till > t) calling++; return { calls: calling, held: [...raw.keys()], said, state: String(ctx?.state ?? 'нет'), shots: n, loops: [...own, ...extra].filter((l) => l.on).map((l) => l.id), levels: Object.fromEntries(own.filter((l) => l.on).map((l) => [l.id, l.level])), pcm, files: [...files.keys()], bank, scene: now_, tap: G?.out ?? null };
  },
};
if (typeof window !== 'undefined') void load(['core']);
