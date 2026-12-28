/** Игра: связывает сеть, героя, поезд, руки, луч и отклики. Первая система кадра; мир и всё остальное идут за ней. */
import { Gifts } from './gifts.ts';
import { Finale } from './finale.ts';
import { Pane } from './pane.ts';
import { lying, nearFuel, nearScrap, nearTree } from './near.ts';
import { Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import type { Engine, System } from '../engine/types.ts';
import type { Input } from '../input/types.ts';
import { Anim, Do, Kind, What, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { Settings, Ui } from '../ui/types.ts';
import type { Air } from '../world/air/index.ts';
import type { World } from '../world/types.ts';
import { Ability } from './ability.ts';
import { Night } from './night.ts';
import { Reach } from './action.ts';
import type { Art, Audio } from './art.ts';
import { Beings } from './beings.ts';
import { Bot } from './bot.ts';
import { Eyes } from './camera.ts';
import { hearPlace } from './ear.ts';
import { ITEMS, PEACE } from './data.ts';
import { Feedback } from './feedback.ts';
import { Hands } from './hands.ts';
import { Hero } from './hero.ts';
import { Lamp } from './lamps.ts';
import { clamp, ease, smooth, turn } from './math.ts';
import { Bench } from './bench.ts';
import { Carry } from './carry.ts';
import { Breath } from './steam.ts';
import { Dawn } from './dawn.ts';
import { car, toWorld } from './train.ts';
import { Sound } from './sound.ts';
import { Rolling } from './trainview.ts';
import { Glint, Want } from './want.ts';
import { Wares } from './wares.ts';

/** Пропил на ели поперёк путей, в осях модели: верх коры и куда идёт полотно. Числа те же, что в art/kerf.ts. */
const SAWN_TOP = new Vector3(-0.008, 0.648, 0.067), SAWN_ALONG = new Vector3(-0.218, 0, 0.976).normalize();
/** Рычаги кабины: какая деталь модели отвечает за дело. */
const LEVER: Record<string, string> = { throttle: 'mv.regulator', brake: 'mv.brake', whistle: 'mv.whistle' };
/** Берутся не за самый кончик: он торчит из кулака, и видно, что в руке. */
const HOLD = 0.09;
/** Вещи, которые тянут и крутят: за какую деталь берутся. */
const HANDLE: Record<string, string> = { winch: 'mv.crank', lever: 'mv.lever' };
const GLOW: ReadonlySet<string> = new Set(['pick', 'stoke', 'throttle', 'brake', 'whistle', 'radio', 'open', 'use', 'build', 'fill', 'door', 'climb', 'descend']);
/** Небо и воздух мира, если он их уже поднял. */
interface Skies { weather?: { set(w: number, power: number, seconds: number): void }; air?: Air }
export interface Parts { engine: Engine; net: Net; ui: Ui; input: Input; art: Art; audio: Audio; bot?: boolean }

const WOOD = (q: { id: string; done: boolean }): boolean => !q.done && q.id.endsWith('.wood');
/** Собрались в дорогу — семафор у будки открыт: красный в этой главе значит «стой». */
const OPEN = (q: { id: string; done: boolean }): boolean => !q.done && (q.id === 'ch4.go' || q.id === 'ch4.chase' || q.id === 'ch4.down');
const FUEL = (q: { id: string; done: boolean }): boolean => !q.done && (q.id === 'ch4.stock' || q.id === 'ch4.go');
export class Game implements System {
  readonly hero = new Hero(); readonly eyes: Eyes; readonly roll: Rolling; readonly beings: Beings; readonly reach: Reach; readonly hands: Hands; private readonly carry: Carry; readonly bench: Bench; readonly feedback: Feedback; readonly sound: Sound;
  /** Фонарь в руке: луч с тенью. */
  readonly torch: Lamp; readonly headlight: Lamp; /** Вещь под взглядом чуть теплеет. */ readonly hint: Lamp;
  world: World | null = null; /** Герой на месте: сервер прислал place. */ placed = false;
  /** Сказали серверу, что глава на экране: до этого он держит героя в покое. */
  private sky = -1; private readonly breath: Breath; private hatch = 1; private told = false;
  private readonly want: Want; private readonly glint: Glint; private readonly wares: Wares; private fell = 0; private rise = 0; private fresh = 6; private at: World | null = null; private readonly spot = { x: 0, y: 0, z: 0 };
  private haunt = 0; // вагон, где сейчас кто-то стоит за стеклом
  private readonly off: (() => void)[] = []; private readonly bot: Bot | null; private placing: [number, number, number, number, number] | null = null; private foot = 0; /** насколько луч сведён к прицелу: 0 — идёт рядом со взглядом */ private meet = 0; private w = 0; private hh = 0; private readonly v = new Vector3(); private readonly mark = { x: 0, y: 0, z: 0 }; private readonly beam = new Vector3(0, 0, 1);

  /** Рассвет последней главы; в остальных молчит. */
  /** Вещи попутчиков: кнопка и всё, что от них видно. */ readonly ability: Ability; private readonly gifts: Gifts;
  /** Ночные события и следы улучшений. */ readonly night: Night;
  readonly dawn: Dawn; private readonly finale = new Finale(); private readonly pane = new Pane();
  constructor(private readonly q: Parts) {
    const { engine, net, ui, art, audio } = q;
    this.eyes = new Eyes(engine.camera); this.roll = new Rolling(engine, art); this.breath = new Breath(this.roll.groups[1]!); this.beings = new Beings(engine, net, art, this.roll); this.want = new Want(net); this.glint = new Glint(engine); this.wares = new Wares(engine, art); this.reach = new Reach(net, ui, this.beings, this.want); this.hands = new Hands(engine, art); this.carry = new Carry(this.beings, this.hands); this.bench = new Bench(art, this.roll, (p) => { this.sound.saw(p); });
    this.torch = new Lamp(engine, 'spot'); this.torch.color = 0xf6ecd4; this.torch.key = 1; this.torch.hand = true; this.torch.soft = 0.7;
    this.hint = new Lamp(engine); this.hint.color = 0xffd9a0; this.hint.range = 0.75;
    const d = car(1)!, q1 = d.fittings.find((x) => x.id === 'headlight')!.at; this.headlight = new Lamp(engine, 'spot'); Object.assign(this.headlight, { color: 0xffe9cb, angle: 0.4, soft: 0.7, range: 95, parent: this.roll.groups[1] }); this.headlight.pos.set(q1[0], q1[1], q1[2] + 0.15); this.headlight.dir.set(0, -0.045, 1).normalize();
    this.sound = new Sound(net, audio, this.beings, this.hero, this.roll); this.feedback = new Feedback(net, ui, art, audio, this.beings, this.eyes, this.hero, this.roll, this.sound); this.bot = q.bot ? new Bot(net, this.beings) : null;
    this.feedback.onPicked = (n) => this.reach.picked(n); this.feedback.onFail = (k) => this.reach.refused(k); this.feedback.onStruck = () => this.hands.struck(); this.reach.onTouch = (t) => { this.feedback.touch(t); if (t.deed === 'pick' && t.seen) this.carry.take(t.seen); }; this.reach.onSaw = (v) => { if (v) this.bench.start(v); else this.bench.stop(); }; this.reach.onSwing = () => audio.play('swing');
    this.hero.onHop = (k) => audio.play(k === 'climb' || k === 'descend' ? 'ladder' : 'hop'); this.hero.onLand = (v) => { audio.play(this.hero.frame ? 'step_wood' : 'step_gravel', undefined, clamp(v / 4, 0.4, 1)); };
    this.ability = new Ability(net, ui, audio, this.hero, this.hands as object, this.beings, this.gifts = new Gifts(engine, net, art, this.beings, this.roll, this.hero, this.eyes, this.hands as object)); this.ability.ground = (x, z) => this.world?.height(x, z) ?? 0;
    this.night = new Night(engine, art, audio, this.beings, this.roll, this.eyes, net, ui); this.reach.night = this.night;
    this.beings.onFoot = (s) => this.sound.foot(s);
    this.feedback.onJerk = (k) => { this.roll.jerk.go(k); this.breath.gasp(Math.abs(k)); this.roll.view.lever?.('gasp', Math.abs(k)); };
    this.roll.onJoint = (f, k) => { if (this.hero.frame === f || (this.hero.frame === 0 && f === 1)) audio.play('rail_joint', undefined, 0.25 + k * 0.5); };
    this.dawn = new Dawn(engine, this.roll); this.off.push(() => this.dawn.dispose());
    this.off.push(
      net.on('event', (e: Event) => { this.hear(e); this.feedback.event(e); this.ability.event(e); this.night.event(e); }),
      net.on('note', (topic: string, value: unknown) => {
        if (topic === 'third') { // напарник на своём экране его не увидит, поэтому только в одиночку
          const q = value as { frame: number; window: string; sec: number; wait: number };
          this.roll.saloons.get(q.frame)?.third(q.window, q.sec, q.wait, () => { const m = this.beings.mate, h = this.hero; return h.frame === q.frame && (!m || m.e.frame !== q.frame || Math.hypot(m.x - h.at.x, m.z - h.at.z) > 5); }); return;
        }
        if (topic !== 'figure') return;
        const q = value as { frame: number; window: string; sec: number };
        if (this.hero.frame === q.frame && this.roll.saloons.get(q.frame)?.figure(q.window, q.sec)) this.haunt = q.frame;
      }),
      net.on('link', () => { if (net.state.link !== 'open') this.told = false; }), net.on('chapter', () => { this.told = false; this.night.forget(); }),
      net.on('object', (i: number, st: number, hp: number) => { this.world?.setObject(i, st, hp); this.wares.set(i, st, hp); if (st === 1) this.feedback.felled(i); }),
      net.on('place', (frame: number, x: number, y: number, z: number, yaw: number) => { this.placing = [frame, x, y, z, yaw]; }),
    );
  }
  /** Новый мир уже в сцене; состояния предметов накладываем заново. */
  setWorld(w: World | null): void {
    this.dawn.world(w, (w as Skies | null)?.air ?? null);
    this.breath.into((w as Skies | null)?.air ?? null); this.sky = -1;
    this.world = w; this.good.ok = false; this.feedback.world = w; this.sound.world = w; if (this.q.art.real?.('props/fallen_tree')) w?.hide?.('fallen'); // ель на путях рисует своя модель, лес уступает
    this.wares.into(w); if (w) for (const [i, o] of this.q.net.state.objects) { w.setObject(i, o.state, o.hp); this.wares.set(i, o.state, o.hp); } }
  /** Места для метки: с карты, а «дрова» — у ближайшего дерева. */
  private readonly wood = { x: 0, y: 0, z: 0, word: '' }; private readonly scrap = { x: 0, y: 0, z: 0, word: '' }; private spots: Record<string, { x: number; z: number; y?: number; word?: string } | undefined> = {}; private spotsOf: World | null = null;
  private places(me: NetEntity | undefined): Record<string, { x: number; z: number; y?: number; word?: string } | undefined> {
    const w = this.world; if (w !== this.spotsOf) { this.spotsOf = w; this.spots = { ...w?.data?.points }; }
    if (w && me && this.q.net.state.quests.some(WOOD) && nearTree(w, this.q.net.state, me.wx, me.wz, performance.now(), this.wood)) this.spots.logs = this.wood; if (w && me && this.q.net.state.quests.some(FUEL)) this.spots.fuel = this.supply(w, me); const shed = w?.data?.points.iron; if (w && me && shed) this.spots.iron = nearScrap(w, shed.x, shed.z, me.wx, me.wz, performance.now(), this.scrap) ? this.scrap : shed; this.spots.roof = this.climb() ? this.stair : undefined; return this.spots;
  }
  /** Сборы в дорогу вдвоём: воды мало — тому, кто ближе к колонке, она, второму топливо. */
  private readonly pile = { x: 0, y: 0, z: 0, word: '' }; private readonly tap = { x: 0, y: 0, z: 0, word: 'prop.watertower' };
  private supply(w: World, me: NetEntity): { x: number; y: number; z: number; word: string } | undefined {
    const c = w.data?.points.column, m = this.beings.mate, d = c ? Math.hypot(c.x - me.wx, c.z - me.wz) : 1e9;
    if (c && this.q.net.state.train.water < 80 && (!m || d <= Math.hypot(c.x - m.x, c.z - m.z))) { this.tap.x = c.x; this.tap.y = w.height(c.x, c.z) + 1.3; this.tap.z = c.z; return this.tap; }
    return nearFuel(w, me.wx, me.wz, performance.now(), this.pile) ? this.pile : undefined;
  }
  /** Дорога на крышу и обратно. Зовут голос по рации, стук и тот, кто там сидит; побывал наверху — зов забыт. Машиниста с напарником метка от рычагов не уводит. */
  private readonly stair = { x: 0, y: 0, z: 0, word: '' }; private called = 0; private lid = 0;
  private hear(e: Event): void { if (e.key.startsWith('scene.ch1.roof') || (e.what === What.bang && e.key === 'roof')) this.called = performance.now() + 60000; }
  private climb(): boolean {
    if (!this.hero.roof && lying(this.beings.mate)) return false; // сперва поднять, «на дах» подождёт
    const h = this.hero, d = car(h.frame), p = this.q.net.state.frames[h.frame]; if (h.roof) this.called = 0; if (!d || !p || h.hop >= 0) return false;
    const up = this.beings.list.some((v) => v.kind === Kind.monster && (v.e.state & 16) !== 0 && (v.anim & 127) !== Anim.die); if (h.roof ? up : !up && performance.now() > this.called) return false;
    const m = this.beings.mate, f = h.frame > 1 ? h.frame : h.roof || !m || m.e.frame === 1 ? 2 : 0, c = car(f), q = this.q.net.state.frames[f]; if (!c || !q) return false;
    let best = 1e9; const s = this.stair; for (const l of c.ladders) { const x = h.roof ? l.top[0] : l.x, z = h.roof ? l.top[1] : l.z, k = f === h.frame ? Math.hypot(x - h.x, z - h.z) : 0; if (k >= best) continue; best = k; s.word = h.roof ? 'ui.goal.down' : l.shaft ? 'ui.goal.hatch' : 'ui.goal.roof'; toWorld(q, x, h.roof ? c.roof + 0.25 : c.floor + 1.5, z, s); }
    return best < 1e9;
  }
  settings(s: Settings): void { this.eyes.shakes = s.shake; this.eyes.fov = s.fov; this.eyes.bob = s.bob; this.q.input.look = s.look; this.q.input.leftHanded = this.hands.lefty = s.leftHanded; }

  /** Для страховки (guard.ts): герой или камера — не числа; сколько кадров подряд игра упала раньше рук. */
  astray = false; falls = 0; private whole = false; private readonly good = { ok: false, frame: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  update(dt: number, e: Engine): void { this.whole = false; let fell = true; try { this.step(dt, e); fell = false; } finally { this.falls = fell && !this.whole ? this.falls + 1 : 0; } }
  /** Вернуть героя туда, где он в последний раз был здоров, и забыть всё накопленное. */
  mend(): boolean {
    const g = this.good, w = this.world, h = this.hero; if (!g.ok || !w) return false;
    this.fresher(); h.place(g.frame, g.x, g.frame ? g.y : g.y - w.height(g.x, g.z), g.z, g.yaw, this.q.net.state.frames, w); h.pitch = g.pitch; this.astray = false; this.placed = true; return true;
  }
  /** Забыть накопленное: в нём могли остаться не числа, и одного нового места мало. */
  private fresher(): void { this.hero.reset(); this.eyes.reset(); this.beam.set(0, 0, 1); }
  /** Место, куда вернёмся: в прыжке и когда тащат, не запоминаем. */
  private keep(): void { const g = this.good, h = this.hero; if (h.hop >= 0 || this.q.net.state.led) return; g.ok = true; g.frame = h.frame; g.x = h.x; g.y = h.y; g.z = h.z; g.yaw = h.yaw; g.pitch = h.pitch; }

  private step(dt: number, e: Engine): void {
    const { net, ui, input, audio } = this.q, w = this.world, s = net.state, h = this.hero;
    input.enabled = this.placed && !ui.busy && s.link === 'open'; input.update(dt); net.update(performance.now()); if (!w) return;
    const el = e.renderer.domElement, cw = el.clientWidth, ch = el.clientHeight; if (cw !== this.w || ch !== this.hh) { this.w = cw; this.hh = ch; this.eyes.resize(Math.max(1, cw), Math.max(1, ch)); }
    this.roll.update(dt, s); this.breath.update(dt, s.train);
    if (s.link === 'open' && s.chapter && s.world.weather !== this.sky) { (w as Skies).weather?.set(s.world.weather, 1, this.sky < 0 ? 0 : 20); this.sky = s.world.weather; }
    // place могли не услышать: пришёл раньше игры или до смены главы. Последнее место этой главы лежит в состоянии сети.
    if (!this.placed && !this.placing && s.place && s.place.chapter === s.chapter) { const p = s.place; this.placing = [p.frame, p.x, p.y, p.z, p.yaw]; }
    if (this.placing && (!this.placing[0] || s.frames[this.placing[0]])) { const [f, x, y, z, yaw] = this.placing; this.placing = null; if (!this.placed) this.fresher(); this.put(f, x, y, z, yaw, w); this.placed = true; }
    if (!this.placed) return;
    if (!this.told && s.link === 'open' && !this.beings.people.busy) { this.told = true; net.act({ do: Do.ready }); }
    // Видение за окном живёт, пока игрок в том же вагоне.
    if (this.haunt && h.frame !== this.haunt) { this.roll.saloons.get(this.haunt)?.calm(); this.haunt = 0; }
    if (this.bot && input.enabled) this.bot.update(dt, input.intents, h, w);
    this.reach.touchy = input.kind === 'touch'; this.reach.assist = this.reach.touchy ? 0.12 : 0.04;
    h.other = this.beings.mate?.e ?? null; h.update(dt, input.intents, w, s.frames, s.train.v, net);
    // Не число дальше героя не пускаем: на экране остаётся прошлый кадр, место вернёт страховка.
    if ((this.astray = !h.sound)) return;
    this.eyes.kick = h.frame ? this.roll.jerk.tilt(h.frame) : 0; this.eyes.update(dt, h, h.frame ? this.roll.groups[h.frame]! : null); if ((this.astray = !Number.isFinite(this.eyes.pos.x + this.eyes.pos.y + this.eyes.pos.z + this.eyes.dir.x))) return;
    if (input.intents.light) { net.act({ do: Do.light }); audio.play('click'); }
    this.fallen(dt); if (this.fresh > 0) this.waken(dt); this.beings.update(dt, h, w); this.ability.update(dt, input.intents); this.wares.update(dt); this.want.update(); this.reach.update(dt, input.intents, h, this.eyes, w, s.frames); input.aim = this.reach.deed === 'none' ? 0 : 0.6;
    const me = s.entities.get(s.me), item = me ? s.items[me.state >> 8] || null : null; if (me) this.hands.wear(Beings.jacket(me)); this.hands.set(this.reach.tool ?? item); this.hands.grab = this.goal(); this.hands.job = this.reach.job; this.hands.update(dt, h, this.eyes); this.carry.update(dt, e.camera); this.bench.update(dt, this.eyes.pos); this.whole = true; this.keep();
    const g = this.hint, o = this.reach, lit = GLOW.has(o.deed); this.glint.update(dt, this.want, this.beings, h.frame, this.eyes.pos, s.frames); const far = this.glint.seen !== null && this.glint.seen.d2 < 30;
    if (lit) g.pos.copy(o.spot).addScaledVector(this.eyes.dir, -0.22); else if (far) { g.pos.copy(this.glint.pos).addScaledVector(this.eyes.dir, -0.2); g.pos.y += 0.26; } g.goal = lit && !far ? 0.55 : far ? 1.1 : 0; g.update(dt, 9);
    // Дверца топки приоткрыта всегда: огонь держит кабину. Тянутся с дровами — распахивается.
    const door = this.reach.deed === 'stoke' ? 1 : 0.5; if (Math.abs(door - this.hatch) > 0.002) { this.hatch += (door - this.hatch) * Math.min(1, dt * 7); this.roll.view.setDoor(0, 'fire', this.hatch); }
    // Люк на крышу откинут, пока кто-то из двоих лезет через него.
    { const m = this.beings.mate, up = h.hatch || (!!m && m.e.frame === 2 && m.e.y > 1.5 && m.e.y < 3.3 && m.e.z > -4.3), k = this.lid + ((up ? 1 : 0) - this.lid) * Math.min(1, dt * 9); if (Math.abs(k - this.lid) > 1e-4) { this.lid = k; this.roll.view.setHatch?.(1, k); } }
    this.dawn.update(dt, this.beings.dawn, h);
    this.light(dt, me ? (me.state & 1) !== 0 : false, item);
    e.walkers[0]!.set(h.at.x, h.at.y, h.at.z, h.frame ? 0 : 0.6); const m = this.beings.mate; if (m) e.walkers[1]!.set(m.x, m.y, m.z, m.e.frame ? 0 : 0.6);
    const n = Math.floor(h.way); if (n !== this.foot) { this.foot = n; if (h.speed > 0.6) audio.play(h.frame ? (h.roof ? 'step_roof' : 'step_wood') : this.onTrack(w) ? 'step_gravel' : 'step_forest', undefined, (h.speed > 4.2 ? 0.75 : 0.45) * (1 - h.crouch * 0.6)); }
    this.sound.update(dt, this.eyes.pos); hearPlace(audio, this.world, this.beings, s.chapter); if (s.chapter === 4) this.world?.prop('signal', s.quests.some(OPEN) ? 1 : 0); this.freeze();
    const film = this.finale.update(dt, s, ui.busy, w, e.camera); this.pane.update(s.chapter === 4 || (s.chapter === 5 && this.beings.dawn <= 0), w, e.world, e.camera.position); this.hands.view.root.visible = !film; ui.film?.(film);
    e.camera.updateWorldMatrix(true, false); // иначе метки ставит взгляд прошлого кадра, и в едущем поезде они отстают
    this.night.update(dt, s.link === 'open', (p) => { const q = this.screen(e, p), o = this.spotOn; o.x = (q.x + 1) / 2 * this.w; o.y = (1 - q.y) / 2 * this.hh; o.edge = q.z > 0; return o; });
    const b = this.q.art.emptyBreath; if (b) this.q.audio.breath?.(b.on ? b.at : null, b.phase); // Порожняк дышит
    const p = this.placeMate(e); ui.marker('mate', p.x, p.y, p.z > 0);
    if (ui.goal(this.mark, this.places(net.state.entities.get(net.state.me)))) { const q = this.screen(e, this.v.set(this.mark.x, this.mark.y, this.mark.z)); ui.marker('goal', (q.x + 1) / 2 * this.w, (1 - q.y) / 2 * this.hh, true); } else ui.marker('goal', 0, 0, false);
  }
  /** Сервер назвал место. Рядом с тем, где стоим, — не прыжок: взгляд остаётся наш, а тащат — плавно едем за своим снимком. */
  private put(f: number, x: number, y: number, z: number, yaw: number, w: World): void {
    const s = this.q.net.state, h = this.hero, p = f ? s.frames[f] : undefined; let near = false;
    if (this.placed && w === this.at) { if (p) toWorld(p, x, y, z, this.spot); else { this.spot.x = x; this.spot.y = y; this.spot.z = z; } near = Math.hypot(this.spot.x - h.at.x, this.spot.z - h.at.z) < 3; }
    this.at = w; if (near && s.led) return; const look = h.wyaw, pitch = h.pitch; h.place(f, x, y, z, yaw, s.frames, w); if (near) { h.yaw = look - (p?.yaw ?? 0); h.pitch = pitch; }
  }
  /** Только вошёл: глаза сами опускаются на то, что просит задание, если оно рядом. Первое движение взглядом — и дальше сам. */
  private waken(dt: number): void {
    const v = this.glint.seen, h = this.hero, it = this.q.input.intents; this.fresh -= dt; if (Math.abs(it.lookX) + Math.abs(it.lookY) > 0.002) this.fresh = 0; if (this.fresh <= 0 || this.fresh > 5.4 || !v || v.d2 > 6) return;
    const x = v.x - h.at.x, z = v.z - h.at.z; h.aim(h.yaw + turn(h.wyaw, Math.atan2(x, z)), Math.atan2(v.y - this.eyes.pos.y, Math.max(0.2, Math.hypot(x, z))), Math.min(1, dt * 2.6));
  }
  /** Упал: сел там, где стоял, и видит того, кто свалил или тащит. Повёл взглядом сам — больше не мешаем. */
  private fallen(dt: number): void {
    const s = this.q.net.state, me = s.entities.get(s.me), h = this.hero, it = this.q.input.intents, down = !!me && (me.state & 2) !== 0;
    // Поднялся или проснулся заново: пока лежал, смотрел вверх, на того, кто свалил. Глаза сами опускаются к горизонту.
    if (!down) { if (this.fell > 0) this.rise = 1.2; this.fell = 0; if (this.rise > 0) { this.rise -= dt; if (Math.abs(it.lookX) + Math.abs(it.lookY) > 0.002) this.rise = 0; else if (h.pitch > 0.1) h.aim(h.yaw, 0, Math.min(1, dt * 5)); } return; }
    this.rise = 0; if (this.fell === 0) this.eyes.shake(0.5); this.fell += dt; if (Math.abs(it.lookX) + Math.abs(it.lookY) > 0.002 && this.fell > 0.6) this.fell = Math.max(this.fell, 9);
    const v = this.fell < 3 ? this.beings.map.get(this.feedback.striker) : undefined; if (!v) return;
    const x = v.x - h.at.x, z = v.z - h.at.z, d = Math.hypot(x, z); if (d > 0.3 && d < 12) h.aim(h.yaw + turn(h.wyaw, Math.atan2(x, z)), Math.atan2(v.y + 1.4 - this.eyes.pos.y, d), Math.min(1, dt * 2.4));
  }
  private onTrack(w: World): boolean { const q = w as World & { nearestS?: (x: number, z: number) => number }; void q; for (let f = 1; f < this.q.net.state.frames.length; f++) { const p = this.q.net.state.frames[f]; if (p && Math.hypot(p.x - this.hero.at.x, p.z - this.hero.at.z) < 6) return true; } return false; }

  private readonly eye = new Vector3(); private readonly tips = new Map<string, { o: Object3D; at: Vector3; rim: Vector3[] }>(); private beat = -1;
  private readonly aim = new Vector3(); private readonly cut = new Vector3();
  /** Куда сейчас тянется рука, от глаз. Цель берём у начатого дела, а не у взгляда: отвёл глаза — кисть осталась на рукояти. */
  private goal(): Vector3 | null {
    const t = this.reach.touch, v = t.seen, h = this.hero, a = h.anim & 127, g = this.aim; if (a !== Anim.pull && a !== Anim.gather && a !== Anim.build) return null;
    this.hands.along = null; if (a === Anim.pull && t.deed === 'saw' && v?.root) { v.root.updateWorldMatrix(true, false); this.hands.along = this.cut.copy(SAWN_ALONG).transformDirection(v.root.matrixWorld); return v.root.localToWorld(g.copy(SAWN_TOP)).sub(this.q.engine.camera.getWorldPosition(this.eye)); }
    if (LEVER[t.deed]) return this.lever(v?.name === 'handbrake' ? 'mv.handbrake' : LEVER[t.deed]!, t.pos);
    if (v && HANDLE[v.name]) return this.lever(HANDLE[v.name]!, t.pos, v.root);
    // Дверь открывают за ручку: она стоит у края полотна и едет вместе с ним.
    if (t.deed === 'door' && v && Math.abs(v.e.x) < 1) { const n = v.e.z > 0 ? 'mv.handle_front' : 'mv.handle_back'; if (this.roll.groups[h.frame]?.getObjectByName(n)) return this.lever(n, t.pos); }
    if (t.deed === 'plank' && v) this.bench.point(v, g); else if (t.deed === 'build' && v) this.roll.nailing(v.e.frame, v.e.x, v.e.y, v.e.z, g);
    else if (v && t.deed === 'pick') { if (this.picked !== v.id) { this.picked = v.id; Carry.middle(v, this.pick); v.root?.parent?.worldToLocal(this.pick); this.pickIn = v.root?.parent ?? null; } g.copy(this.pick); this.pickIn?.localToWorld(g); }
    else if (a === Anim.gather) { // место дела в осях мира, а камера сдвинута вместе с началом координат. Целим туда, куда смотрел прицел: у ворот и стены точка вещи лежит на полу. От самой вещи, потому что поезд едет
      if (this.beaten !== h.beat) { this.beaten = h.beat; if (v) this.lean.set(t.pos.x - v.x, t.pos.y - v.y, t.pos.z - v.z); } return (v ? g.set(v.x, v.y, v.z).add(this.lean) : g.copy(t.pos)).sub(this.eyes.pos);
    } else return null;
    return g.sub(this.q.engine.camera.getWorldPosition(this.eye));
  }
  private beaten = -1; private readonly lean = new Vector3(); private picked = -1; private readonly pick = new Vector3(); private pickIn: Object3D | null = null;
  /** Рукоять рычага — самая дальняя от оси точка детали (у высокого рычага стрелки берёмся ниже, за обмотку: конец уходит из кадра), у колеса — ближняя к глазам точка обода: новая модель ничего здесь не ломает. */
  private lever(name: string, spot: Vector3, prop: Object3D | null = null): Vector3 {
    const f = this.hero.frame, car = f ? this.roll.groups[f] : null, key = prop ? prop.uuid : `${f}:${name}`; let t = this.tips.get(key); const o = t?.o ?? (prop ?? car)?.getObjectByName(name), cam = this.q.engine.camera.getWorldPosition(this.eye); if (!o || (prop && !o.visible)) return this.aim.copy(spot).sub(this.eyes.pos);
    if (!t) {
      const at = new Vector3(), p = new Vector3(), q = new Matrix4(), all: Vector3[] = []; let far = 0; o.updateWorldMatrix(true, true); const inv = o.matrixWorld.clone().invert();
      o.traverse((m) => { const g = (m as Mesh).geometry?.attributes.position; if (g) { q.multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < g.count; i++) { const d = p.fromBufferAttribute(g, i).applyMatrix4(q).lengthSq(); if (name === 'mv.handbrake') all.push(p.clone()); if (d > far) { far = d; at.copy(p); } } } });
      if (!far) return this.aim.copy(spot).sub(this.eyes.pos); if (name !== 'mv.whistle' && name !== 'mv.handbrake') at.multiplyScalar(name === 'mv.lever' ? 0.6 : Math.max(0.5, 1 - HOLD / Math.sqrt(far))); this.tips.set(key, (t = { o, at, rim: all.filter((k) => k.lengthSq() > far * 0.8) }));
    }
    if (t.rim.length && this.beat !== this.hero.beat) { let best = 1e9; for (const k of t.rim) { const d = o.localToWorld(this.aim.copy(k)).distanceToSquared(cam); if (d < best) { best = d; t.at.copy(k); } } }
    this.beat = this.hero.beat; return o.localToWorld(this.aim.copy(t.at)).sub(cam);
  }
  /** Луч выходит из руки, чуть отстаёт от взгляда и дрожит вместе с шагом. */
  /** Глава 4, иней на окнах. Лобовые мёрзнут, когда топка остывает ниже 60; вагоны — по дороге от тоннеля, у обоих одинаково. Нарастает стекло само, сразу ставим только при входе в главу. */
  private iced = false;
  private freeze(): void {
    const { chapter, train } = this.q.net.state, on = chapter === 4; if (!on && !this.iced) return; const now = on !== this.iced, k = (v: number) => (on ? Math.min(1, Math.max(0, v)) : 0); this.iced = on;
    this.roll.frost(1, k(1 - train.fire / 60), now); const way = k((train.s - 180) / 800); this.roll.frost(2, way, now); this.roll.frost(3, way, now);
  }
  private light(dt: number, on: boolean, item: string | null): void {
    const t = this.torch, q = ITEMS.flashlight, e = this.eyes, l = this.headlight, k = 1 - Math.exp(-dt * 14);
    this.beam.lerp(e.dir, k).normalize(); this.v.set(-Math.cos(this.hero.wyaw), 0, Math.sin(this.hero.wyaw)); t.pos.copy(e.pos).addScaledVector(this.v, 0.2); t.pos.y -= 0.16; t.pos.addScaledVector(e.dir, 0.2); // линза впереди кисти
    // Линза правее и ниже глаз: в упор луч шёл мимо, в плечо. К живому чужому, что стоит спереди ближе четырёх метров в том же месте, пятно плавно сводится под прицел. Того, кто за спиной, за стеной или на крыше, луч не выдаёт.
    const h = this.hero; let near = 4; if (this.q.net.state.chapter !== PEACE) for (const v of this.beings.list) { const a = v.e; if (v.kind === Kind.monster && v.d2 < near * near && (v.anim & 127) !== Anim.die && (a.state & 1) === 0 && (v.x - e.pos.x) * e.dir.x + (v.z - e.pos.z) * e.dir.z > 0.3 && (!h.frame || !a.frame || (a.frame === h.frame && (a.state & 8) === 0 && ((a.state & 16) !== 0) === h.roof)) && this.reach['open'](h, v)) near = Math.sqrt(v.d2); }
    this.meet += clamp((1 - smooth(2, 4, near)) / Math.max(0.8, near) - this.meet, -2.5 * dt, 2.5 * dt); t.dir.copy(e.pos).sub(t.pos).multiplyScalar(this.meet).add(this.beam); t.dir.y += Math.sin(e.phase * 2) * 0.004 * e.sway; t.dir.normalize(); t.range = (q?.light ?? 18) * 1.4; t.angle = (q?.cone ?? 0.32) * 1.25 * this.gifts.cone(0); t.goal = on ? (this.hero.frame && !this.hero.roof ? (this.hero.frame === 1 ? 3 : 11) : 60) * this.gifts.beam : 0; t.color = this.gifts.beamTint; t.update(dt, 25); void item; // в вагоне стены в метре: глаз привыкает, иначе белое пятно
    this.q.engine.clear += ((this.hero.frame === 1 && !this.hero.roof ? this.q.engine.night : 0) - this.q.engine.clear) * ease(2.5, dt);
    // В кабине тень важнее от прожектора: он держит весь кадр.
    l.key = this.hero.frame === 1 ? 2 : 0; l.goal = this.q.net.state.train.flags & 2 ? 620 + 280 * this.q.engine.clear : 0; l.angle = 0.4 - 0.04 * this.q.engine.clear; l.update(dt, 8);
  }
  /** Метка напарника в точках экрана; за краем прижата к рамке. z > 0 — показывать. */
  /** Точка мира в долях экрана −1…1; z = 1, если она не в кадре: тогда прижата к краю. */
  private readonly spotOn = { x: 0, y: 0, edge: false };
  private screen(e: Engine, v: Vector3): Vector3 {
    v.sub(e.origin).project(e.camera); let { x, y } = v; const back = v.z > 1; if (back) { x = -x; y = -1; }
    const over = Math.max(Math.abs(x) / 0.94, Math.abs(y) / 0.86), edge = back || over > 1; return edge ? v.set(x / over, y / over, 1) : v.set(x, y, 0);
  }
  private placeMate(e: Engine): Vector3 {
    const m = this.beings.mate, v = this.v; if (!m) return v.set(0, 0, 0); const down = (m.e.state & 2) !== 0; if (down) { this.beings.body(m, 0, v); v.y += 0.35; } else v.set(m.x, m.y + 2.05, m.z); /* метка упавшего на нём самом, а не там, где была голова */ const far = v.distanceTo(this.eyes.pos), { x, y, z: edge } = this.screen(e, v);
    // Рядом и на виду подпись не нужна: экран хоррора пустой.
    // Пока рядом Мавка, метки нет ни над кем: она выдала бы, кто из двоих настоящий (docs/story/ch2-design.md).
    const show = down || (!this.beings.has('mavka') && (edge ? far > 4 : far > 9)), lift = down && !edge ? 52 * smooth(2.5, 7, far) : 0; /* издали значок с подписью крупнее тела: поднимаем, чтобы тело было видно под ними */ return v.set((x + 1) / 2 * this.w, (1 - y) / 2 * this.hh - lift, show ? 1 : 0);
  }
  dispose(): void { for (const f of this.off) f(); this.pane.dispose(); this.sound.dispose(); this.beings.dispose(); this.roll.dispose(); this.hands.dispose(); this.bench.dispose(); this.glint.dispose(); this.wares.into(null); this.torch.dispose(); this.hint.dispose(); this.gifts.dispose(); this.night.dispose(); this.headlight.dispose(); }
}
