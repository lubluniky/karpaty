/** События сервера → искры, звук, тряска, слова. Свои касания уже отыграны в touch(), здесь чужие и итоги. */
import { Vector3 } from 'three';
import { Anim, EventHas, Kind, What, type Event } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Ui } from '../ui/types.ts';
import { AHEAD, side } from '../ui/side.ts';
import type { World } from '../world/types.ts';
import type { Touch } from './action.ts';
import type { Art, Audio } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import { TREES, type Sound } from './sound.ts';
import type { Rolling } from './trainview.ts';
import voice from '@data/voice.json';

/** Кто говорит строку: voice.json. Нет там — строка без голоса. */
const WHO: Record<string, string> = {}; for (const l of voice.lines as readonly { id: string; who: string }[]) WHO[l.id] = l.who;
export class Feedback {
  world: World | null = null; /** Поезд тронулся (1) или встал (меньше нуля). */ onJerk: ((k: number) => void) | null = null; private worked = -1e9; onPicked: ((item: string) => void) | null = null; onFail: ((key: string) => void) | null = null; private readonly p = new Vector3(); private readonly d = new Vector3();
  constructor(private readonly net: Net, private readonly ui: Ui, private readonly art: Art, private readonly audio: Audio, private readonly beings: Beings, private readonly eyes: Eyes, private readonly hero: Hero, private readonly roll: Rolling, private readonly sound: Sound) {}
  private at(v: Seen | null | undefined, e: Event, up: number): Vector3 {
    const born = v && !v.age && v.e.frame ? this.roll.groups[v.e.frame] : undefined; if (v && born) return this.p.set(v.e.x, v.e.y + (v.kind === Kind.build ? 0 : up), v.e.z).applyMatrix4(born.matrix); // появился этим же снимком: место в мире ему ещё не посчитали
    if (v && (v.x || v.z)) return this.p.set(v.x + v.sx, v.y + (v.kind === Kind.build ? 0 : up), v.z + v.sz);
    const g = e.frame ? this.roll.groups[e.frame] : undefined; this.p.set(e.at.x, e.y + up, e.at.z);
    if (g) this.p.applyMatrix4(g.matrix); else if (!(e.has & EventHas.y)) this.p.y += this.world?.height(e.at.x, e.at.z) ?? 0; return this.p;
  }
  private away(from: Seen | null, to: Vector3): Vector3 { if (from) this.d.set(to.x - from.x, 0.3, to.z - from.z).normalize(); else this.d.set(0, 1, 0); return this.d; }
  /** Тень у края экрана со стороны src. Кого видно перед собой, о том предупреждать незачем. */
  private from(src: Seen | null, power: number, seconds: number, tail = 0): void {
    if (!src) return; const h = this.hero, at = () => (this.beings.map.get(src.id) === src ? side(h.wyaw, src.x - h.at.x, src.z - h.at.z) : 0);
    if (tail || Math.abs(at()) > AHEAD) this.ui.strike(src.id, at, power, seconds, tail);
  }
  private shake(p: Vector3, power: number): void { const d = p.distanceTo(this.eyes.pos); if (d < 22) this.eyes.shake(power * (1 - d / 22)); }

  /** Щепа летит из зарубки, а не оттуда, куда смотрят: у ели она в метре от земли. */
  private bite(i: number, p: Vector3): Vector3 { const w = this.world; if (w && i >= 0 && TREES.has(w.objectType(i))) { w.objectPos(i, p); p.y += 1; } return p; }
  /** Ель пошла вниз: через полторы секунды земля вздрагивает, из-под кроны катится сырой клуб. */
  felled(i: number): void {
    const w = this.world, to = new Vector3(), at = new Vector3(), len = w?.fall?.(i, to) ?? 0; if (!w || !len) return;
    this.sound.after(1.5, () => { w.objectPos(i, at); this.d.set(0, 1, 0); for (const [k, side] of [[0, 1.1], [0.01, -1.2], [0.14, 2.6], [0.2, -2.6], [0.5, 0.5]] as const) { this.p.set(at.x + to.x * len * k + to.z * side, at.y + to.y * len * k + 0.25, at.z + to.z * len * k - to.x * side); const back = k < 0.05 ? 0.9 : 0; this.d.set(to.z * side * 0.4 - to.x * back, 0.45, -to.x * side * 0.4 - to.z * back); // у пня волна катится из-под кроны на рубящего
      this.art.fx.burst('thud', this.p, this.d); if (k < 0.05) this.shake(this.p, 0.75); } });
  }
  touch(t: Touch): void {
    if (t.obj >= 0) this.worked = performance.now();
    const fx = this.art.fx, a = this.audio;
    switch (t.deed) {
      case 'chop': case 'pry': this.world?.hit(t.obj, t.dir.x, t.dir.z); this.d.copy(t.dir).multiplyScalar(-1); this.d.y += 0.4; fx.burst('chips', this.bite(t.obj, this.p.copy(t.pos)), this.d); a.play(t.deed, t.pos); this.eyes.shake(0.16); this.onStruck?.(); break;
      case 'gather': case 'pick': a.play(t.seen?.name.startsWith('ticket') ? 'ticket' : 'pick', t.pos); break;
      case 'stoke': fx.burst('sparks', t.pos); a.play('stoke', t.pos); break;
      case 'throttle': case 'brake': case 'door': case 'whistle': case 'radio': a.play(t.deed, t.pos); break;
      default: break;
    }
  }
  /** Кто ударил последним: упавший смотрит на него. */
  striker = 0;
  /** Свой удар пришёлся: рука вздрагивает. */ onStruck: (() => void) | null = null;
  event(e: Event): void {
    // Событие одно на все кадры, сеть пишет в него только пришедшее. Чего в этом нет, осталось от прошлого: стираем.
    const has = e.has; if (!(has & EventHas.src)) e.src = 0; if (!(has & EventHas.dst)) e.dst = 0; if (!(has & EventHas.type)) e.type = 0; if (!(has & EventHas.n)) e.n = 0; if (!(has & EventHas.key)) e.key = ''; if (!(has & EventHas.frame)) e.frame = 0; if (!(has & EventHas.y)) e.y = 0;
    const s = this.net.state, own = e.src !== 0 && e.src === s.me, src = this.beings.map.get(e.src) ?? null, dst = this.beings.map.get(e.dst) ?? null, fx = this.art.fx, a = this.audio;
    switch (e.what) {
      case What.hit: {
        const p = this.at(dst, e, 1.1);
        if (e.dst === s.me) { if (e.src) this.striker = e.src; this.ui.hurt(Math.min(1, 0.3 + e.n / 40)); this.from(src, 1, 0.7, 3.5); this.eyes.shake(0.35 + Math.min(0.3, e.n / 80)); a.play('hurt'); if (!this.hero.busy) this.hero.play(Anim.hit, 0.25, 0.6); }
        else if (dst?.name === 'window' || dst?.name === 'shutter' || dst?.name === 'door') { const glass = dst.name === 'window' && (dst.e.state & 8) === 0; fx.burst(glass ? 'glass' : 'chips', p, this.away(src, p)); a.play(glass ? (e.n < 8 ? 'window_knock' : 'glass_hit') : 'wood_hit', p); this.shake(p, 0.12); }
        else { fx.burst('dust', p, this.away(src, p)); a.play('hit', p); if (dst) dst.stop = 0.06; if (own) { this.eyes.shake(0.24); this.onStruck?.(); } }
        break;
      }
      case What.miss: if (!own) a.play('swing', this.at(src, e, 1.2)); break;
      case What.die: { const p = this.at(dst, e, 0.9); fx.burst('fade', p); a.play('passenger_die', p); break; }
      case What.chop: case What.pry: if (dst?.name === 'fallen_tree') this.sound.saw(this.at(dst, e, 0.6)); else if (!own) {
        const p = this.at(null, e, 1), i = this.world?.nearestObject(e.at.x, e.at.z, 0.6) ?? -1; this.away(src, p); if (i >= 0) this.world?.hit(i, this.d.x, this.d.z);
        this.d.x *= -1; this.d.z *= -1; fx.burst('chips', this.bite(i, p), this.d); a.play('chop', p);
      } break;
      case What.pick: if (own) { const n = s.items[e.type]; if (n) this.onPicked?.(n); if (n && e.n > 0) this.ui.toast(`item.${n}`, e.n); } else a.play('pick', this.at(src, e, 1)); break;
      case What.craft: a.play('craft', this.at(src, e, 1)); if (own) { const n = s.items[e.type]; if (n) this.ui.toast(`item.${n}`, Math.max(1, e.n)); } break;
      case What.build: { const p = this.at(dst, e, 0.3); fx.burst('dust', p); a.play('build', p); this.shake(p, 0.1); break; }
      case What.broke: { const p = this.at(dst, e, 0.5), glass = dst?.name === 'window'; fx.burst(glass ? 'window' : 'chips', p); a.play(glass ? 'glass_break' : dst?.name === 'fallen_tree' ? 'trunk' : 'wood_break', p); this.shake(p, 0.35); break; }
      case What.stoke: if (!own) { const p = this.at(dst, e, 0); fx.burst('sparks', p); a.play('stoke', p); } break;
      case What.door: a.play('door', this.at(dst, e, 1)); break;
      case What.steam: a.play('steam', this.at(dst, e, 0)); break;
      case What.whistle: { const p = this.at(dst ?? src, e, 0); a.play('whistle', p); this.roll.blow(); this.shake(p, 0.2); break; }
      case What.bang: { // стекло, доски, дверь и крыша отвечают по-разному; первый удар в целое стекло ещё вежливый
        const v = dst ?? src, p = this.at(v, e, 1), n = v?.name; if (n === 'handbrake') { const q = p.clone(); this.sound.knock(q, () => this.shake(q, 0.22)); break; }
        a.play(e.key === 'roof' ? 'roof_palm' : n === 'window' ? (v!.e.state & 4 ? 'wood_hit' : v!.e.hp >= v!.e.hpMax * 0.6 ? 'window_knock' : 'glass_hit') : n === 'shutter' ? 'wood_hit' : 'bang', p); this.shake(p, 0.22); break;
      }
      case What.climb: a.play('climb', this.at(src, e, 1)); break;
      case What.fall: a.play(e.key === 'suitcase' ? 'suitcase' : 'fall', this.at(dst ?? src, e, 0.3)); break;
      case What.click: a.play('click', this.at(src, e, 1.2)); break;
      case What.flicker: a.play('flicker', this.at(dst, e, 0)); break;
      case What.depart: a.play('depart'); this.onJerk?.(1); break;
      case What.arrive: a.play('arrive'); this.onJerk?.(-0.55); break;
      case What.eat: a.play('eat', this.at(src, e, 1.5)); break;
      case What.heal: if (own || e.dst === s.me) a.play('heal'); break;
      case What.down: { const v = dst ?? src; a.play('down', this.at(v, e, 0.6)); if (v?.id === s.me) { this.eyes.shake(0.7); this.ui.toast('msg.down'); } break; }
      case What.revive: a.play('revive', this.at(dst ?? src, e, 0.8)); break;
      case What.scream: case What.whisper: { const p = this.at(src, e, 1.6); a.play(e.what === What.scream ? 'scream' : (e.has & 32 && e.key) || 'whisper', p); if (e.what === What.scream) this.shake(p, 0.3); if (e.dst === s.me) this.from(src, e.what === What.scream ? 0.9 : 0.75, e.what === What.scream ? 1 : 1.6); if (e.has & 32 && e.key) /* без ключа в e.key остаётся прошлый */ this.ui.say(WHO[e.key] ?? 'passenger', e.key, e.n / 10 || undefined); break; }
      case What.say: case What.radio: if (e.key.startsWith('hear.')) { const k = e.key, n = e.n / 10 || undefined; this.sound.hear(k, () => this.ui.say('', k, n)); break; }
        if (WHO[e.key] === 'voice') this.sound.alone(e.n / 10 || 3);
        if (e.key) { this.ui.say(WHO[e.key] ?? (e.what === What.radio ? 'vira' : ''), e.key, e.n / 10 || undefined); if (WHO[e.key]) { if (e.what === What.radio && WHO[e.key] !== 'voice') a.play('radio', src ? this.at(src, e, 0) : undefined); const p = src ? this.at(src, e, 0) : undefined; a.play(e.key, p); this.sound.said(e.key, p, e.n / 10 || undefined); } } break;
      case What.toast: if (e.key) this.ui.toast(e.key, e.n || undefined); break;
      case What.fail: if (e.key === 'fail.busy' || e.key === 'busy' || (e.key === 'fail.gone' && performance.now() - this.worked < 1500)) break; // последний удар долетает, когда ель уже упала
        if (e.key) { const k = e.key.includes('.') ? e.key : `fail.${e.key}`; this.ui.toast(k); this.onFail?.(k); } a.play('fail'); break;
      case What.sound: if (e.key === 'water' && own) this.ui.toast('msg.water'); /* звук один, а стрелка в рубке: скажем словом */ if (e.key) { const p = e.has & 8 ? this.at(null, e, 1) : undefined; if (!this.sound.own(e.key, p)) a.play(e.key, p); } break;
      case What.quest: a.play('quest'); break;
      case What.chapter: if (e.n) this.ui.toast(`chapter.${e.n}`); break;
      case What.trap: { const p = this.at(dst ?? src, e, 0.2); fx.burst('sparks', p); a.play('trap', p); break; }
      case What.shake: this.eyes.shake(Math.min(1, (e.n || 40) / 100)); break;
      case What.gift: if (e.dst === s.me) { const n = s.items[e.type]; if (n) this.ui.toast(`item.${n}`, Math.max(1, e.n)); a.play('pick'); } break;
      default: break;
    }
  }
}
