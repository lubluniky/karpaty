/** Луч из центра экрана до 2.5 м: что под ним и что с этим сделать. Руки откликаются сразу, просьба уходит на сервер, итог приходит событием. */
import { Vector3 } from 'three';
import { SAWING, SAWN } from './bench.ts';
import type { Intents } from '../input/types.ts';
import { Anim, Do, Kind, Phase } from '../net/proto.gen.ts';
import type { Action, Net } from '../net/types.ts';
import type { ActionHint, Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import { bench, turned, winch } from './craft.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import { DOWN, HERO, ITEMS, MONSTERS, OBJECTS, PEACE, RECIPES } from './data.ts';
import type { Hero } from './hero.ts';
import { TRADE } from './omen.ts';
import { clamp, turn } from './math.ts';
import { backed, beside, car, SCONCE, toLocal, toWorld, type Pose } from './train.ts';
import { mark, MARKS, touch } from './touch.ts';
import type { Want } from './want.ts';

export type Deed = 'none' | 'chop' | 'pry' | 'gather' | 'pick' | 'stoke' | 'throttle' | 'brake' | 'whistle' | 'radio' | 'door' | 'open' | 'sit' | 'use' | 'revive' | 'attack' | 'board' | 'alight' | 'climb' | 'descend' | 'build' | 'saw' | 'fill' | 'plank' | 'mend' | 'nailgun' | 'crank';
const REACH = 2.5, IMPACT = 0.42;
/** Насколько крупно вещь ловится лучом, метры. */
/** Столько радиан взгляда за одно касание — уже взмах. */ const SLID = 0.12;
const SIZE: Record<string, number> = { firebox: 0.42, throttle: 0.2, brake: 0.2, whistle: 0.18, radio: 0.28, door: 0.5, chest: 0.4, woodbox: 0.42, coalbox: 0.42, handbrake: 0.25, bench: 0.38, workbench: 0.45, watertank: 0.4, scheme: 0.35, switch: 0.4, axe_block: 0.35, note: 0.3, window: 0.4, fallen_tree: 0.9, look: 0.35, sign: 0.35, speaker: 0.35, place1: 0.45, lamp: 0.35, mirror: 0.6, guard_log: 0.3, guard_keys: 0.3, place3: 0.5, winch: 0.55, gate: 1, ticket_wall: 0.7, edges5: 0.35, look5: 0.35, table5: 0.35, search5: 0.3, cup5: 0.28, chair5: 0.35, place5: 0.45, lever: 0.55, watertower: 0.6 };
/** Насколько выше корня вещи то, за что берутся, м. */
const UP: Record<string, number> = { door: 1, fallen_tree: 0.42, lever: 0.8, watertower: 1.2, place1: 0.38, winch: 0.84, gate: 1.2 };
export const DEED: Record<string, Deed> = { firebox: 'stoke', throttle: 'throttle', brake: 'brake', whistle: 'whistle', radio: 'radio', door: 'door', chest: 'open', woodbox: 'fill', coalbox: 'fill', fallen_tree: 'saw', handbrake: 'brake', bench: 'sit', workbench: 'plank', watertank: 'use', scheme: 'use', switch: 'use', axe_block: 'use', note: 'use', look: 'use', sign: 'use', speaker: 'use', place1: 'use', lamp: 'use', mirror: 'use', guard_log: 'use', guard_keys: 'use', place3: 'use', winch: 'crank', gate: 'use', ticket_wall: 'use', edges5: 'use', look5: 'use', table5: 'use', cup5: 'use', chair5: 'use', place5: 'use', search5: 'use', lever: 'use', watertower: 'use' };
/** Рычаг стрелки: берутся один раз и тянут, пока не отойдут. Младший байт State 1 — ещё тянется, старший — ход в процентах. */
const pulls = (v: Seen | null): boolean => v !== null && v.name === 'lever' && (v.e.state & 255) === 1;
/** На это только смотрят: уступает любой вещи, с которой есть дело. */
const IDLE: ReadonlySet<string> = new Set(['look', 'sign', 'speaker']);
/** Дальше сервер поднимать не даёт (reviveReach 2,3), в квадрате. Запас нужен: наше место и место для сервера расходятся, а кнопка не должна звать туда, где он откажет. */
const NEAR2 = 1.88 ** 2, /** Он у ног: кнопка есть, куда ни смотри. */ FEET = 1.2, /** Метка всё ещё пишет «1 м»: за спиной поднимаем, если взгляд не на другом деле. */ METRE = 1.5, /** От ног до лежащего по высоте, м: любой склон и порог вагона, но не пол под крышей, на которой стоишь. */ STEEP = 2.4;
/** Дальше этого рука ничего не обещает. Сервер меряет от ног до середины вещи по полу (act.go, reach) и берёт с useReach; запас — на шаг между нажатием и ударом и на округление в сети. */
const SPARE = 0.2, HANDY = HERO.useReach - SPARE, WORK = HERO.workReach - SPARE;
/** Рычаг стрелки и колонка: крупные, видны издалека. Ближе HANDY — золотая кнопка, дальше — серая «підійди ближче», а не молчание. */
const STEP: ReadonlySet<string> = new Set(['lever', 'watertower']);
/** Колонка наливает, только пока паровоз рядом: сервер берёт с 14 м от него (ch4.go, use), запас — на торможение. */
const HOSE = 13.5;
/** Метка сквозняка на двери и докуда достаёт луч (night-deck.json). */
const DRAFT = 34, BEAM = 6;
const SEATED = (q: { id: string; done: boolean }): boolean => q.id === 'ch3.sit' && !q.done;
/** Косинус 50°: что дальше от взгляда, то за плечом. */
const LOOK = 0.64;
/** Берутся один раз и держат: ель пилят, лебёдку крутят. Сколько сделано, говорит сервер. */
const HOLDS: ReadonlySet<string> = new Set(['saw', 'crank']);
const part = (v: Seen): number => (v.name === 'winch' ? turned(v.e.state) : v.e.value), over = (v: Seen): boolean => (v.name === 'winch' ? turned(v.e.state) >= 100 : v.e.hp <= 0);
const OPEN = (q: { done: boolean }): boolean => !q.done;
/** Модель сдвинута от своей точки: рука целит не в пол под точкой, а в саму вещь. Вверх и вперёд по yaw, метры. */
const LEAN: Record<string, readonly [number, number]> = { ticket_wall: [1.3, -0.5], edges5: [0.8, 0.65], place5: [1.56, -0.45], chair5: [0.5, 0] };
/** Люди главы 5: рядом с ними рука не ждёт драки. */
const CALM: ReadonlySet<string> = new Set(['vira', 'loner']);
/** State чужого, data/STATE.md: висит на вагоне снаружи; стоит на крыше. */
const WINDUP = 4, HANGS = 8, ONROOF = 16, /** State окна: забито щитом */ BOARDED = 8;
const BARE = new Set(['firebox', 'throttle', 'brake', 'whistle']);
/** Пока ждут ответа по рации, эти рычаги молчат: второй стоит рядом и видит не то. */
const LEVERS: ReadonlySet<string> = new Set(['stoke', 'throttle', 'brake', 'whistle', 'fill', 'door']);
const NAME: Record<string, string> = {};
export interface Touch { deed: Deed; obj: number; seen: Seen | null; pos: Vector3; dir: Vector3 }

/** Пересекаются ли отрезки ab и cd, как в act.go. */
const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number): boolean => (qx - px) * (z - pz) > (qz - pz) * (x - px);
const meet = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean => side(ax, az, bx, bz, cx, cz) !== side(ax, az, bx, bz, dx, dz) && side(cx, cz, dx, dz, ax, az) !== side(cx, cz, dx, dz, bx, bz);

export class Reach {
  private poses: readonly Pose[] = [];
  deed: Deed = 'none'; obj = -1; seen: Seen | null = null; readonly spot = new Vector3();
  /** Запас прицела: на пальце больше, на мыши меньше. */
  assist = 0.05; touchy = false;
  private readonly hint: ActionHint = { icon: '', key: '', progress: 0, danger: false }; private readonly ask: Action = { do: 0 };
  private wasUse = false; private useIn = 0; private hitWant = 0; private wasAttack = false; private rest = 0; private hitIn = -1; private hold = 0; private holdX = 0; private holdZ = 0; private low = false; private blunt = false; private quit = 0; private back = 0; private sawn = -1; private dry = 0; private tries = 0; private armed = -1e9; private lull = 0; private got = ''; private drop = false; private slid = 0; private why = '';
  /** Дело, за которое взялись последним: по нему рука находит цель. */ readonly touch: Touch = { deed: 'none', obj: -1, seen: null, pos: new Vector3(), dir: new Vector3() }; private turned = false; private readonly p = { x: 0, y: 0, z: 0 };
  /** Большая вещь впереди, до которой ещё шаг. */ private nigh = ''; /** Чего не хватает на щит. */ private short = ''; /** Столько ещё разворачиваемся к тому, кто бьёт сзади, с. */ private round = 0; private bare = 0; private asked = 0;
  /** Чужой прямо перед глазами. */ private face: Seen | null = null;
  private far = false; private felled = false; /** с одного удара не выйдет: на подписи «тримай» */ private slow = false; private talked = false;
  onTouch: ((t: Touch) => void) | null = null; onSwing: ((d: Deed) => void) | null = null; /** Взялись пилить у верстака; null — бросили. */ onSaw: ((v: Seen | null) => void) | null = null;
  private readonly net: Net; private readonly ui: Ui; private readonly beings: Beings; private readonly want: Want;
  constructor(net: Net, ui: Ui, beings: Beings, want: Want) { this.net = net; this.ui = ui; this.beings = beings; this.want = want; } // полями, а не в скобках: так файл читают и тесты в node

  update(dt: number, it: Intents, h: Hero, eyes: Eyes, world: World, poses: readonly Pose[]): void {
    this.poses = poses;
    this.rest = Math.max(0, this.rest - dt); this.lull = Math.max(0, this.lull - dt); if (this.got) this.take(this.got); // Нажали, пока рука занята, — помним полсекунды: торопливое нажатие не пропадает.
    if (it.use && !this.wasUse) this.slid = 0; if (it.use) this.slid += Math.abs(it.lookX) + Math.abs(it.lookY);
    this.useIn = it.use && !this.wasUse ? 0.5 : Math.max(0, this.useIn - dt); this.hitWant = it.attack && !this.wasAttack ? 0.35 : Math.max(0, this.hitWant - dt); this.wasUse = it.use; this.wasAttack = it.attack;
    const s = this.net.state, me = s.entities.get(s.me), down = !me || (me.state & 2) !== 0;
    if (down || h.hop >= 0) this.drop = false; if (down) this.useIn = this.hitWant = 0; if (down || h.hop >= 0) { this.set('none'); if (this.hitIn >= 0 && this.touch.deed === 'plank') this.onSaw?.(null); this.hitIn = -1; this.hold = 0; } else this.scan(h, eyes, world, poses);
    if (this.hold > 0 && this.touch.deed === 'revive' && this.touch.seen && (this.touch.seen.e.state & 2) !== 0) { this.set('revive', this.touch.seen); this.far = this.low = this.blunt = false; this.nigh = ''; } // уже поднимаем: куда ни поверни голову, кнопка и полоса те же
    if (this.hitIn >= 0 && (this.hitIn -= dt) < 0) { this.hitIn = -1; this.land(eyes); }
    if (this.deed === 'attack' && (this.useIn > 0 || (it.use && this.hold <= 0))) { this.useIn = 0; this.hitWant = 0.35; } // главная кнопка сейчас и есть удар, держать тоже можно
    this.hint.progress = 0; if (!this.felled && this.touch.obj >= 0 && (s.objects.get(this.touch.obj)?.state ?? 0) !== 0) this.felled = true; if (this.talked && !this.want.has('radio')) this.talked = false;
    if (this.hitIn > 0 && this.touch.deed === 'plank') this.hint.progress = 1 - this.hitIn / SAWN;
    if (this.hold > 0) {
      if (this.hitWant > 0 && HOLDS.has(this.touch.deed)) { this.hold = 0.001; this.back = 6; } // отбиться важнее: бросил, ударил, взялся снова
      this.quit = Math.hypot(it.moveX, it.moveY) > 0.6 ? this.quit + dt : 0; // случайный шаг работу не бросает, уходят нарочно
      this.hold -= dt; const t = this.touch.seen, rod = t?.name === 'lever', saw = HOLDS.has(this.touch.deed); this.hint.progress = t && rod ? (t.e.state >> 8) / 100 : t && saw ? part(t) / 100 : clamp(1 - this.hold / DOWN.revive, 0, 1);
      if (this.hold <= 0 || !t || !this.beings.map.has(t.id) || (rod ? !pulls(t) : saw ? over(t) : (t.e.state & 2) === 0) || this.quit > 0.35 || Math.hypot(h.x - this.holdX, h.z - this.holdZ) > 0.6) { this.hold = 0; h.play(Anim.idle, 0); } else { h.keep(saw || rod ? Anim.pull : Anim.revive, 0.2); if (saw) this.keepOn(dt, t); }
    } else if (!it.use) this.quit = 0;
    h.still = this.hold > 0; this.back = down || this.quit > 0 || Math.hypot(it.moveX, it.moveY) > 0.6 ? 0 : Math.max(0, this.back - dt); const again = this.back > 0 && HOLDS.has(this.deed) && !this.blunt && this.hold <= 0 && this.hitWant <= 0 && this.foe(eyes, 2.6, -1) === null;
    // Ударили сбоку или со спины: палец жмёт «Удар», и взгляд сам разворачивается к тому, кто рядом. Повёл взгляд сам — не мешаем.
    // Встал к топке с пустыми руками: спрашиваем сервер сами, один раз за подход, у кого топливо.
    if (this.deed === 'stoke' && this.low) { if ((this.bare += dt) > 0.7) { if (this.asked <= 0) this.net.act(this.clean(Do.stoke)); this.asked = 5; } } else { this.bare = 0; this.asked = Math.max(0, this.asked - dt); }
    if (this.touchy && !down && it.attack && this.hitWant === 0.35 && this.deed !== 'attack' && this.behind(h, eyes, 2.6)) this.round = 0.6;
    if (this.round > 0) { this.round = down || Math.abs(it.lookX) > 0.02 ? 0 : this.round - dt; if (this.round > 0) this.pull(dt * 1.4, h, eyes, 2.8, -1); } else if (this.touchy && !down && it.attack) this.pull(dt, h, eyes);
    if (!down && this.rest <= 0 && this.hold <= 0 && h.hop < 0) {
      // Взмах, чтобы оглянуться, часто начинается на кнопке, где палец и лежал. С идущего поезда сводит только касание: палец поднялся, а взгляд не увёл.
      if (this.drop && !it.use) { this.drop = false; if (this.deed === 'alight' && this.slid < SLID) this.go(h, poses); }
      if (this.useIn > 0 && this.deed === 'alight' && this.touchy && (Math.abs(s.train.v) > 0.3 || s.train.throttle > 0)) { this.useIn = 0; this.drop = true; }
      else if (this.useIn > 0) { this.useIn = 0; this.go(h, poses); } else if (it.attack || this.hitWant > 0) { this.hitWant = 0; this.strike(h, eyes, world); }
      else if (again) this.go(h, poses);
      else if (it.use && this.quit === 0 && !this.blunt && (HOLDS.has(this.deed) || this.deed === 'chop' || this.deed === 'pry' || this.deed === 'gather' || this.deed === 'revive')) this.go(h, poses);
    }
    if (this.deed === 'none' && !this.far) this.ui.action(null); else { const q = this.hint; q.icon = this.nigh || this.deed === 'open' || this.byHand() ? 'use' : this.far ? 'chop' : this.deed; /* чемодан берут рукой: дверь на кнопке звала к выходу */ q.key = this.nigh ? `act.use.${this.nigh}.far` : this.far && !this.blunt ? this.byHand() ? 'act.break.far' : 'act.chop.far' : this.far ? 'act.chop.axe' : this.key(); q.what = this.deed === 'pick' && this.seen ? NAME[this.seen.name] ??= `item.${this.seen.name}` : q.key === 'act.up.take' ? `night.up${this.seen!.e.fx - 30}.name` : undefined; q.danger = this.deed === 'attack'; q.off = this.low || this.blunt || this.far || q.key === 'act.up.hold' || q.key === 'act.up.light'; /* золотая — только та, что сработает */ q.percent = this.hold > 0 && HOLDS.has(this.deed) ? Math.round(q.progress * 100) : undefined; if (q.key.startsWith('act.up.')) q.icon = q.key === 'act.up.take' ? 'pick' : 'light'; this.ui.action(q); }
  }
  /** Удар или смена вещи в руке снимают руки с пилы, а сервер об этом не пишет: доля распила встала — берёмся снова. Не пошло и с третьего раза — отпускаем. */
  private keepOn(dt: number, v: Seen): void {
    const mine = this.net.state.entities.get(this.net.state.me)?.target === v.id; if (part(v) !== this.sawn) { this.sawn = part(v); if (mine) { this.dry = this.tries = 0; return; } } if ((this.dry += dt) < (mine ? 1.3 : 0.5)) return; // ход мог идти и от рук напарника
    this.dry = 0; if (++this.tries > 3) { this.hold = 0; return; } const a = this.clean(Do.use); a.id = v.id; this.net.act(a);
  }
  /** Кто светит на сундук: от этого зависят слова кнопки. */ night: { key(v: Seen): string } | null = null;
  private key(): string {
    const t = this.net.state.train, s = this.seen;
    switch (this.deed) {
      case 'stoke': return !this.low ? 'act.stoke' : this.why.startsWith('fail.fuel') ? this.why : 'msg.need_wood';
      case 'throttle': return t.throttle === 0 ? 'act.throttle' : 'act.throttle.off';
      case 'brake': if (s?.name === 'handbrake') return s.e.state & 1 ? 'act.handbrake.off' : 'act.handbrake'; return t.brake < 50 ? 'act.brake' : 'act.brake.off';
      case 'build': return this.short ? `fail.needs_${this.short}` : 'act.build';
      case 'saw': return this.hold > 0 ? 'act.saw.on' : this.blunt && this.why || 'act.saw';
      case 'crank': return s && s.e.state & 1 ? 'act.crank' : 'act.fit';
      case 'chop': return this.blunt ? 'act.chop.axe' : this.byHand() ? this.felled ? 'act.break' : 'act.break.hold' : this.felled ? 'act.chop' : 'act.chop.hold';
      case 'gather': case 'pry': return this.slow ? `act.${this.deed}.hold` : `act.${this.deed}`; // поленница и угольная куча поддаются не с первого раза: коротко нажал — и будто ничего
      case 'door': return s && s.e.state & 2 ? 'act.door.close' : 'act.door.open';
      case 'radio': return this.want.has('radio') ? 'act.radio' : 'act.radio.ask'; // ответили — дальше рацией спрашивают совета
      case 'use': return !s || s.name === 'table5' ? 'act.turn' : s.name === 'place1' ? 'act.tag' : s.name === 'lever' || s.name === 'watertower' || s.name === 'lamp' ? `act.use.${s.name}` : s.e.fx === TRADE && this.count('coal') > 0 ? 'act.trade' : 'act.use'; // нажатие отдаёт уголь: говорим до него, и только тому, у кого он есть
      case 'open': return s && this.night ? this.night.key(s) : 'act.open';
      default: return `act.${this.deed}`;
    }
  }
  private set(d: Deed, seen: Seen | null = null, obj = -1): void { this.deed = d; this.seen = seen; this.obj = obj; }

  /** перед глазами кто-то есть, но он уходит */ private went = false;
  private readonly lain = new Vector3(); private readonly behindAt = new Vector3(); private readonly part = new Vector3();
  private scan(h: Hero, eyes: Eyes, world: World, poses: readonly Pose[]): void {
    this.poses = poses;
    const o = eyes.pos, d = eyes.dir, list = this.beings.list, me = this.net.state.me; let best = 1e9, peek: Seen | null = null, glance = 1e9; this.set('none'); this.low = this.far = this.blunt = false; this.nigh = ''; this.short = ''; let nigh = '', rear: Seen | null = null; const talk = h.frame === 1 && !this.talked && this.want.has('radio');
    // Чужой перед глазами на расстоянии удара: кнопка одна — «Удар». Отвёл взгляд на дверь — кнопка снова дверная: бежать можно всегда.
    const face = this.front(eyes, h, poses[h.frame]), foe = face !== null; this.face = face; if (foe) this.lull = this.touchy ? 0.7 : 0.4; // пальцем бьют подряд раз в полсекунды: последнее нажатие не должно свести с поезда
    const draft = this.drafty(h, o, d);
    // Напарник загораживает то, что за ним: глядя ему в лицо, на лавку не садимся.
    let wall = 1e9; const m = this.beings.mate; if (m && (m.e.state & 2) === 0) { const x = m.x - o.x, z = m.z - o.z, l = Math.hypot(d.x, d.z); if (l > 0.3) { const t = (x * d.x + z * d.z) / l; if (t > 0.3 && Math.abs(x * d.z - z * d.x) / l < 0.26) wall = t / l + 0.1; } }
    const gate = this.gate(h, o, d, poses[h.frame]); // смотрят в проём кабины: рычаги молчат, предлагаем сойти
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!; if (v.id === me || v.d2 > 16) continue;
      let deed: Deed = 'none', size = 0.3, up = 0;
      if (v.kind === Kind.player) { if ((v.e.state & 2) === 0) continue; deed = 'revive'; size = 0.6; up = 0.3; }
      else if (v.kind === Kind.item) { if (v.e.frame !== h.frame) continue; deed = 'pick'; size = 0.28; up = 0.12; }
      else if (v.kind === Kind.build || v.kind === Kind.prop) { if (v.e.frame !== h.frame) continue; deed = v.name === 'window' ? ((v.e.state & 8) === 0 && (this.boards() || (v.e.state & 4) !== 0) ? 'build' : 'none') : DEED[v.name] ?? 'none'; size = SIZE[v.name] ?? 0.3; up = UP[v.name] ?? 0; if (v.name === 'lever' && !pulls(v)) deed = 'none'; /* защёлка упала, держать больше не нужно */ }
      if (deed === 'fill' && !this.fuel()) deed = 'none'; // пустыми руками ящик не трогаем
      if (deed === 'plank') deed = this.bench();
      if (deed === 'crank') deed = winch(v.e.state, this.count('crank')); if (v.name === 'gate' && turned(v.e.state) >= 100) deed = 'none'; // ворота подняты
      const dead = v.name === 'lamp', at = poses[v.e.frame]; if (dead && (v.e.frame !== 2 || !at || this.count('spare_lamp') < 1)) deed = 'none'; // лампу вагона трогают, только когда есть чем заменить
      // Напарник сел: рядом с ним зовём сесть по всему свободному месту, хоть он и загораживает. Сам уже сидишь — своя лавка и чужие молчат.
      const by = deed === 'sit' && !!m && m.e.target === v.id && m.e.frame === v.e.frame && !!at; if (deed === 'sit' && h.sit > 0.5 && (this.net.state.entities.get(me)?.target === v.id || !by)) deed = 'none';
      if (deed === 'sit' && !by && this.held().startsWith('ticket')) deed = 'none'; // читают билет: лавка не перебивает
      if (deed === 'sit' && draft > 0) deed = 'none'; // просят закрыть дверь или посветить на засов, и смотрят туда: лавка по дороге молчит
      if (deed === 'saw' && v.e.hp <= 0) deed = 'none'; // уже распилена
      if (h.frame > 1 && deed !== 'none' && deed !== 'door' && deed !== 'revive' && deed !== 'build' && v.e.frame === h.frame && this.apart(h, v)) deed = 'none'; // вещь за стеной или закрытой дверью: сервер её не даст (act.go, reach), и дверь она не перебивает
      if (v.name === 'window' && deed === 'build' && this.boards() && !this.reaches(v, h, d)) deed = 'none'; // щит ставят только вплотную и лицом к окну
      if (v.name === 'table5' && !this.beings.paper) deed = 'none'; // билет в руке, на столике пусто
      if ((talk && LEVERS.has(deed)) || (gate && deed !== 'pick' && deed !== 'revive')) deed = 'none';
      if (v.name === 'watertower' && deed !== 'none') { const q = poses[1]; if (q && Math.hypot(q.x - v.x, q.z - v.z) > HOSE) deed = 'none'; } // поезд уехал или не доехал: «Задалеко» стоящему вплотную только путает
      if (STEP.has(v.name) && deed !== 'none' && Math.hypot(v.x - h.at.x, v.z - h.at.z) > HANDY) { deed = 'none'; const x = v.x - o.x, z = v.z - o.z; if (x * d.x + z * d.z > 0.9 * Math.hypot(x, z) * Math.hypot(d.x, d.z)) nigh = v.name; }
      if (deed !== 'none' && deed !== 'revive' && deed !== 'build' && !this.handy(v, h, deed === 'pick' ? 0 : v.e.r ?? 0, dead ? at : undefined)) deed = 'none'; // дотянуться взглядом мало: сервер ответит «Задалеко»
      let asked = this.want.has(v.name) || by; if (by) size = 0.5; else if (asked) size *= 1.5; // то, что просит задание, ловится легче
      if (v.name === 'firebox' && !asked && this.hungry()) asked = true; // топка гаснет, дрова есть: регулятор над ней её не заслоняет
      if ((deed === 'door' || deed === 'sit') && h.canLeap && h.leap.sure) continue; if (deed === 'door') { if (!foe) { const t = v.e.fx === DRAFT && draft > 0 ? draft : this.leaf(v, o, d, poses[v.e.frame]); if (t > 0 && t < REACH && t < wall && 0.4 + t * 0.12 < best) { best = 0.4 + t * 0.12; this.set(deed, v); this.spot.copy(d).multiplyScalar(t).add(o); } continue; } } // смотрят на лестницу или в люк: дверь и лавка рядом молчат
      if (deed === 'none' || (foe && deed !== 'revive' && !HOLDS.has(deed))) continue;
      if (deed === 'pick') { // точка на самой вещи, на любой её части: топор длинный, шар вокруг середины его концов не накрывает. Вещь задания видна из-за плеча напарника
        const t = touch(v, o, d, 0.02 + this.assist * 0.3); if (t > 0 && t < REACH && (t < wall || asked)) { if (this.under(h.frame, o, v)) continue; const q = t * 0.12 - (asked ? 2 : 0); if (q < best) { best = q; this.set(deed, v); this.spot.set(v.x, v.y + up, v.z); } continue; }
      }
      const lean = LEAN[v.name]; let vx = v.x, vz = v.z; if (lean) { up = lean[0]; vx += Math.sin(v.e.yaw) * lean[1]; vz += Math.cos(v.e.yaw) * lean[1]; }
      if (by) { toWorld(at!, beside(v.e.x, m!.e.x), v.e.y + 0.1, v.e.z + Math.cos(v.e.yaw) * 0.26, this.lain); vx = this.lain.x; vz = this.lain.z; up = this.lain.y - v.y; }
      const p = deed === 'revive' ? this.beings.body(v, 0, this.lain) : dead ? (toWorld(at!, SCONCE[0], SCONCE[1], SCONCE[2], this.lain), this.lain) : this.lain.set(vx, v.y + up, vz), x = p.x - o.x, y = p.y - o.y, z = p.z - o.z, t = x * d.x + y * d.y + z * d.z;
      if (deed === 'revive') { // лежит рядом и не за спиной: поднимаем без прицела. По высоте меряем от ног, а не от глаз: на насыпи он ниже, и до глаз выходило больше двух метров
        const near = Math.min(v.d2, x * x + z * z); if (v.d2 >= NEAR2 || Math.abs(v.y - h.at.y) > STEEP) continue; // дальше NEAR2 не зовём: у самого края сервер (2,3 м) может отказать, и кнопка горела бы впустую, пока у лежащего идёт время
        if (near < FEET * FEET || x * d.x + z * d.z > 0) { if (best > -3) { best = -3; this.set(deed, v); this.spot.copy(p); } } else if (near < METRE * METRE) { rear = v; this.behindAt.copy(p); } continue;
      } else if (t * t < LOOK * LOOK * (x * x + y * y + z * z)) continue; // за плечом и сбоку не предлагаем
      if (t < 0.05 || t > REACH + size || (t > wall && v.name !== 'place1' && !by)) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)), lim = size + this.assist * t * 2; if (off > lim) continue;
      if (deed === 'pick' && this.under(h.frame, o, v)) continue;
      const score = off / lim + t * 0.12 + (deed === 'sit' || IDLE.has(v.name) || (deed === 'build' && !this.boards()) ? 1 : 0) - (asked ? 1.2 : 0); // вещь на лавке важнее лавки
      if (v.name === 'look' && score - 1 < glance) { glance = score - 1; peek = v; }
      if (score < best) { best = score; this.set(deed, v); if (dead) toWorld(at!, SCONCE[0], SCONCE[1], SCONCE[2], this.spot); else this.spot.set(vx, v.y + up, vz); }
    }
    // Схема и стоп-кран висят в ладони друг от друга, на обе только смотрят: берём ту, что ближе к середине взгляда.
    if (peek && glance < best && this.seen?.name === 'scheme') { best = glance; this.set('use', peek); this.spot.set(peek.x, peek.y + (UP[peek.name] ?? 0), peek.z); }
    // Рычаги есть в самом вагоне: если сервер не завёл их существами, берём место из данных.
    const fit = car(h.frame)?.fittings, pose = poses[h.frame];
    if (fit && pose && !talk && !gate) for (let i = 0; i < fit.length; i++) {
      const q = fit[i]!; if (!BARE.has(q.id) || this.beings.has(q.id)) continue;
      toWorld(pose, q.at[0], q.at[1], q.at[2], this.p); const x = this.p.x - o.x, y = this.p.y - o.y, z = this.p.z - o.z, t = x * d.x + y * d.y + z * d.z, size = SIZE[q.id] ?? 0.3; if (Math.hypot(this.p.x - h.at.x, this.p.z - h.at.z) > HANDY || t < 0.05 || t > REACH + size || t * t < LOOK * LOOK * (x * x + y * y + z * z)) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)), lim = size + this.assist * t * 2; if (off > lim) continue;
      const score = off / lim + t * 0.12; if (score < best) { best = score; this.set(DEED[q.id]!); this.spot.set(this.p.x, this.p.y, this.p.z); }
    }
    if (h.frame === 0) {
      const l = Math.hypot(d.x, d.z);
      if (l > 0.12) for (let r = 0.7; r < WORK; r += 0.6) { // край вещи не дальше workReach с запасом: последний шаг щупает ближе
        const i = world.nearestObject(o.x + d.x / l * r, o.z + d.z / l * r, Math.min(0.4, WORK - r)); if (i < 0) continue;
        const act = OBJECTS[world.objectType(i)]?.act; if (!act || (this.net.state.objects.get(i)?.state ?? 0) !== 0) continue;
        world.objectPos(i, this.p); const x = this.p.x - o.x, z = this.p.z - o.z, far = Math.hypot(x, z), side = Math.abs(x * d.z - z * d.x) / l;
        // Низкое — смотреть вниз, ствол — куда угодно, только не в небо.
        const y = this.p.y + (act === 'chop' ? clamp(o.y + d.y * far - this.p.y, 0.3, 1.6) : 0.3); if (Math.abs(o.y + d.y / l * far - y) > (act === 'chop' ? 0.9 : 0.75)) continue;
        const score = side + far * 0.12 + 0.1; if (score < best) { best = score; this.set(act === 'pick' ? 'gather' : act, null, i); this.slow = (OBJECTS[world.objectType(i)]?.hp ?? 1) > (act === 'pry' ? this.pries() : 1); this.spot.set(this.p.x, y, this.p.z); } break;
      }
    }
    // Разговор по рации: отвечает и тот, кто просто стоит рядом.
    if (talk && !gate && this.deed === 'none') for (let i = 0; i < list.length; i++) { const v = list[i]!; if (v.name === 'radio' && v.d2 < 5.5) { this.set('radio', v); this.spot.set(v.x, v.y, v.z); break; } }
    if (h.frame === 0 && this.deed === 'none' && !foe && this.want.gather) { const i = this.trees(o, d, world); this.far = i >= 0; this.blunt = i >= 0 && this.lacks(world, i); }
    if (h.frame === 0 && this.deed === 'none' && !foe && nigh) { this.nigh = nigh; this.far = true; this.blunt = false; }
    if (this.deed === 'build' && !this.boards()) { this.low = true; this.short = this.lack; }
    if (this.deed === 'stoke' && !this.fuel() && !this.stock()) { if (this.net.state.world.phase === Phase.arrive) this.set('none'); else this.low = true; } // приехали: топить незачем, про дрова не говорим
    if (this.deed === 'chop' && this.obj >= 0 && this.lacks(world, this.obj)) this.blunt = true;
    if (this.deed === 'saw' && !this.sawNear(h)) this.blunt = true; if (!(this.deed === 'saw' && this.blunt) && !(this.deed === 'stoke' && this.low)) this.why = '';
    if (rear && (foe || this.went || (this.deed === 'none' && !h.canLeap))) { this.set('revive', rear); this.far = this.low = this.blunt = false; this.nigh = ''; this.spot.copy(this.behindAt); }
    if (foe) { if (this.deed !== 'revive') { this.set('attack', face); this.far = this.low = this.blunt = false; this.nigh = ''; this.spot.set(face.x, face.y + 1.1, face.z); } return; }
    if (this.lull > 0 && (this.deed === 'door' || this.deed === 'none')) { this.set('none'); this.far = false; this.nigh = ''; return; } // только что бились: нажатие вдогонку не откроет дверь и не столкнёт со ступеней
    if (this.beings.dawn <= 0) this.turned = false; // рассвело, половина в руке: у билета есть оборот. Зовём, пока не прочли; потом и на прощание молчим, но кто опустит глаза на билет, перевернёт его снова
    if (this.deed === 'none' && this.beings.dawn > 30 && !h.canLeap && (d.y < -0.35 || (!this.turned && this.net.state.quests.some(OPEN))) && this.held().startsWith('ticket')) { this.set('use'); this.spot.copy(d).multiplyScalar(0.5).add(o); }
    if (this.deed === 'use' && h.canLeap && h.leap.kind === 'alight' && this.seen && this.seen.d2 > 1.7) this.set('none'); // стоят в самом проёме: плакат через всю рубку читать не зовём, сход важнее
    if (this.deed === 'none' && h.canLeap && h.leap.kind !== 'cross' && !this.barred(h, eyes)) { this.set(h.leap.kind); this.far = this.blunt = false; this.nigh = ''; const q = h.leap.rail, p = poses[h.frame]; if (q && p) { toWorld(p, q.x, h.y + (h.roof ? 0.1 : 1.5), q.z, this.p); this.spot.set(this.p.x, this.p.y, this.p.z); } } // ступени важнее ели за ними
  }
  /** С едущего поезда не сводим, пока рядом чужой: кнопка только что была «Ударом». На полном ходу не зовём вовсе, если напарник не остался внизу. */
  private barred(h: Hero, eyes: Eyes): boolean { const v = Math.abs(this.net.state.train.v), m = this.beings.mate; return h.leap.kind === 'alight' && v > 0.3 && ((v > 3 && !(m && m.e.frame === 0)) || this.behind(h, eyes, 3) !== null); }
  /** Окно, за которое сервер возьмётся: он складывает метры с половиной угла до окна (nearWindow), предел тот же useReach. */
  private reaches(v: Seen, h: Hero, d: Vector3): boolean { const x = v.x - h.at.x, z = v.z - h.at.z, a = Math.abs(Math.atan2(x * d.z - z * d.x, x * d.x + z * d.z)); return Math.hypot(x, z) + a * 0.5 < HANDY; }
  /** Возьмёт ли её сервер отсюда. Мелочь он меряет без размера (loot.go, take), лампу — ещё и от её бра (ch3.go, fix). */
  private handy(v: Seen, h: Hero, r: number, lamp?: Pose): boolean {
    if (Math.hypot(v.x - h.at.x, v.z - h.at.z) - r <= HANDY) return true; if (!lamp) return false;
    toWorld(lamp, SCONCE[0], SCONCE[1], SCONCE[2], this.p); return Math.hypot(this.p.x - h.at.x, this.p.z - h.at.z) <= HANDY;
  }
  /** Взгляд уходит в боковой проём кабины. */
  private gate(h: Hero, o: Vector3, d: Vector3, pose: Pose | undefined): boolean {
    const c = car(h.frame); if (h.frame !== 1 || !c || !pose) return false; const l = this.p; toLocal(pose, o.x, o.y, o.z, l); const ox = l.x, oy = l.y, oz = l.z; toLocal(pose, o.x + d.x, o.y + d.y, o.z + d.z, l); const dx = l.x - ox, dy = l.y - oy, dz = l.z - oz; if (Math.abs(dx) < 0.05) return false;
    const t = (Math.sign(dx) * 1.15 - ox) / dx, y = oy + dy * t - c.floor; return t > 0 && y > -0.1 && y < 2.1 && c.steps.some((q) => Math.abs(oz + dz * t - q.z) < 0.33);
  }
  /** Луч попал в саму створку, где бы она сейчас ни стояла: сколько до неё, м, или −1. Глухая стена рядом и пустой проём дверью не считаются. */
  private leaf(v: Seen, o: Vector3, d: Vector3, pose: Pose | undefined): number {
    const q = pose && car(v.e.frame)?.doors?.find((k) => Math.abs(k.x - v.e.x) < 0.7 && Math.abs(k.z - v.e.z) < 0.7); if (!pose || !q) return -1;
    const l = this.p; toLocal(pose, o.x, o.y, o.z, l); const ox = l.x, oy = l.y, oz = l.z; toLocal(pose, o.x + d.x, o.y + d.y, o.z + d.z, l); const dx = l.x - ox, dy = l.y - oy, dz = l.z - oz, open = (v.e.state & 2) !== 0, slides = Math.abs(q.yaw) > 1, s = q.z > 0 ? -1 : 1, w = q.w;
    // Торцевая висит на петле и открывается на площадку, грузовая едет вдоль борта: как в assets/models/src/wagon.
    const ax = slides ? q.x * 1.09 : s * w / 2, az = slides ? q.z - w / 2 + (open ? 1.42 : 0) : q.z, ux = slides ? 0 : open ? s * 0.08 : -s, uz = slides ? 1 : open ? -s : 0, k = dx * uz - dz * ux, ex = ax - ox, ez = az - oz, pad = 0.07 + this.assist;
    let t = Math.abs(k) > 1e-4 ? (ex * uz - ez * ux) / k : -1, a = t > 0 ? (ox + dx * t - ax) * ux + (oz + dz * t - az) * uz : -9;
    if (a < -pad || a > w + pad) { // створка почти ребром к глазам: ловим её дальний край
      const f = Math.hypot(dx, dz); if (f < 0.2) return -1; const bx = ax + ux * w - ox, bz = az + uz * w - oz; t = (bx * dx + bz * dz) / (f * f); if (t <= 0 || Math.abs(bx * dz - bz * dx) / f > pad) return -1; a = w; }
    const y = oy + dy * t - v.e.y; if (y < -0.05 || y > 2.1) return -1;
    if (!slides && dz !== 0) { const c = (q.z - oz) / dz; if (c > 0 && c < t - 0.05 && Math.abs(ox + dx * c - q.x) > w / 2 + 0.02) return -1; } // между нами торцевая стена
    return t;
  }
  /** Ель впереди, но рукой не достать: подсказываем подойти, а не молчим. Номер ствола или −1. */
  private trees(o: Vector3, d: Vector3, world: World): number {
    const l = Math.hypot(d.x, d.z); if (l < 0.5) return -1;
    for (let r = 2.4; r < 6; r += 0.7) { const i = world.nearestObject(o.x + d.x / l * r, o.z + d.z / l * r, 0.35); if (i >= 0 && OBJECTS[world.objectType(i)]?.act === 'chop' && (this.net.state.objects.get(i)?.state ?? 0) === 0) return i; }
    return -1;
  }
  /** Этому нужна вещь, которой нет: слова говорят об этом с того же места, откуда видна кнопка, а не «підійди ближче». */
  private lacks(world: World, i: number): boolean { return OBJECTS[world.objectType(i)]?.tool === 'axe' && !this.chops(); }
  private count(item: string): number { const s = this.net.state, l = s.self.slots; let n = 0; for (let i = 0; i < l.length; i++) if (s.items[l[i]!.item] === item) n += l[i]!.n; return n; }
  private bench(): Deed { const s = this.net.state; let mend = false; for (let i = 0; i < s.quests.length; i++) if (s.quests[i]!.id === 'ch2.crank' && !s.quests[i]!.done) mend = true; return bench({ count: (k) => this.count(k), chapter: s.chapter, mend, nailgun: RECIPES.nailgun! }); }
  /** Пила одна на двоих: своя, у напарника рядом или ушла вместе с тем, кто вышел из игры. Последнее слово за сервером. */
  private sawNear(h: Hero): boolean { if (this.count('saw') > 0) return true; if (this.beings.has('saw')) return false; const m = this.beings.mate; return !m || (m.e.frame === 0 && Math.hypot(m.x - h.at.x, m.z - h.at.z) < 6); }
  /** Сервер отказал: руки пустые, сами больше не берёмся, пока не нажмут снова. */
  refused(key: string): void { if (this.deed === 'stoke' && key.startsWith('fail.fuel')) this.why = key; /* у кого топливо и где его взять, остаётся на кнопке */ if (this.hold > 0 && this.touch.seen?.name === 'lever' && key.startsWith('fail.')) { this.hold = 0; this.quit = 1; } /* за рычаг не взялись: руки свободны, следующее нажатие снова просит */ if (this.deed === 'saw' && key.startsWith('fail.saw')) this.why = key; /* сказать мало: пока пилы нет, причина остаётся на кнопке */ if (this.hold > 0 && this.touch.deed === 'saw' && key.startsWith('fail.saw')) { this.hold = 0; this.back = 0; this.quit = 1; } }
  /** Сухостой без топора ломают руками: слова и значок про топор тут врут. */
  private byHand(): boolean { return (this.deed === 'chop' || (this.far && !this.nigh)) && !this.blunt && !this.chops(); }
  /** Сколько снимает за удар лучшее, чем можно отжать: лом рука берёт сама (arm). */
  private pries(): number { const s = this.net.state; let n = 1; for (const q of s.self.slots) if (q.n > 0) n = Math.max(n, ITEMS[s.items[q.item] ?? '']?.pry ?? 0); return n; }
  private chops(): boolean { const s = this.net.state, l = s.self.slots; for (let i = 0; i < l.length; i++) if (l[i]!.n > 0 && (ITEMS[s.items[l[i]!.item] ?? '']?.chop ?? 0) > 1) return true; return false; }
  private fuel(): boolean { const s = this.net.state, l = s.self.slots; for (let i = 0; i < l.length; i++) if (l[i]!.n > 0 && (ITEMS[s.items[l[i]!.item] ?? '']?.fire ?? 0) > 0) return true; return false; }

  /** Лежит ли что-нибудь в ящиках рубки: сервер возьмёт оттуда сам. */
  private stock(): boolean { const l = this.beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if ((v.name === 'woodbox' || v.name === 'coalbox') && v.e.value > 0) return true; } return false; }
  /** Топка гаснет или пара мало для хода, а кинуть есть что; просят дать ход — рычаг важнее. */
  private hungry(): boolean { const t = this.net.state.train; return (t.fire < 25 || (t.throttle === 0 && t.pressure < 60)) && !this.want.has('throttle') && (this.fuel() || this.stock()); }
  /** Чего на щит не хватило в последний раз. */ private lack = '';
  /** Хватает ли на щит: доски и гвозди при себе. */
  private boards(): boolean {
    const s = this.net.state, need = RECIPES.shutter?.needs; if (!need) return false;
    for (const k in need) { let n = 0; for (let i = 0; i < s.self.slots.length; i++) { const q = s.self.slots[i]!; if (s.items[q.item] === k) n += q.n; } if (n < need[k]!) { this.lack = k; return false; } } return true;
  }

  /** Уходит и никого уже не тронет: бить его не зовём. Замах и удар — никогда не «уходит». Само движение «бежит» ничего не значит: так же он отскакивает между ударами (stalk.go, recoil) и пятится от луча, но тогда лицом к тому, за кем пришёл. */
  private leaves(v: Seen, h: Hero): boolean {
    const e = v.e, a = v.anim & 127, s = this.net.state; if ((e.state & WINDUP) !== 0 || a === Anim.attack) return false;
    // Глава 3, лампа горит, «Спокойно»: сервер снял с них цель и всех уводит к дверям (ch3.go, leaveLight), у запертой он стоит и ждёт. За кем-то идущий без цели не бывает.
    if (v.name === 'passenger' && e.target === 0 && s.chapter === 3 && s.world.mode !== 2 && a !== Anim.sit && s.quests.some(SEATED)) return true;
    if (a !== Anim.flee) return false; const yaw = e.yaw + (this.poses[e.frame]?.yaw ?? 0), m = this.beings.mate, away = (x: number, z: number): boolean => x * Math.sin(yaw) + z * Math.cos(yaw) < -0.5 * Math.hypot(x, z);
    return away(h.at.x - v.x, h.at.z - v.z) && (!m || away(m.x - v.x, m.z - v.z));
  }
  /** Смотрят на дверь, из которой дует (встреча 7, Fx 34): на створку или в проём, хоть издали — на засов светят с шести метров. Сколько до неё; 0 — смотрят не туда. */
  private drafty(h: Hero, o: Vector3, d: Vector3): number {
    const l = Math.hypot(d.x, d.z); if (l < 0.3 || h.frame < 2) return 0;
    for (const v of this.beings.list) {
      if (v.name !== 'door' || v.e.fx !== DRAFT || v.e.frame !== h.frame) continue; const t = this.leaf(v, o, d, this.poses[v.e.frame]); if (t > 0 && t < BEAM) return t;
      const x = v.x - o.x, z = v.z - o.z, k = (x * d.x + z * d.z) / l, y = o.y + d.y / l * k - v.y; if (k > 0 && k < BEAM && Math.abs(x * d.z - z * d.x) / l < 0.5 && y > -0.05 && y < 2.1) return k / l;
    }
    return 0;
  }
  /** Кто стоит прямо перед глазами ближе 2,5 м: взгляд упирается в тело от сапог до макушки, а не просто в его сторону. Снизу у подножки тоже он. */
  private front(eyes: Eyes, h: Hero, pose: Pose | undefined): Seen | null {
    const o = eyes.pos, d = eyes.dir, list = this.beings.list, l = Math.hypot(d.x, d.z); let best: Seen | null = null, near = 2.5; this.went = false; if (l < 0.15 || this.net.state.chapter === PEACE) return null;
    // Под крышей: сколько от глаз до потолка у стены. Кто снаружи выше, того загораживает потолок.
    const c = car(h.frame), under = !!c && !!pose && !h.roof; let top = 9; if (under) { toLocal(pose, o.x, o.y, o.z, this.p); top = c.roof - 0.5 - this.p.y; }
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!; if (v.kind !== Kind.monster || (v.anim & 127) === Anim.die || !(MONSTERS[v.name]?.hp ?? 0)) continue; // кого не убить, тому и удар не предлагаем
      const x = v.x - o.x, z = v.z - o.z, far = Math.hypot(x, z), t = (x * d.x + z * d.z) / l; if (far > near || t < 0 || Math.abs(x * d.z - z * d.x) / l > 0.5) continue;
      const y = o.y + d.y / l * t - v.y; if (y < -0.3 || y > 2.4 || o.y - v.y > 3.4 || !this.open(h, v) || (under && (v.e.state & HANGS) !== 0 && d.y / l * t > top)) continue; if (this.leaves(v, h)) { this.went = true; continue; } near = far; best = v;
    }
    return best;
  }
  /** Между нами нет стены вагона: те же правила, по которым сервер засчитывает удар (act.go, touchable). Плюс крыша: из-под неё до того, кто наверху, не достать. */
  private open(h: Hero, v: Seen): boolean {
    const f = v.e.frame, s = v.e.state, c = car(h.frame); if (!c) return f === 0 || (s & HANGS) !== 0; if ((s & ONROOF) !== 0) return h.roof; if (f !== 0) return !(f === h.frame && (s & HANGS) !== 0 && this.nailed(v.e)) && (h.roof || !this.apart(h, v));
    for (let i = 0; i < c.steps.length; i++) { const q = c.steps[i]!.to; if (Math.hypot(h.x - q[0], h.z - q[1]) < 1) return h.roof || !this.apart(h, v); } return false;
  }
  /** Стена вагона или закрытая дверь между нами: смотрим в осях моего вагона, а если чужой в другом, то и в осях того. Висит за окном — решают доски, не стена. */
  private apart(h: Hero, v: Seen): boolean {
    const f = v.e.frame, me = this.poses[h.frame], his = this.poses[f], l = this.p; if (!me) return false;
    if (v.kind !== Kind.monster && f === h.frame) return this.parts(f, h.x, h.z, v.e.x, v.e.z); /* вещь стоит на месте */ toLocal(me, v.x, v.y, v.z, l); if (f === h.frame && (v.e.state & HANGS) !== 0 && car(f)!.windows?.some((w) => w.x * v.e.x > 0 && Math.abs(w.z - v.e.z) < 0.5)) return false;
    if (this.parts(h.frame, h.x, h.z, l.x, l.z)) return true; if (f === 0 || f === h.frame || !his) return false;
    toWorld(me, h.x, h.y, h.z, l); toLocal(his, l.x, l.y, l.z, l); const x = l.x, z = l.z; toLocal(his, v.x, v.y, v.z, l); return this.parts(f, x, z, l.x, l.z);
  }
  /** Вещь за лавкой, видно разве что уголок: руке туда можно, а глазам нет. Чего не видно, того не предлагаем, ведёт туда метка. */
  private under(f: number, o: Vector3, v: Seen): boolean {
    const p = f > 1 ? this.poses[f] : undefined, l = this.p; if (!p) return false; toLocal(p, o.x, o.y, o.z, l); const x = l.x, y = l.y, z = l.z;
    let n = 0; for (let k = 0; k < MARKS; k++) { const q = mark(v, k, this.part); toLocal(p, q.x, q.y, q.z, l); if (!backed(f, x, y, z, l.x, l.y, l.z) && ++n > 1) return false; } return true; // один уголок над спинкой глаз не заметит
  }
  /** То же в одном вагоне. Перила площадок и ящики кабины руке не мешают: стены считаем только до торцевых дверей, а у паровоза дверей нет. */
  private parts(f: number, ax: number, az: number, bx: number, bz: number): boolean {
    const c = car(f), doors = c?.doors; if (!c || !doors) return false; let shut = 0; for (let i = 0; i < doors.length; i++) if (doors[i]!.x === 0) shut = Math.max(shut, Math.abs(doors[i]!.z));
    for (let i = 0; i < c.walls.length; i++) { const w = c.walls[i]!; if (Math.max(Math.abs(w[1]), Math.abs(w[3])) <= shut && meet(ax, az, bx, bz, w[0], w[1], w[2], w[3])) return true; }
    for (let k = 0; k < this.beings.list.length; k++) {
      const e = this.beings.list[k]!; if (e.name !== 'door' || e.e.frame !== f || (e.e.state & 6) !== 0) continue;
      for (let i = 0; i < doors.length; i++) { const q = doors[i]!; if (Math.abs(q.x - e.e.x) > 0.1 || Math.abs(q.z - e.e.z) > 0.1) continue; const w = q.x === 0 ? q.w / 2 : 0, n = q.x === 0 ? 0 : q.w / 2; if (meet(ax, az, bx, bz, q.x - w, q.z - n, q.x + w, q.z + n)) return true; }
    }
    return false;
  }
  /** Окно, за которым он висит, забито: щит держит и наш удар. */
  private nailed(e: Seen['e']): boolean {
    const l = this.beings.list; for (let i = 0; i < l.length; i++) { const q = l[i]!; if (q.name === 'window' && q.e.frame === e.frame && (q.e.state & BOARDED) !== 0 && q.e.x * e.x > 0 && Math.abs(q.e.z - e.z) < 0.5) return true; } return false;
  }
  private foe(eyes: Eyes, reach: number, cone: number, mortal = false): Seen | null {
    const o = eyes.pos, d = eyes.dir, list = this.beings.list; let best: Seen | null = null, score = 1e9; if (this.net.state.chapter === PEACE) return null;
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!; if (v.kind !== Kind.monster || (v.anim & 127) === Anim.die || CALM.has(v.name) || (mortal && !(MONSTERS[v.name]?.hp ?? 0))) continue;
      const x = v.x + v.sx - o.x, y = v.y + 1.1 - o.y, z = v.z + v.sz - o.z, t = Math.hypot(x, y, z); if (t > reach) continue;
      const c = (x * d.x + y * d.y + z * d.z) / Math.max(t, 0.01); if (c < cone && t > 0.9) continue; const q = t * 0.2 + (1 - c) * 4; if (q < score) { score = q; best = v; }
    }
    return best;
  }
  /** Кто стоит вплотную, но не перед глазами: стены вагона между нами нет. */
  private behind(h: Hero, eyes: Eyes, reach: number): Seen | null { const v = h.sit > 0.05 ? null : this.foe(eyes, reach, -1, true); return v && this.open(h, v) ? v : null; }
  /** Палец не мышь: пока бьём, взгляд сам тянется к врагу. Сидящему голову не крутим, и к тому, кого не убить, не тянем: Контролеру в лицо не смотрят. */
  private pull(dt: number, h: Hero, eyes: Eyes, far = 4.5, cone = 0.82): void {
    const v = h.sit > 0.05 ? null : this.foe(eyes, far, cone, true); if (!v) return; const x = v.x + v.sx - eyes.pos.x, y = v.y + 1.2 - eyes.pos.y, z = v.z + v.sz - eyes.pos.z, yaw = Math.atan2(x, z);
    h.aim(h.yaw + turn(h.wyaw, yaw), Math.atan2(y, Math.hypot(x, z)), Math.min(1, dt * 5));
  }
  /** Чем занята рука вместо предмета из сумки: пилят пилой, она одна на двоих; осталась лежать в вагоне — рубят своим топором. */
  get tool(): string | null { return this.hold > 0 && this.touch.deed === 'saw' && !this.beings.has('saw') ? 'saw' : null; }
  /** Чем занята рука, пока идёт работа: доски пилят, щит прибивают. */
  get job(): 'saw' | 'hammer' | null { return this.rest <= 0 ? null : this.touch.deed === 'plank' ? 'saw' : this.touch.deed === 'build' ? 'hammer' : null; }
  private held(): string { const s = this.net.state, me = s.entities.get(s.me); return s.items[me ? me.state >> 8 : 0] ?? ''; }
  private clean(what: number): Action { const a = this.ask; a.do = what; a.id = a.obj = a.item = a.n = a.at = a.yaw = a.key = undefined; return a; }

  /** Рука сама берёт нужное: у ствола топор, в драке самое тяжёлое, а гвоздомёт без гвоздей не оружие. Сервер подтвердит через self. */
  private arm(by: 'chop' | 'pry' | 'damage'): void {
    const s = this.net.state, l = s.self.slots; const worth = (id: string): number => { const d = ITEMS[id]; return d?.slot !== 'hand' || by === 'damage' && d.ammo && !l.some((q) => q.n > 0 && s.items[q.item] === d.ammo) ? 0 : d[by] ?? 0; }; let best = -1, top = worth(s.items[s.self.held] ?? ''); if (by !== 'damage' && top > 0) return;
    for (let i = 0; i < l.length; i++) { const q = l[i]!, v = q.n > 0 ? worth(s.items[q.item] ?? '') : 0; if (v > top) { top = v; best = i; } }
    if (best >= 0) this.equip(best);
  }
  private equip(slot: number): void { if (performance.now() - this.armed < 400) return; this.armed = performance.now(); const a = this.clean(Do.equip); a.n = slot; this.net.act(a); }
  /** Поднял инструмент, а в руке билет: меняем. В пустую руку вещь кладёт сам сервер, вторая просьба её бы убрала. Сумка приходит отдельно, поэтому ждём её в update. */
  picked(item: string): void { this.got = item; }
  private take(item: string): void {
    const s = this.net.state, held = s.items[s.self.held] ?? ''; if (ITEMS[item]?.slot !== 'hand' || ITEMS[item]?.kind === 'quest' || held === item || ITEMS[held]?.kind !== 'quest') { this.got = ''; return; }
    for (let i = 0; i < s.self.slots.length; i++) if (s.self.slots[i]!.n > 0 && s.items[s.self.slots[i]!.item] === item) { this.got = ''; this.equip(i); return; }
  }

  private strike(h: Hero, eyes: Eyes, world: World): void {
    if (this.net.state.chapter === PEACE && this.deed !== 'chop') return;
    if (this.deed !== 'chop') this.arm('damage');
    const q = ITEMS[this.held()], reach = q?.reach ?? HERO.reach, foe = this.foe(eyes, reach + 0.5, q?.ammo ? 0.985 : 0.7) ?? (this.deed === 'attack' ? this.seen : this.deed === 'revive' && this.face ? this.face : this.round > 0 && !q?.ammo ? this.behind(h, eyes, reach + 0.3) : null), t = this.touch;
    // Врага нет, а топор смотрит в ствол — рубим.
    if (!foe && this.deed === 'chop' && !this.blunt) { this.swing('chop', h); return; }
    t.deed = 'attack'; t.seen = foe; t.obj = -1; const time = q?.rate ?? HERO.swing; h.play(Anim.attack, time, 0.7); this.rest = time; this.hitIn = -1; this.onSwing?.('attack');
    const a = this.clean(Do.attack); a.yaw = h.yaw; if (foe) a.id = foe.id; this.net.act(a); void world;
  }
  private swing(d: Deed, h: Hero): void { if (d === 'chop' || d === 'pry') this.arm(d); const t = this.touch; t.deed = d; t.obj = this.obj; t.seen = this.seen; t.pos.copy(this.spot); h.play(d === 'gather' ? Anim.gather : Anim.chop, HERO.work, 0.45); this.rest = HERO.work; this.hitIn = HERO.work * IMPACT; this.onSwing?.(d); }

  private go(h: Hero, poses: readonly Pose[]): void {
    const d = this.deed, v = this.seen, t = this.touch, s = this.net.state;
    if (pulls(v)) { const a = this.clean(Do.use); a.id = v!.id; this.net.act(a); t.deed = d; t.seen = v; this.hold = 90; this.holdX = h.x; this.holdZ = h.z; return; }
    switch (d) {
      case 'none': case 'attack': return;
      case 'board': case 'alight': case 'climb': case 'descend': h.jump(poses); this.rest = 0.4; return;
      case 'chop': case 'pry': case 'gather': if (this.blunt) return; this.swing(d, h); return;
      case 'revive': { const a = this.clean(Do.revive); a.id = v!.id; this.net.act(a); t.deed = d; t.seen = v; this.hold = DOWN.revive; this.holdX = h.x; this.holdZ = h.z; return; }
      case 'saw': case 'crank': { const a = this.clean(Do.use); a.id = v!.id; this.net.act(a); if (this.blunt) { this.rest = 0.6; return; } // на серую сервер ответит, где пила
        t.deed = d; t.seen = v; this.hold = 90; this.quit = 0; this.sawn = -1; this.dry = this.tries = 0; this.holdX = h.x; this.holdZ = h.z; return; }
      case 'pick': case 'stoke': if (this.low) { this.net.act(this.clean(Do.stoke)); this.rest = 0.6; return; } /* пустые руки: сервер скажет, у кого топливо */ t.deed = d; t.seen = v; t.obj = -1; t.pos.copy(this.spot); h.play(d === 'stoke' ? Anim.stoke : Anim.gather, d === 'stoke' ? 0.6 : 0.4, 0.5); this.rest = d === 'stoke' ? 0.6 : 0.35; this.hitIn = d === 'stoke' ? 0.32 : 0.14; return;
      // Доски появляются, когда полено распилено: просьба уходит в конце, поэтому и счёт растёт в конце.
      case 'plank': h.play(Anim.build, SAWING, 0.3); this.rest = SAWING + 0.05; this.hitIn = SAWN; t.deed = d; t.seen = v; t.obj = -1; t.pos.copy(this.spot); this.onSaw?.(v!); return;
      case 'mend': case 'nailgun': { const a = this.clean(Do.craft), what = d === 'mend' ? 'crank' : d, time = RECIPES[what]?.time ?? 0.8; a.n = s.recipes.indexOf(what); this.net.act(a); h.play(Anim.build, time, 0.3); this.rest = time + 0.05; t.deed = d; t.seen = v; t.pos.copy(this.spot); return; }
      case 'build': { if (this.low) return; const a = this.clean(Do.build), time = RECIPES.shutter?.time ?? 1.6; a.do = Do.use; a.id = v!.id; this.net.act(a); h.play(Anim.build, time, 0.3); this.rest = time; t.deed = d; t.seen = v; t.pos.copy(this.spot); this.onTouch?.(t); return; }
      case 'use': if (this.ui.fold?.()) { this.rest = 0.35; return; } break;
      default: break;
    }
    if (d === 'use' && this.beings.dawn > 0 && (!v || v.name === 'table5')) this.turned = true;
    const a = this.clean(d === 'radio' ? Do.talk : d === 'throttle' ? Do.throttle : d === 'brake' ? Do.brake : d === 'whistle' ? Do.whistle : d === 'door' ? Do.door : Do.use); a.id = v?.id;
    if (d === 'throttle') a.n = s.train.throttle === 0 ? 100 : 0; if (d === 'brake') a.n = s.train.brake < 50 ? 100 : 0;
    if (d === 'radio') this.talked = true;
    this.net.act(a); h.play(d === 'throttle' || d === 'brake' || d === 'whistle' ? Anim.pull : Anim.gather, 0.35, 0.8); this.rest = 0.35; t.deed = d; t.seen = v; t.pos.copy(this.spot); this.onTouch?.(t);
  }
  /** Касание: отсюда уходит просьба, чтобы ель вздрагивала от топора, а не раньше него. */
  private land(eyes: Eyes): void {
    const t = this.touch;
    if (t.deed === 'plank') { const a = this.clean(Do.craft); a.n = this.net.state.recipes.indexOf('plank'); this.net.act(a); return; }
    if (t.obj >= 0) { const a = this.clean(Do.work); a.obj = t.obj; this.net.act(a); }
    else if (t.seen && this.beings.map.has(t.seen.id)) { const a = this.clean(t.deed === 'stoke' ? Do.stoke : Do.pick); a.id = t.seen.id; this.net.act(a); } else if (t.deed === 'stoke') this.net.act(this.clean(Do.stoke)); else return;
    t.dir.copy(eyes.dir); if (t.obj >= 0) t.pos.addScaledVector(t.dir, -0.25); this.onTouch?.(t);
  }
}
