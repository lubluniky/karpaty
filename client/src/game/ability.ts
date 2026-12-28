/** Вещи попутчиков: нажатие, кнопка, звук и всё, что от них видно в мире. Правила кнопки и окна ответа — press.ts, решает сервер. */
import type { Group, Object3D } from 'three';
import heroes from '@data/heroes.json';
import type { Intents } from '../input/types.ts';
import { Do, EventHas, What, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import { pairOf } from '../ui/heroes.ts';
import type { AbilityPad, Ui } from '../ui/types.ts';
import type { Audio } from './art.ts';
import type { Beings } from './beings.ts';
import { RANGER, type Gifts } from './gifts.ts';
import type { Hero } from './hero.ts';
import { aside, Both, HEARD, Press, Reply, type Apart } from './press.ts';
import { toWorld } from './train.ts';

/** Что руки умеют с вещью; пока их новой сборки нет, кнопка работает и без жеста. */
interface Gifted { hero?(who: number): void; ability?(who: number, kind: number): boolean | void; answer?(on: boolean): void; deny?(): void }
/** Бит Self.effects: правила сейчас вещей не дают (server/internal/rules/hero.go, fxQuiet). Кнопка уходит, пока он стоит; у лежащего её тоже нет, на это бита не ставят. */ export const QUIET = 128;
const HINTS = ['hint.ability_first', 'hint.ability_pair'];
const DOWN = 2, MEDIC = 3, KEY = 5, REACH = heroes.heroes[MEDIC - 1]!.radius;

export class Ability {
  readonly press = new Press(); readonly reply = new Reply(heroes.comboWindow, heroes.comboRadius); readonly both = new Both();
  private readonly pad: AbilityPad = { who: 0, part: 1, wait: 0, answer: 0, seat: 0, duo: 0, mate: 0, left: 0, ready: 0, denied: 0, almost: 0, closer: false, side: 0 }; private readonly apart: Apart = { far: 1e9, aboard: false };
  private readonly heard = { who: 0, cool: 0, coolMax: 0, free: false }; private mate = 0; private ready = 0; private asks = false; private off = 0; private open = false; private chapter = 0;
  constructor(private readonly net: Net, private readonly ui: Ui, private readonly audio: Audio, private readonly hero: Hero, private readonly hands: Gifted, private readonly beings: Beings, private readonly gifts: Gifts) {}

  private tapped = false; /** Нажать без кнопки: песочница и снимки. */ tap(): void { this.tapped = true; }
  /** После beings.update: место второго уже нынешнее. */
  update(dt: number, it: Intents): void {
    const s = this.net.state, me = s.entities.get(s.me), h = this.heard, p = this.press, pad = this.pad; let mine = 0, other = 0;
    for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id === s.me) mine = m.who; else if (m.online) other = m.who; }
    if (mine !== h.who || other !== this.mate) { h.who = mine; this.mate = other; this.hands.hero?.(mine); this.audio.hero?.(mine, other); }
    const friend = this.beings.mate, down = !me || (me.state & DOWN) !== 0, quiet = (s.self.effects & QUIET) !== 0; h.cool = s.self.cool; h.coolMax = s.self.coolMax; h.free = s.link === 'open' && !down && !quiet && !s.led && !s.world.paused;
    if (it.ability || this.tapped) { this.tapped = false; this.push(friend?.e, me); }
    p.update(dt, h); if (p.ready !== this.ready) { this.ready = p.ready; this.audio.cool?.(); }
    // Связь моргнула — вещи идут по своим часам дальше: жест не повторяем, бинт и луч остаются, сколько им положено. Новая глава начинает заново.
    if (s.chapter !== this.chapter) { this.chapter = s.chapter; this.gifts.forget(); this.both.stop(); }
    // Связка у обоих: пока Fx стоит, кнопка показывает её вместо отката, а конец слышно.
    if (!s.world.paused) { const over = this.both.update(dt, me?.fx ?? 0); if (over) this.audio.done?.(over); }
    // Окна нет ни у лежащего, ни без связи: сервер его тоже закрыл.
    if (s.link !== 'open' || down || quiet || !friend || !other || (friend.e.state & DOWN) !== 0) this.reply.shut(); else if (!s.world.paused) this.reply.update(dt);
    // Окно закрылось без ответа: слова про него уходят. «Станьте рядом» приходит раз за игру: не успела показаться — пусть дождётся.
    const open = this.reply.from > 0; if (this.open && !open) { this.ui.hush?.(HINTS[0]!); this.ui.hush?.(HINTS[1]!, true); } this.open = open;
    const a = this.apart; a.far = friend ? Math.hypot(friend.x - this.hero.at.x, friend.y - this.hero.at.y, friend.z - this.hero.at.z) : 1e9; a.aboard = !!friend && this.hero.frame > 0 && friend.e.frame > 0;
    const asks = h.free && this.reply.calls(a, p.part >= 1); if (asks !== this.asks) { this.asks = asks; this.hands.answer?.(asks); this.audio.answer?.(asks ? mine : 0); }
    // Ответить нельзя или он за спиной: первая же чужая вещь должна что-то показать, иначе о связке не догадаться.
    const waits = h.free && !!friend && this.reply.from > 0 && (a.aboard || a.far <= HEARD); this.off = waits ? aside(this.hero.wyaw, friend.x - this.hero.at.x, friend.z - this.hero.at.z, this.off) : 0;
    pad.almost = h.free && this.reply.almost(a, p.part >= 1) ? this.reply.from : 0; pad.closer = pad.almost > 0 && p.part >= 1; pad.side = this.off * this.reply.from;
    pad.who = quiet || down ? 0 : mine; pad.part = p.part; pad.wait = p.part < 1 ? Math.ceil(h.cool / 10) : 0; pad.answer = asks ? this.reply.part : 0; pad.seat = friend?.e.type === 1 ? 1 : 0; pad.duo = this.both.n; pad.mate = other; pad.left = this.both.part; pad.ready = p.ready; pad.denied = p.denied; this.ui.ability?.(pad); if (!s.world.paused) this.gifts.update(dt);
  }
  private push(friend: NetEntity | undefined, me: NetEntity | undefined): void {
    const h = this.heard, p = this.press, was = p.denied;
    if (p.push(h)) { this.gifts.start(0, h.who); this.net.act({ do: Do.ability }); this.hands.ability?.(h.who, this.kind(friend, me)); this.audio.ability?.(h.who, true, null, this.hero.frame > 0); }
    else if (p.denied !== was) { this.audio.deny?.(); this.ui.toast('fail.ability_cool'); }
  }
  /** Второй вариант жеста: Марта тянется к другу, Орися на земле бьёт ключом о кольцо. Кому бинт, решит сервер по тому же правилу. */
  private kind(friend: NetEntity | undefined, me: NetEntity | undefined): number {
    const who = this.heard.who; if (who === KEY) return this.hero.frame ? 0 : 1; if (who !== MEDIC || !friend || !me || (friend.state & DOWN) !== 0) return 0;
    return Math.hypot(friend.wx - me.wx, friend.wy - me.wy, friend.wz - me.wz) <= REACH && friend.hp <= me.hp ? 1 : 0;
  }
  event(e: Event): void {
    const s = this.net.state;
    if (e.what === What.fail && e.key.startsWith('fail.ability_')) { this.press.refuse(); this.gifts.cancel(); this.hands.deny?.(); return; }
    if (e.what !== What.ability && e.what !== What.combo) return; const at = this.at(e);
    if (e.key === 'held') { const what = e.what === What.combo ? 12 : e.n, id = e.dst || e.src; this.audio.held?.(what, at); this.gifts.held(what, id === s.me ? 0 : id === this.beings.mate?.id ? 1 : -1, e.frame, at); return; }
    if (e.key === 'burst' || e.key === 'echo') { const hot = e.key === 'burst'; if (hot) this.audio.burst?.(at); else this.audio.echo?.(at); if (at) this.gifts.far(hot, at); return; } if (e.key) return;
    if (e.what === What.combo) { const n = e.n || pairOf(this.heard.who, this.mate), low = this.heard.who < this.mate ? 0 : 1, a = this.spot(e.src), b = this.spot(e.dst), first = (e.src === s.me) === (low === 0); // a — тот из пары, чей номер меньше
      this.reply.shut(); for (const k of HINTS) this.ui.hush?.(k); this.gifts.answer(n, low, low ? 0 : 1); this.both.start(n, heroes.pairs[n - 1]?.duration ?? 0); this.audio.combo?.(n, { a: first ? a : b, b: first ? b : a, at }); return; }
    if (e.n === RANGER) this.gifts.whistle(e.frame, e.at.x, e.frame || e.has & EventHas.y ? e.y : this.ground(e.at.x, e.at.z), e.at.z);
    if (e.src === s.me) return; // свой жест и звук были в миг нажатия
    this.audio.ability?.(e.n, false, at, e.frame > 0); (this.beings as { gesture?(e: Event): void }).gesture?.(e); this.gifts.start(1, e.n); this.reply.hear(e.n, s.ping / 1000);
  }
  /** Репетиция (cast.ts): всё, что вещи покажут в мире, видеокарта видит до первого кадра. Возвращает, что доделать, когда модели приехали: вещи, которые надо подержать у глаз. */
  stage(to: Group): () => Object3D[] { return this.gifts.stage(to); }
  private spot(id: number): { x: number; y: number; z: number } | null { const v = this.beings.map.get(id); return v ? { x: v.x, y: v.y + 1.1, z: v.z } : id === this.net.state.me ? { x: this.hero.at.x, y: this.hero.at.y + 1.1, z: this.hero.at.z } : null; }
  /** Где это случилось. Старая точка манка едет вместе с вагоном, поэтому место приходит в его осях. */
  private at(e: Event): { x: number; y: number; z: number } | null {
    if (e.key === 'burst' || e.key === 'echo') { const s = this.net.state, p = s.frames[e.frame], o = { x: e.at.x, y: e.y, z: e.at.z }; if (e.frame && p) toWorld(p, e.at.x, e.y, e.at.z, o); else if (!(e.has & EventHas.y)) o.y = this.ground(o.x, o.z); o.y += 1.1; return o; }
    return this.spot(e.key ? e.dst || e.src : e.src);
  }
  /** Высота земли: мир сменяется главой, поэтому спрашиваем игру. */ ground: (x: number, z: number) => number = () => 0;
}
