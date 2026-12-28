/** Кого из шестерых видно на этом экране. Себя игрок не видит, поэтому грузим одного второго; в главе с двойником — обоих и двойника каждого: им она и притворяется.
 *  Скачиваем, как только оба взяли; видеокарте показываем, когда выбор окончен. Новый человек выходит уже прогретым, до того остаётся прежний, ушедшего снимаем с видеокарты. */
import { Group, type Texture } from 'three';
import { assetsOf, type Asset } from '../art/keep.ts';
import type { Engine } from '../engine/types.ts';
import type { Mate } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import type { Art, Jacket, Look, PartnerView } from './art.ts';

export interface Guise { jacket: Jacket; look: Look }
export const suit = (g: Guise): string => `${g.jacket}-${g.look}`;
/** Столько секунд идёт игра, а персонажа у кого-то нет — значит, и не будет: прежняя фигура из билета. */
const NOBODY = 3;
/** Дольше этого вход из-за людей не держим, с. */
const HOLD = 20;
/** Кадр или, если страница спрятана, пятая часть секунды. */
const frame = (): Promise<void> => new Promise((ok) => { const t = setTimeout(ok, 200); requestAnimationFrame(() => { clearTimeout(t); ok(); }); });

export class People {
  /** Прогретые: вид и готовые фигуры, которые ждут выхода. */
  readonly spare = new Map<string, PartnerView[]>();
  private double = false; private plain = false; private bare = 0; private sig = ''; private ok = ''; private held = 0; private first = true; private open = false; private lift: () => void = () => undefined; private readonly stage = new Promise<void>((r) => { this.lift = r; }); private turn: Promise<void> = Promise.resolve(); private ready = new Set<string>(); private readonly off: () => void;
  /** changed — вышли новые: переодеть тех, кто на сцене. */
  private readonly engine: Engine; private readonly net: Net; private readonly art: Art; private readonly changed: () => void;
  constructor(engine: Engine, net: Net, art: Art, changed: () => void) { this.engine = engine; this.net = net; this.art = art; this.changed = changed; this.off = net.on('mates', () => { this.look(); this.changed(); }); this.look(); }
  dispose(): void { this.off(); this.sig = '-'; for (const l of this.spare.values()) for (const v of l) v.dispose(); this.spare.clear(); }

  /** Как выглядит человек. null — ещё выбирает. */
  static of(m: Mate, plain: boolean): Guise | null { const jacket = m.hero === 1 ? 'navy' : 'mustard'; return m.who ? (m.eye ? null : { jacket, look: m.who }) : plain ? { jacket, look: m.fig ? 'f' : 'm' } : null; }
  /** Во что одет сейчас: только то, что видеокарта уже видела. hero — место 0 или 1. */
  worn(hero: number, sham = false): { key: string; view: () => PartnerView } | null {
    const m = this.net.state.mates.find((q) => q.hero === hero), g = m && People.of(m, this.plain); if (!g) return null; const key = `${sham ? 'mavka-' : ''}${suit(g)}`;
    return this.ready.has(key) ? { key, view: () => this.spare.get(key)?.pop() ?? this.make(g, sham) } : null;
  }
  back(key: string, v: PartnerView): void { if (!this.ready.has(key)) { v.dispose(); return; } const l = this.spare.get(key); if (l) l.push(v); else this.spare.set(key, [v]); }
  private make(g: Guise, sham: boolean): PartnerView { return (sham ? this.art.createMavka?.(g.jacket, g.look) : undefined) ?? this.art.createPartner(g.jacket, g.look); }

  /** Первый вход: выбор не окончен или люди ещё едут. Мир за экраном загрузки. */
  get busy(): boolean { return this.first; }
  /** Глава сменилась: ходит ли в ней двойник. */
  scene(double: boolean): void { this.double = double; this.look(); }
  /** Репетиция прошла, кадр собран: теперь можно показывать людей. Ждёт тех, кто уже выбран. */
  async go(): Promise<void> { this.open = true; this.lift(); await this.turn; this.settle(); }
  update(dt: number): void {
    const s = this.net.state; let none = false; for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.online && !m.who) none = true; }
    if (s.link !== 'open' || !none || s.world.paused) this.bare = 0; else if (!this.plain && (this.bare += dt) > NOBODY) { this.plain = true; this.look(); } if (!none && this.plain) this.plain = false;
    if (this.first && this.open && s.link === 'open') { this.settle(); const me = s.mates.find((m) => m.id === s.me); if (this.first && me?.who && !me.eye && (this.held += dt) > HOLD) { console.warn('люди: не дождался моделей, вхожу без них'); this.first = false; } }
  }
  private settle(): void { const s = this.net.state, me = s.mates.find((m) => m.id === s.me); if (this.first && this.open && me && People.of(me, this.plain) && this.sig === this.ok && !s.mates.some((m) => m.online && !People.of(m, this.plain))) this.first = false; }

  private look(): void {
    const s = this.net.state, list: Guise[] = [], keys: string[] = []; let early = true;
    for (const m of s.mates) {
      if (m.id === s.me && !this.double) continue; const g = People.of(m, this.plain);
      if (g) { list.push(g); keys.push(suit(g)); } else if (!m.online) continue; else if (m.who) { early = false; list.push({ jacket: m.hero === 1 ? 'navy' : 'mustard', look: m.who }); } else return; // ещё думает: всё остаётся, как есть
    }
    if (!early) { if (s.mates.every((m) => m.who || !m.online)) void this.art.loadPeople?.(list, this.double).catch(() => undefined); return; } // оба взяли, но могут передумать: пока только качаем
    if (!s.mates.length) return; const sig = `${keys.join()}${this.double}`; if (sig === this.sig) return; this.sig = sig;
    this.turn = this.turn.then(() => this.bring(list, this.double, sig)).catch((e: unknown) => { console.error('люди: не вышли', e); });
  }
  private async bring(list: Guise[], double: boolean, sig: string): Promise<void> {
    if (sig !== this.sig) return; await this.stage; await this.art.loadPeople?.(list, double); if (sig !== this.sig) return;
    const to = new Group(), fresh: [string, PartnerView][] = [], ready = new Set<string>(), add = (key: string, g: Guise, sham: boolean): void => { ready.add(key); if (this.ready.has(key)) return; const v = this.make(g, sham); fresh.push([key, v]); to.add(v.root); };
    // Себя не видно и в главе с двойником: видно ту, что в твоём облике.
    const me = this.net.state.mates.find((m) => m.id === this.net.state.me), own = me && People.of(me, this.plain); for (const g of list) { if (!own || suit(g) !== suit(own)) add(suit(g), g, false); if (double) add(`mavka-${suit(g)}`, g, true); }
    if (fresh.length) {
      await new Promise((ok) => setTimeout(ok)); // модели уже здесь, но на кости встают следующим шагом
      if (!this.first) { const a = new Set<Asset>(); assetsOf(to, a); for (const t of a) if ((t as Texture).isTexture) { this.engine.renderer.initTexture(t as Texture); await frame(); } } // игра идёт: по картинке за кадр
      await this.engine.warm(to); for (const [, v] of fresh) v.root.removeFromParent();
    }
    if (sig !== this.sig) { for (const [, v] of fresh) v.dispose(); return; }
    for (const [k, v] of fresh) this.spare.set(k, [v]); this.ready = ready; this.ok = sig; this.changed();
    for (const [k, l] of this.spare) if (!ready.has(k)) { for (const v of l) v.dispose(); this.spare.delete(k); }
    this.art.rest?.([], []); this.settle();
  }
}
