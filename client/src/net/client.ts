/** Связь с хостом: вход, снимки, сглаживание, возвращение после обрыва. Договор: types.ts. */
import { again } from './again.ts';
import { R, W } from './codec.ts';
import * as P from './proto.gen.ts';
import { carPose, newPose, toLocal, toWorld } from './rail.ts';
import type { Car, Pose } from './rail.ts';
import { Clock, Glide, Rolling, TAU, Track } from './smooth.ts';
import type { Spot } from './smooth.ts';
import type { Action, Net, NetEntity, ReplicatedState } from './types.ts';

interface Ent extends NetEntity {
  track: Track;
  /** Точное место по последнему снимку, в шагах протокола: разницы целые, ошибка не копится. */
  qx: number; qy: number; qz: number; qa: number; qp: number;
  raw: number; stale: boolean; moved: boolean; px: number; pz: number;
  /** Место по точкам, без догонялки. */
  rx: number; ry: number; rz: number;
  /** Скачок после пробки: на столько показанное место ещё не догнало настоящее. */
  ox: number; oy: number; oz: number;
}
type Listener = (...a: never[]) => void;

const KEY = 'karpaty.token';
const store = {
  get(hero: number): string { try { return localStorage.getItem(KEY + hero) ?? ''; } catch { return ''; } },
  set(hero: number, v: string): void { try { localStorage.setItem(KEY + hero, v); } catch { /* частное окно */ } },
  /** Сел не туда, куда просился: билет (ui/start.ts, ui/resume.ts) должен помнить новое место, иначе после обновления страница попросится на чужое. */
  sit(hero: number): void { try { const v = localStorage.getItem('kin.me'), me = v && JSON.parse(v) as { hero?: number }; if (me && me.hero !== hero) localStorage.setItem('kin.me', JSON.stringify({ ...me, hero })); } catch { /* частное окно */ } },
};

/** Сборка этой страницы: ставит tools/pack.mjs, в разработке пусто. */
const BUILD = typeof document === 'undefined' ? '' : document.querySelector<HTMLMetaElement>('meta[name=build]')?.content ?? '';
/** На хосте другая сборка: взять новую страницу. Один раз из каждой старой, иначе при застрявшем кэше выйдет круг. */
function reloaded(): boolean {
  if (!BUILD) return false;
  try {
    if (sessionStorage.getItem('karpaty.reload') === BUILD) return false;
    sessionStorage.setItem('karpaty.reload', BUILD);
  } catch { return false; }
  return again('build');
}

/** Быстрее поезд не едет: maxSpeed из data/train.json, сверяет тест. */
export const TOP = 14;
export class NetClient implements Net {
  readonly state: ReplicatedState = {
    link: 'connecting', reason: '', me: 0, led: false, chapter: 0, place: null, entities: new Map(), objects: new Map(), world: P.newWorld(), train: P.newTrain(), frames: [newPose(), newPose(), newPose(), newPose()], self: P.newSelf(),
    quests: [], mates: [], types: [], items: [], recipes: [], ping: 0,
  };
  /** Для замеров: байты и сообщения с начала. */
  readonly traffic = { in: 0, out: 0, snaps: 0 };

  private url: string;
  private ws: WebSocket | null = null;
  private hello = P.newHello();
  /** Половину билета взяли у нас из-под руки: на другую пересаживаемся сами, но один раз. */
  private swapped = false;
  /** Хранилище бывает закрыто, а вернуться после обрыва надо на своё место. */
  private token = '';
  private wanted = false;
  private tries = 0;
  private retryAt = 0;
  private heard = 0;
  private now = 0;
  private clock = new Clock();
  private fresh = false;
  private epoch = 0;
  private actSeq = 0;
  private r = new R();
  private w = new W(128);
  private snap = P.newSnap();
  private rolling = new Rolling();
  private train = P.newTrain();
  private rail: ArrayLike<number> | null = null;
  private cars: Car[] = [];
  private ground: (x: number, z: number) => number = () => 0;
  private events = P.newEvents();
  private objs = P.newObjects();
  private move = P.newMove();
  private lastMove = { frame: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, anim: 0, at: 0, sent: false };
  private pending = false;
  private pinged = 0;
  /** Когда сторож смотрел в прошлый раз и когда сами очнулись от долгой работы. */
  private looked = 0; private woke = 0;
  /** Сколько мс молчит хост, если долгий кадр считать за секунду: письма разбираем между кадрами, и один долгий кадр ещё не тишина. */
  private mute = 0;
  private on_: Record<string, Set<Listener>> = {};

  /** Без адреса — тот же хост, что отдал страницу. */
  constructor(url?: string) {
    this.url = url ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${BUILD && `?build=${BUILD}`}`;
    if (typeof document !== 'undefined') {
      const wake = () => { if (document.visibilityState === 'visible') this.wake(); };
      document.addEventListener('visibilitychange', wake);
      addEventListener('pageshow', wake);
      addEventListener('online', wake);
    }
  }

  connect(h: { name: string; hero: number; fig?: number }): void {
    this.hello.version = P.VERSION;
    if (h.hero !== this.hello.hero) this.token = '';
    this.hello.name = h.name;
    this.hello.hero = h.hero;
    this.hello.fig = h.fig ?? h.hero;
    this.wanted = true;
    this.tries = 0;
    // Не в кадре: когда связи нет, игра может и не рисовать.
    this.timer ??= setInterval(() => this.watch(), 250);
    this.open();
  }
  private timer: ReturnType<typeof setInterval> | null = null;
  close(): void { this.wanted = false; if (this.timer) clearInterval(this.timer); this.timer = null; this.ws?.close(); this.ws = null; }

  on(what: string, f: Listener): () => void {
    const s = (this.on_[what] ??= new Set());
    s.add(f);
    return () => { s.delete(f); };
  }
  private fire(what: string, a?: unknown, b?: unknown, c?: unknown): void {
    const s = this.on_[what];
    // Чужая ошибка в обработчике не повод рвать связь: дочитать сообщение важнее.
    if (s) for (const f of s) try { (f as (a: unknown, b: unknown, c: unknown) => void)(a, b, c); } catch (e) { console.error(`сеть: обработчик ${what}`, e); }
  }

  private fire5(what: string, a: number, b: number, c: number, d: number, e: number): void {
    const s = this.on_[what];
    if (s) for (const f of s) try { (f as (...n: number[]) => void)(a, b, c, d, e); } catch (x) { console.error(`сеть: обработчик ${what}`, x); }
  }

  private link(l: ReplicatedState['link'], reason = ''): void {
    if (this.state.link === l && this.state.reason === reason) return;
    this.state.link = l;
    this.state.reason = reason;
    this.fire('link');
  }

  private open(): void {
    const old = this.ws;
    this.ws = null;
    old?.close();
    if (this.state.link !== 'lost') this.link('connecting');
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.heard = performance.now(); this.mute = 0;
    this.retryAt = 0;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.hello.token = this.token || store.get(this.hello.hero);
      this.w.reset();
      P.writeHello(this.w, this.hello);
      this.flush();
    };
    ws.onmessage = (m: MessageEvent<ArrayBuffer>) => {
      if (this.ws !== ws) return;
      this.heard = performance.now(); this.mute = 0;
      try { this.take(m.data, this.heard); } catch (e) { console.warn('сеть: непонятное сообщение', e instanceof RangeError ? e.message : (e as Error)?.name); this.again(); } // текст чужой ошибки не печатаем: JSON.parse вкладывает в него кусок записки
    };
    // Хост ещё не поднялся: не ждать четырёх секунд тишины, если о закрытии не скажут отдельно.
    ws.onerror = () => { if (this.ws === ws && ws.readyState !== 1) this.again(); };
    ws.onclose = (e: CloseEvent) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.state.link === 'refused') return;
      // Этого же героя открыли в другом месте: не отбирать его обратно по кругу.
      if (e.reason === 'replaced') { this.wanted = false; this.link('refused', 'replaced'); return; }
      if (e.reason === 'build') { this.wanted = false; this.link('refused', reloaded() ? 'reload' : 'build'); return; }
      this.again();
    };
  }

  private again(): void {
    if (!this.wanted) return;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.link('lost');
    this.retryAt = performance.now() + Math.min(2000, 200 * 2 ** this.tries++);
  }

  private watch(): void {
    if (!this.wanted) return;
    const now = performance.now();
    // Поток был занят, например разбирал модели: молчали мы, а не хост, его письма ещё в очереди. Терпение считаем заново.
    if (now - this.looked > 1000) this.woke = now;
    this.mute += Math.min(1000, now - this.looked);
    this.looked = now;
    const hid = typeof document !== 'undefined' && document.hidden;
    // Скрытая не подключается, пока на неё не посмотрят (wake): хост отпустил бы её через семь секунд молчания снова, и у друга мигало бы «не на зв’язку».
    if (!this.ws) { if (!hid && this.retryAt && now >= this.retryAt) this.open(); return; }
    // Хост шлёт снимок каждые 50 мс. Тишина — мёртвая связь, которую Safari ещё не заметил.
    // Свёрнутая страница молчит: по молчанию хост за две секунды понимает, что человека нет, и бережёт героя.
    if (hid) return;
    // Когда каждый кадр дольше секунды, терпение обновлялось бы вечно и мёртвый сокет не закрылся бы никогда: двенадцать таких взглядов подряд без единого письма — тоже тишина.
    if (now - Math.max(this.heard, this.woke) > 4000 || this.mute > 12000) this.again();
    else if (this.state.link === 'open' && now - this.pinged > 450) {
      this.pinged = now;
      this.w.reset();
      P.writePing(this.w, { t: Math.round(now) });
      this.flush();
    }
  }
  /** Страница снова на экране. */
  private wake(): void {
    if (!this.wanted || this.state.link === 'refused') return;
    this.tries = 0;
    if (!this.ws || this.ws.readyState > 1 || performance.now() - this.heard > 1500) this.open();
  }

  renew(): void { if (!this.wanted || this.state.link === 'refused') return; this.tries = 0; this.state.place = null; this.open(); }

  private flush(): void {
    if (this.ws?.readyState !== 1) return;
    this.traffic.out += this.w.n;
    this.ws.send(this.w.bytes());
  }

  private take(b: ArrayBuffer, now: number): void {
    const r = this.r.set(b);
    const s = this.state;
    this.traffic.in += b.byteLength;
    while (r.left > 0) {
      const tag = r.u8();
      switch (tag) {
        case P.STag.Snap: P.readSnap(r, this.snap); this.apply(this.snap, now); break;
        case P.STag.Events:
          P.readEvents(r, this.events);
          for (let i = 0; i < this.events.listN; i++) this.fire('event', this.events.list[i]);
          break;
        case P.STag.State: {
          const was = s.chapter;
          P.readWorld(r, s.world);
          s.chapter = s.world.chapter;
          this.fire('world');
          if (was !== s.chapter) this.fire('chapter');
          break;
        }
        case P.STag.Objects: {
          const m = P.readObjects(r, this.objs);
          if (m.reset) s.objects.clear();
          for (let i = 0; i < m.listN; i++) {
            const o = m.list[i]!;
            s.objects.set(o.i, { state: o.state, hp: o.hp });
            this.fire('object', o.i, o.state, o.hp);
          }
          break;
        }
        case P.STag.Me: P.readSelf(r, s.self); this.fire('self'); break;
        case P.STag.Quests: { const m = P.readQuests(r, P.newQuests()); s.quests = m.list; this.fire('quests'); break; }
        case P.STag.Roster: { const m = P.readRoster(r, P.newRoster()); s.mates = m.list; this.fire('mates'); break; }
        case P.STag.Place: {
          const m = P.readPlace(r, P.newPlace());
          this.epoch = m.epoch;
          this.lastMove.sent = false;
          this.pending = false;
          this.state.led = m.led;
          (s.entities.get(s.me) as Ent | undefined)?.track.clear();
          this.setMe(m.frame, m.x, m.y, m.z, m.yaw, 0);
          s.place = { frame: m.frame, x: m.x, y: m.y, z: m.z, yaw: m.yaw, chapter: m.chapter };
          this.fire5('place', m.frame, m.x, m.y, m.z, m.yaw);
          break;
        }
        case P.STag.Rail: {
          P.readTrain(r, this.train);
          const { s: at, v } = s.train;
          Object.assign(s.train, this.train);
          s.train.s = at; s.train.v = v; // эти двое — по сглаженному времени
          break;
        }
        case P.STag.Pong: { const m = P.readPong(r, P.newPong()); s.ping = Math.max(0, Math.round(now) - m.t); break; }
        case P.STag.Note: {
          const m = P.readNote(r, P.newNote());
          this.fire('note', m.topic, JSON.parse(m.json));
          break;
        }
        case P.STag.Welcome: {
          const m = P.readWelcome(r, P.newWelcome());
          store.set(this.hello.hero, (this.token = m.token)); store.sit(this.hello.hero);
          s.me = m.id; s.types = m.types; s.items = m.items; s.recipes = m.recipes;
          for (const e of s.entities.values()) (e as Ent).stale = true;
          this.fresh = true;
          this.tries = 0;
          this.clock.reset();
          this.rolling.reset();
          this.link('open');
          if (this.readyFor === m.chapter) this.act({ do: P.Do.ready }); // глава уже загружена, а сервер этого не помнит
          break;
        }
        case P.STag.Refuse: {
          const m = P.readRefuse(r, P.newRefuse());
          if (m.reason === 'hero_taken' && !this.swapped && !this.token && !store.get(this.hello.hero)) { this.swapped = true; void this.swap(); break; }
          this.wanted = false;
          this.link('refused', m.reason === 'version' && reloaded() ? 'reload' : m.reason);
          break;
        }
        default: throw new RangeError(`метка ${tag}`);
      }
    }
  }

  /** Место заняли, пока мы нажимали: если второе свободно, садимся туда. У кого есть ключ от места, тот его и ждёт. */
  private async swap(): Promise<void> {
    const ws = this.ws, other = 1 - this.hello.hero; this.ws = null; this.retryAt = 0; ws?.close(); let free = false;
    try { free = ((await (await fetch('./stats', { cache: 'no-store', signal: AbortSignal.timeout(2000) })).json()) as { seats?: string[] }).seats?.[other] === ''; } catch { /* не узнали — значит, решает человек */ }
    if (!this.wanted) return;
    if (free) { this.hello.hero = other; this.open(); } else { this.wanted = false; this.link('refused', 'hero_taken'); }
  }

  private apply(m: P.Snap, now: number): void {
    const all = this.state.entities as Map<number, Ent>;
    this.traffic.snaps++;
    this.clock.sample(m.tick, now);
    const t = m.tick * 50;
    this.rolling.push(t, this.train.s, this.train.v);
    for (let i = 0; i < m.goneN; i++) this.vanish(m.gone[i]!);
    for (let i = 0; i < m.entsN; i++) {
      const d = m.ents[i]!;
      const has = d.has;
      let e = all.get(d.id);
      let born = false;
      if (has & P.EntHas.born) {
        const b = d.born;
        // С местом — новое существо; без места — у прежнего сменились хозяин или размер.
        if (has & P.EntHas.at) {
          if (e && (!e.stale || e.kind !== b.kind || e.type !== b.type)) { this.vanish(d.id); e = undefined; }
          if (!e) {
            born = true;
            e = {
              id: d.id, kind: b.kind, type: b.type, typeName: '', frame: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, wx: 0, wy: 0, wz: 0, wyaw: 0, speed: 0, anim: 0, animSeq: 0, hp: 0, hpMax: 0, state: 0, fx: 0,
              value: 0, target: 0, owner: 0, r: 0, track: new Track(), qx: 0, qy: 0, qz: 0, qa: 0, qp: 0, raw: 0, stale: false, moved: false, px: 0, pz: 0, rx: 0, ry: 0, rz: 0, ox: 0, oy: 0, oz: 0,
            };
            all.set(d.id, e);
          }
          e.stale = false;
          e.hp = e.hpMax = e.state = e.value = e.target = e.fx = 0;
          e.qa = e.qp = 0;
          e.raw = 0; e.anim = 0;
          e.typeName = b.kind === P.Kind.player ? (b.type ? 'lass' : 'lad') : (b.kind === P.Kind.item ? this.state.items : this.state.types)[b.type] ?? '';
        }
        if (!e) continue;
        e.owner = b.owner;
        e.r = b.r / 16;
      }
      if (!e) throw new RangeError(`весть о ${d.id}, которого нет`);
      if (has & P.EntHas.at) {
        e.qx = Math.round(d.at.x * 64); e.qz = Math.round(d.at.z * 64); e.qy = d.at.y;
        if (e.frame !== d.at.frame && !born && d.id !== this.state.me) this.rebase(e, d.at.frame);
        if (born || this.state.led) e.frame = d.at.frame;
      }
      if (has & P.EntHas.step) { e.qx += d.step.dx; e.qz += d.step.dz; }
      if (has & P.EntHas.y) e.qy = d.y;
      if (has & P.EntHas.yaw) e.qa = d.yaw;
      if (has & P.EntHas.pitch) e.qp = d.pitch > Math.PI ? d.pitch - TAU : d.pitch;
      if (has & P.EntHas.anim && d.anim !== e.raw) { e.raw = d.anim; e.anim = d.anim & 127; e.animSeq++; }
      if (has & P.EntHas.hp) e.hp = d.hp;
      if (has & P.EntHas.hpMax) e.hpMax = d.hpMax;
      if (has & P.EntHas.state) e.state = d.state;
      if (has & P.EntHas.value) e.value = d.value;
      if (has & P.EntHas.target) e.target = d.target;
      if (has & P.EntHas.fx) e.fx = d.fx;
      if (has & (P.EntHas.at | P.EntHas.step | P.EntHas.y | P.EntHas.yaw | P.EntHas.pitch) && (d.id !== this.state.me || born || this.state.led)) {
        e.track.push(t, e.qx / 64, e.qy, e.qz / 64, e.qa, e.qp);
        e.moved = true;
      }
      if (born) {
        e.x = e.px = e.rx = e.qx / 64; e.z = e.pz = e.rz = e.qz / 64; e.y = e.ry = e.qy; e.yaw = e.qa; e.pitch = e.qp;
        this.toWorld(e);
        this.fire('spawn', e);
      }
    }
    if (this.fresh) {
      this.fresh = false;
      for (const e of all.values()) if (e.stale) this.vanish(e.id);
    }
  }

  private vanish(id: number): void {
    const e = this.state.entities.get(id);
    if (!e) return;
    this.state.entities.delete(id);
    this.fire('vanish', e);
  }

  private setMe(frame: number, x: number, y: number, z: number, yaw: number, pitch: number): void {
    const e = this.state.entities.get(this.state.me) as Ent | undefined;
    if (e) { e.rx = e.px = x; e.ry = y; e.rz = e.pz = z; e.ox = e.oy = e.oz = 0; e.frame = frame; e.x = x; e.y = y; e.z = z; e.yaw = yaw; e.pitch = pitch; this.toWorld(e); }
  }
  private toWorld(e: NetEntity): void {
    const p = this.state.frames[e.frame]!;
    if (e.frame === 0) { e.wx = e.x; e.wz = e.z; e.wy = this.ground(e.x, e.z) + e.y; } else {
      toWorld(p, e.x, e.y, e.z, this.place);
      e.wx = this.place.x; e.wy = this.place.y; e.wz = this.place.z;
    }
    e.wyaw = e.yaw + p.yaw;
  }
  private place = { x: 0, y: 0, z: 0 };
  private poseA: Pose = newPose();

  /** Прошлое место в прошлый миг: поезд с тех пор уехал, поэтому каждая точка — по его месту тогда. */
  private rebase(e: Ent, to: number): void {
    const from = e.frame;
    const turn = (t: number, o: Spot) => {
      if (from) { const p = this.poseAt(from, t); toWorld(p, o.x, o.y, o.z, o); o.yaw += p.yaw; } else o.y += this.ground(o.x, o.z);
      if (to) { const p = this.poseAt(to, t); toLocal(p, o.x, o.y, o.z, o); o.yaw -= p.yaw; } else o.y -= this.ground(o.x, o.z);
    };
    e.track.rebase(turn);
    turn(this.shown, e);
    e.px = e.rx = e.x; e.ry = e.y; e.pz = e.rz = e.z;
    e.ox = e.oy = e.oz = 0;
    e.frame = to;
  }
  private poseAt(frame: number, t: number): Pose {
    const c = this.cars[frame - 1];
    return this.rail && c ? carPose(this.rail, c, this.rolling.at(t), this.poseA) : this.state.frames[frame]!;
  }

  setWorld(rail: ArrayLike<number>, cars: Car[], ground: (x: number, z: number) => number): void {
    this.rail = rail; this.cars = cars; this.ground = ground;
    for (const e of this.state.entities.values()) this.toWorld(e); // вещи главы приходят раньше её земли, а неподвижные потом не пересчитываются
  }

  private frame = (e: NetEntity): void => {
    const q = e as Ent;
    if ((e.id === this.state.me && !this.state.led) || (!q.moved && q.speed === 0)) { if (e.frame) this.toWorld(e); return; }
    q.track.at(this.shown, q);
    this.ease(q);
    this.toWorld(q);
    const v = this.dt > 0 ? Math.hypot(q.x - q.px, q.z - q.pz) / this.dt : 0;
    q.speed += (v - q.speed) * Math.min(1, this.dt * 12);
    if (v === 0 && q.speed < 0.02) { q.speed = 0; if (this.shown > q.track.last) q.moved = false; }
    q.px = q.x; q.pz = q.z;
  };
  /** После пробки место меняется рывком. Рывок догоняем быстрым шагом, далёкий прыжок показываем сразу. */
  private ease(q: Ent): void {
    const dx = q.x - q.rx, dy = q.y - q.ry, dz = q.z - q.rz, d = Math.hypot(dx, dz);
    q.rx = q.x; q.ry = q.y; q.rz = q.z;
    if (d > 6) q.ox = q.oy = q.oz = 0;
    else if (d > 0.05 + 12 * this.dt) { q.ox -= dx; q.oy -= dy; q.oz -= dz; }
    const far = Math.hypot(q.ox, q.oz) + Math.abs(q.oy);
    if (far === 0) return;
    const k = Math.max(0, 1 - Math.max(0.02, Math.min(15, far * 9) * this.dt) / far);
    q.ox *= k; q.oy *= k; q.oz *= k;
    q.x += q.ox; q.y += q.oy; q.z += q.oz;
  }
  private shown = 0;
  private glide = new Glide();
  /** Сколько секунд поезд на экране не двигается. */
  private idle = 0;
  private dt = 0;

  /** now — performance.now(). */
  update(now: number): void {
    const gap = this.now ? (now - this.now) / 1000 : 0; this.dt = Math.min(0.1, gap);
    this.now = now;
    this.shown = this.clock.shown(now);
    const tr = this.state.train, real = this.rolling.at(this.shown), leap = this.rolling.fresh;
    // Ходу поезда нужно настоящее время: с обрезанным он после долгого кадра отставал от хоста на 20 м, и сход хост отменял.
    const s = this.glide.at(real, gap, this.rolling);
    // Скорость называет хост. Из разницы мест её не считаем: длинный кадр, пробка и новая глава дают там сотни метров в секунду.
    // Одно решает картинка: поезд на экране замер (пауза, связи нет) — колёса, качка и стрелка тоже замирают.
    this.idle = Math.abs(s - tr.s) > 0.05 * this.dt ? 0 : this.idle + this.dt;
    const v = this.idle > 0.25 ? 0 : Math.max(-TOP, Math.min(TOP, this.train.v || 0));
    tr.v = leap ? v : tr.v + (v - tr.v) * Math.min(1, this.dt * 10);
    tr.s = s;
    if (this.rail) for (let i = 0; i < this.cars.length && i < 3; i++) carPose(this.rail, this.cars[i]!, s, this.state.frames[i + 1]!);
    this.state.entities.forEach(this.frame);
    const w = this.state.world;
    if (this.state.link === 'open' && !w.paused) { w.t += this.dt; w.next = Math.max(0, w.next - tr.v * this.dt); const c = this.state.self; if (c.cool > 0) c.cool = Math.max(0, c.cool - this.dt * 10); }
    if (this.pending && now - this.lastMove.at >= 48) this.sendNow(now);
  }

  sendMove(frame: number, x: number, y: number, z: number, yaw: number, pitch: number, anim: number): void {
    if (!Number.isFinite(x + y + z + yaw + pitch)) return; // не число отравит и своё место, и чужой экран
    const m = this.move, l = this.lastMove;
    m.frame = frame; m.x = x; m.y = y; m.z = z; m.yaw = yaw; m.pitch = pitch; m.anim = anim;
    if (this.state.led) return;
    this.setMe(frame, x, y, z, yaw, pitch);
    const now = performance.now();
    // Стоит — напоминаем о себе раз в секунду, иначе хост решит, что нас нет. Сидит — чаще: Контролер смотрит,
    // куда глядит сидящий, и молчание связи не должно сойти за неподвижный взгляд.
    const seated = ((this.state.entities.get(this.state.me)?.state ?? 0) & 16) !== 0;
    this.pending = !l.sent || frame !== l.frame || Math.abs(x - l.x) + Math.abs(z - l.z) + Math.abs(y - l.y) > 0.008 || Math.abs(yaw - l.yaw) + Math.abs(pitch - l.pitch) > 0.012 || anim !== l.anim || now - l.at > (seated ? 95 : 1000);
    if (this.pending && now - l.at >= 48) this.sendNow(now);
  }
  private sendNow(now: number): void {
    this.pending = false;
    if (this.state.link !== 'open') return;
    const m = this.move, l = this.lastMove;
    m.seq = (m.seq + 1) & 255;
    m.epoch = this.epoch;
    l.frame = m.frame; l.x = m.x; l.y = m.y; l.z = m.z; l.yaw = m.yaw; l.pitch = m.pitch; l.anim = m.anim; l.at = now; l.sent = true;
    this.w.reset();
    P.writeMove(this.w, m);
    this.flush();
  }

  private readyFor = -1;
  act(a: Action): void {
    if (a.do === P.Do.ready) this.readyFor = this.state.chapter;
    if (this.state.link !== 'open') return;
    // Сначала где я, потом что делаю: иначе удар посчитают со старого места.
    if (this.pending) this.sendNow(performance.now());
    const m = P.newAct();
    m.do = a.do;
    m.seq = this.actSeq = (this.actSeq + 1) & 255;
    if (a.id !== undefined) { m.has |= P.ActHas.id; m.id = a.id; }
    if (a.obj !== undefined) { m.has |= P.ActHas.obj; m.obj = a.obj; }
    if (a.item !== undefined) { m.has |= P.ActHas.item; m.item = a.item; }
    if (a.n !== undefined) { m.has |= P.ActHas.n; m.n = a.n; }
    if (a.at !== undefined) { m.has |= P.ActHas.at; m.at = a.at; }
    if (a.yaw !== undefined) { m.has |= P.ActHas.yaw; m.yaw = a.yaw; }
    if (a.key !== undefined) { m.has |= P.ActHas.key; m.key = a.key; }
    this.w.reset();
    P.writeAct(this.w, m);
    this.flush();
  }
}
