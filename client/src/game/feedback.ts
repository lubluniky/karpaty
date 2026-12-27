/** События сервера → искры, звук, тряска, слова. Свои касания уже отыграны в touch(), здесь чужие и итоги. */
import { Vector3 } from 'three';
import { Anim, Kind, What, type Event } from '../net/proto.gen.ts';
import type { Ui } from '../ui/types.ts';
import type { World } from '../world/types.ts';
import type { Touch } from './action.ts';
import type { Art, Audio } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import type { Hero } from './hero.ts';
import type { Net2 } from './net.ts';
import type { Rolling } from './trainview.ts';

export class Feedback {
  world: World | null = null; private readonly p = new Vector3(); private readonly d = new Vector3();
  constructor(private readonly net: Net2, private readonly ui: Ui, private readonly art: Art, private readonly audio: Audio, private readonly beings: Beings, private readonly eyes: Eyes, private readonly hero: Hero, private readonly roll: Rolling) {}
  private at(v: Seen | null | undefined, e: Event & { frame?: number; y?: number }, up: number): Vector3 {
    if (v && (v.x || v.z)) return this.p.set(v.x, v.y + (v.kind === Kind.build ? 0 : up), v.z);
    const g = e.frame ? this.roll.groups[e.frame] : undefined; this.p.set(e.at.x, (e.y ?? 0) + up, e.at.z);
    if (g) this.p.applyMatrix4(g.matrixWorld); else this.p.y += this.world?.height(e.at.x, e.at.z) ?? 0; return this.p;
  }
  private away(from: Seen | null, to: Vector3): Vector3 { if (from) this.d.set(to.x - from.x, 0.3, to.z - from.z).normalize(); else this.d.set(0, 1, 0); return this.d; }
  private shake(p: Vector3, power: number): void { const d = p.distanceTo(this.eyes.pos); if (d < 22) this.eyes.shake(power * (1 - d / 22)); }

  touch(t: Touch): void {
    const fx = this.art.fx, a = this.audio;
    switch (t.deed) {
      case 'chop': case 'pry': this.world?.hit(t.obj, t.dir.x, t.dir.z); this.d.copy(t.dir).multiplyScalar(-1); this.d.y += 0.4; fx.burst('chips', t.pos, this.d); a.play(t.deed, t.pos); this.eyes.shake(0.16); break;
      case 'gather': case 'pick': a.play('pick', t.pos); break;
      case 'stoke': fx.burst('sparks', t.pos); a.play('stoke', t.pos); break;
      case 'throttle': case 'brake': case 'door': case 'whistle': case 'radio': a.play(t.deed, t.pos); break;
      default: break;
    }
  }
  event(e: Event): void {
    const s = this.net.state, own = e.src !== 0 && e.src === s.me, src = this.beings.map.get(e.src) ?? null, dst = this.beings.map.get(e.dst) ?? null, fx = this.art.fx, a = this.audio;
    switch (e.what) {
      case What.hit: {
        const p = this.at(dst, e, 1.1);
        if (e.dst === s.me) { this.ui.hurt(Math.min(1, 0.3 + e.n / 40)); this.eyes.shake(0.35 + Math.min(0.3, e.n / 80)); a.play('hurt'); if (!this.hero.busy) this.hero.play(Anim.hit, 0.25, 0.6); }
        else if (dst?.name === 'window' || dst?.name === 'shutter' || dst?.name === 'door') { const glass = dst.name === 'window' && (dst.e.state & 8) === 0; fx.burst(glass ? 'glass' : 'chips', p, this.away(src, p)); a.play(glass ? 'glass_hit' : 'wood_hit', p); this.shake(p, 0.12); }
        else { fx.burst('dust', p, this.away(src, p)); a.play('hit', p); if (dst) dst.stop = 0.06; if (own) this.eyes.shake(0.24); }
        break;
      }
      case What.miss: if (!own) a.play('swing', this.at(src, e, 1.2)); break;
      case What.die: { const p = this.at(dst, e, 0.9); fx.burst('fade', p); a.play('passenger_die', p); break; }
      case What.chop: case What.mine: if (!own) {
        const p = this.at(null, e, 1), i = this.world?.nearestObject(e.at.x, e.at.z, 0.6) ?? -1; this.away(src, p); if (i >= 0) this.world?.hit(i, this.d.x, this.d.z);
        this.d.x *= -1; this.d.z *= -1; fx.burst('chips', p, this.d); a.play('chop', p);
      } break;
      case What.pick: if (own) { const n = s.items[e.type]; if (n && e.n > 0) this.ui.toast(`item.${n}`, e.n); } else a.play('pick', this.at(src, e, 1)); break;
      case What.craft: a.play('craft', this.at(src, e, 1)); if (own) { const n = s.items[e.type]; if (n) this.ui.toast(`item.${n}`, Math.max(1, e.n)); } break;
      case What.build: { const p = this.at(dst, e, 0.3); fx.burst('dust', p); a.play('build', p); this.shake(p, 0.1); break; }
      case What.broke: { const p = this.at(dst, e, 0.5), glass = dst?.name === 'window'; fx.burst(glass ? 'glass' : 'chips', p); a.play(glass ? 'glass_break' : 'wood_break', p); this.shake(p, 0.35); break; }
      case What.feed: if (!own) { const p = this.at(dst, e, 0); fx.burst('sparks', p); a.play('stoke', p); } break;
      case What.ignite: case What.douse: a.play(e.what === What.ignite ? 'ignite' : 'douse', this.at(dst, e, 0)); break;
      case What.eat: a.play('eat', this.at(src, e, 1.5)); break;
      case What.heal: if (own || e.dst === s.me) a.play('heal'); break;
      case What.down: { const v = dst ?? src; a.play('down', this.at(v, e, 0.6)); if (v?.id === s.me) { this.eyes.shake(0.7); this.ui.toast('msg.down'); } break; }
      case What.revive: a.play('revive', this.at(dst ?? src, e, 0.8)); break;
      case What.roar: case What.howl: case What.whisper: { const n = e.what === What.roar ? 'roar' : e.what === What.howl ? 'howl' : 'whisper', p = this.at(src, e, 1.6); a.play(n, p); if (e.what === What.roar) this.shake(p, 0.4); break; }
      case What.say: if (e.key) { this.ui.say(src?.name || 'vira', e.key); a.play(e.key, src ? this.at(src, e, 0) : undefined); } break;
      case What.toast: if (e.key) this.ui.toast(e.key, e.n || undefined); break;
      case What.fail: if (e.key) this.ui.toast(e.key.includes('.') ? e.key : `fail.${e.key}`); a.play('fail'); break;
      case What.sound: if (e.key) a.play(e.key, e.has & 8 ? this.at(null, e, 1) : undefined); break;
      case What.quest: a.play('quest'); break;
      case What.wave: a.play('alarm'); break;
      case What.lightning: a.play('thunder'); break;
      case What.splash: { const p = this.at(src, e, 0.1); fx.burst('splash', p); a.play('splash', p); break; }
      case What.trap: { const p = this.at(dst ?? src, e, 0.2); fx.burst('sparks', p); a.play('trap', p); break; }
      case What.shake: this.eyes.shake(Math.min(1, (e.n || 40) / 100)); break;
      case What.gift: if (e.dst === s.me) { const n = s.items[e.type]; if (n) this.ui.toast(`item.${n}`, Math.max(1, e.n)); a.play('pick'); } break;
      default: break;
    }
  }
}
