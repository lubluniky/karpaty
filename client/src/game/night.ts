/** Ночные события и улучшения поезда глазами игрока. Вид каждый кадр выводится из Ent.fx, поэтому после обрыва и загрузки он верен сам, а снятый Fx возвращает вещь к прежнему виду. Новых ламп и картинок нет: что и когда показывать — omen.ts, отсвет и дрожь — engine.marks. */
import { Group, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import type { Engine } from '../engine/types.ts';
import { What, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { Art, Audio } from './art.ts';
import type { Beings, Seen } from './beings.ts';
import type { Eyes } from './camera.ts';
import { SNUFF, snuff } from './gleam.ts';
import { ease } from './math.ts';
import { CALL, chestKey, FACE, outside, PALM, draught, held, lampOf, lure, nightly, offered, omen, shift, SPARKS, taken, trace, WON, type Omen } from './omen.ts';
import { car } from './train.ts';
import type { Rolling } from './trainview.ts';
import type { Ui } from '../ui/types.ts';

interface Mark { v: Seen; fx: number; t: number; beat: number; seen: number; near: number; pane: string; /** когда подать голос, −1 — уже */ due: number }
/** Чемодан на месте сундука: закрытый и раскрытый. Модели и лист те же, что у багажа на полках. До первого кадра игры видны оба: так их проходит репетиция (cast.ts). */
interface Box { root: Group; shut: Object3D; open: Object3D; v: Seen | null; /** свой цвет раскрытого: темнеет только он, а не весь багаж */ cloth: MeshStandardMaterial[]; lit: number }
/** Докуда фонарь достаёт до вещи по правилам: окно 6 м, крышка сундука 3 м (data/night-events.json). */
const REACH = 6.4, LID = 3.3, /** табличка и другие тайники, cache.range */ CACHE = 8;
/** Встреча 13–16 не вышла. Гаснет от этого только лампа 13, на ней было 26. */
const MISS = 'hint.night_relay_miss', SAG = 26;
/** Связка 13 щёлкает, гасит вагон и зажигает плафоны по одному (gleam.ts, relay). К TAKE уже темно у всех, а первая лампа ещё ждёт: тут погасшая и возвращается, скачка не видно. */
const RELAY = 13, TAKE = 0.2;
/** Без луча внутри чемодана темно: видно, что он открыт, но не что там лежит. */
const DARK = 0.04;
const SIZE = 1.4, FAR = 40, UP = new Vector3(0, 1, 0);

/** Стою у сундука: тот же вагон, не на площадке за торцевой дверью и не дальше, чем достаёт луч. on — подпись уже видна: у самой границы она не мигает. */
function beside(me: NetEntity, e: NetEntity, far: number, on: boolean): boolean { return me.frame === e.frame && far < (on ? LID + 0.4 : LID) && !!car(e.frame)?.doors?.filter((d) => Math.abs(d.x) < 0.7).every((d) => Math.sign(d.z - me.z) === Math.sign(d.z - e.z)); }

export class Night {
  private readonly marks = new Map<number, Mark>(); private readonly boxes = new Map<number, Box>(); /** сняты только что: ждут щелчка */ private readonly gone = new Map<number, Seen>(); private wait = 0; /** лампа, с которой только что сняли 26 */ private sunk = 0; /** погасшие лампы: сколько секунд назад */ private readonly out = new Map<number, number>(); /** сколько до щелчка, с которым связка 13 возьмёт погасшую лампу; −1 — связки нет */ private take = -1; private readonly look: Omen = { r: 0, g: 0, b: 0, k: 0, wide: 1, shine: 0, shake: 0 };
  private readonly p = new Vector3(); private readonly q = new Vector3(); private readonly line: Mark[] = []; private n = 0; private age = 0; private live = false;
  private readonly shown: [number, number] = [0, 0]; private readonly wiping: { f: number; id: string; t: number }[] = [];
  private readonly engine: Engine; private readonly art: Art; private readonly audio: Audio; private readonly beings: Beings; private readonly roll: Rolling; private readonly eyes: Eyes; private readonly net: Net; private readonly ui: Ui;
  constructor(engine: Engine, art: Art, audio: Audio, beings: Beings, roll: Rolling, eyes: Eyes, net: Net, ui: Ui) {
    this.engine = engine; this.art = art; this.audio = audio; this.beings = beings; this.roll = roll; this.eyes = eyes; this.net = net; this.ui = ui;
    beings.lampKs.push((v) => { const m = this.marks.get(v.id), dark = this.out.get(v.id); return m ? lampOf(m.fx, m.t, v.id, v.e.frame === 1 ? 0 : 1) : dark === undefined ? 1 : snuff(dark); });
    for (const f of [2, 3]) { const d = car(f)!, at = d.fittings.find((x) => x.id === 'chest')?.at, g = this.roll.groups[f]; if (!at || !g) continue;
      const root = new Group(), shut = art.createProp('suitcase-1').root, open = art.createProp('suitcase-1-open').root; root.name = 'сундук'; root.position.set(at[0], d.floor, at[2]); root.rotation.y = at[0] > 0 ? -Math.PI / 2 : Math.PI / 2; root.scale.setScalar(SIZE);
      // Закрытый лежит плашмя, как и раскрытый.
      shut.rotation.x = -Math.PI / 2; shut.position.set(0, 0.087, 0.21); root.add(shut, open); g.add(root); this.boxes.set(f, { root, shut, open, v: null, cloth: [], lit: DARK }); }
  }
  /** Глава сменилась: что уже идёт, идёт дальше, разовых ударов прошлого не повторяем. */
  forget(): void { this.age = 0; this.gone.clear(); this.out.clear(); this.sunk = 0; this.take = -1; }

  /** Получилось или взяли: сервер сказал словами или щелчком. Само исчезновение признака — тихий конец. */
  event(e: Event): void {
    // Число с вещи и щелчок успеха приходят одним тактом, и число часто раньше: только что снятый признак ещё считается.
    if (e.what === What.click) { const m = this.marks.get(e.src), v = m ? nightly(m.fx) && !trace(m.fx) ? m.v : null : this.gone.get(e.src); this.gone.delete(e.src); if (v) this.say(1, v); return; }
    if (e.what === What.combo) { if (e.n === RELAY && this.out.size) this.take = TAKE; return; }
    // Слова и снятый признак приходят одним тактом, порядок любой: пока на лампе ещё 26, она тлеет, потом темно.
    if (e.what === What.toast && e.key === MISS) { let id = this.sunk; for (const m of this.marks.values()) if (m.fx === SAG) id = m.v.id; this.sunk = 0; if (id) this.out.set(id, 0); return; }
    if (e.what !== What.toast || !e.key) return; const up = taken(e.key); if (!up && !WON.has(e.key)) return;
    const g = e.frame ? this.roll.groups[e.frame] : undefined, p = this.p.set(e.at.x, e.y, e.at.z); if (g) p.applyMatrix4(g.matrix); this.audio.night?.(up ? up + 10 : 1, { x: p.x, y: p.y, z: p.z }, e.frame);
  }

  /** screen — точка мира на экране в пикселях; edge — её не видно. */
  update(dt: number, open: boolean, screen: (p: Vector3) => { x: number; y: number; edge: boolean }): void {
    if (open !== this.live) { this.live = open; if (open) this.age = 0; } this.age += dt; this.n++; if (this.gone.size && (this.wait -= dt) < 0) { this.gone.clear(); this.sunk = 0; } for (const [id, t] of this.out) if (t + dt < SNUFF) this.out.set(id, t + dt); else this.out.delete(id); if (this.take >= 0 && (this.take -= dt) < 0) this.relit(); const l = this.beings.list, line = this.line; line.length = 0;
    for (const b of this.boxes.values()) b.v = null;
    for (let i = 0; i < l.length; i++) {
      const v = l[i]!, fx = v.e.fx, box = v.name === 'chest' ? this.boxes.get(v.e.frame) : undefined; if (box) box.v = v; let m = this.marks.get(v.id);
      if (!nightly(fx)) { if (m) { this.marks.delete(v.id); this.turn(m, 0, false); } continue; }
      if (!m) this.marks.set(v.id, m = { v, fx: 0, t: 0, beat: -1, seen: 0, near: 0, pane: '', due: -1 }); m.v = v; m.seen = this.n;
      if (m.fx !== fx) this.turn(m, fx, this.age < 0.5 || v.age < 0.3); m.t += dt; if (m.due >= 0 && m.t >= m.due) { m.due = -1; this.say(m.fx, v); } this.show(m, dt); line.push(m);
    }
    for (const m of this.marks.values()) if (m.seen !== this.n) { this.marks.delete(m.v.id); this.turn(m, 0, false); }
    for (let i = this.wiping.length - 1; i >= 0; i--) { const w = this.wiping[i]!; this.roll.wipe(w.f, w.id, w.t > 0.4 ? 0 : 1 - ease(6, dt)); if ((w.t += dt) > 0.5) this.wiping.splice(i, 1); }
    this.light(line); this.cases(dt); this.words(screen);
  }
  /** Связка светит в тех вагонах, где стоят свои, а с земли — во всех (duets.ts, lamp). Только там погасшая лампа и загорается. */
  private relit(): void { const h = this.me()?.frame ?? 0, m = this.beings.mate?.e.frame ?? 0; for (const v of this.beings.list) if (this.out.has(v.id) && (!h && !m || v.e.frame === h || v.e.frame === m)) this.out.delete(v.id); }
  private turn(m: Mark, fx: number, late: boolean): void {
    const was = m.fx, s = shift(was, fx, late), v = m.v, e = v.e; m.fx = fx; if (!fx && nightly(was) && !trace(was)) { this.gone.set(v.id, v); this.wait = 0.5; if (was === SAG) this.sunk = v.id; } if (fx) this.out.delete(v.id); if (s.fresh) { m.t = late ? 60 : 0; m.beat = -1; m.near = 0; } else if (SPARKS[fx]) m.beat = Math.floor(m.t / SPARKS[fx]![0]); /* сменился только ритм: лишней искры нет */ m.due = -1;
    // Вторая лампа отвечает через полпериода: её черёд ждём, а не звеним в один голос.
    if (s.say !== null) { if ((fx === 30 || fx === 37) && v.name === 'lamp' && e.frame !== 1) m.due = m.t + CALL / 2; else this.say(s.say, v); }
    if (m.pane && (fx < 23 || fx > 24)) { this.wiping.push({ f: e.frame, id: m.pane, t: 0 }); if (was === 31) this.roll.saloons.get(e.frame)?.lurk(m.pane, -1); if (was === 61) this.roll.frost(e.frame, 0, false, m.pane); m.pane = ''; }
    if (was === 34) this.door(e, e.state & 2 ? 1 : 0);
    if (v.name === 'window' && fx) m.pane = this.pane(e);
    // Рама приняла удар: стекло вздрогнуло, с дерева слетела пыль, вблизи это чувствуется и телом.
    if (fx === 25 && !late) { this.roll.shiver(e.frame, e.z, 1.6, 0.8); this.art.fx.burst('dust', this.p.set(v.x, v.y + 0.3, v.z), UP); if (v.d2 < 25) this.eyes.shake(0.22); }
  }
  private door(e: NetEntity, k: number): void { const q = car(e.frame)?.doors?.find((d) => Math.abs(d.x - e.x) < 0.7 && Math.abs(d.z - e.z) < 0.7); if (q) this.roll.view.setDoor(e.frame - 1, q.id, k); }
  private say(fx: number, v: Seen): void { this.audio.night?.(fx, { x: v.x, y: v.y, z: v.z }, v.e.frame, v.id); }
  private pane(e: NetEntity): string { let best = 0.8, id = ''; for (const w of this.roll.sills(e.frame)) { const d = Math.hypot(w.x - e.x, w.z - e.z); if (d < best) { best = d; id = w.id; } } return id; }

  /** То, чего отсветом не покажешь: стекло, фигура за окном, искры. */
  private show(m: Mark, dt: number): void {
    const { v, fx, t } = m, e = v.e, r = this.roll; if (v.d2 > 900) return;
    if (fx === 20) m.near += ((this.mine(v, CACHE) ? 1 : 0) + (this.other(v, CACHE) ? 1 : 0) - m.near) * ease(7, dt); // сколько лучей на вещи, плавно
    const s = SPARKS[fx]; if (s) { const k = Math.floor(t / s[0]); if (k !== m.beat) { m.beat = k; if (v.d2 < 300) { this.p.set(v.x, v.y + (v.name === 'lamp' ? -0.12 : 0.12), v.z); this.art.fx.burst(s[1], this.p, UP); } } return; }
    if (fx === 34) { this.door(e, draught(t, (e.state & 2) !== 0)); return; }
    // К концу главы 4 в инее весь вагон: это окно отличают треск, холодный отсвет и то, что под лучом оно тает на глазах.
    if (fx === 61) { m.near = lure(m.near, this.beam(v), dt); r.frost(e.frame, 1 - 0.85 * m.near, t < 0.1, m.pane); return; }
    if (fx !== 23 && fx !== 24 && fx !== 31 && fx !== 35) return;
    if (fx === 31) { m.near = lure(m.near, this.beam(v), dt); r.saloons.get(e.frame)?.lurk(m.pane, m.near); }
    // Стекло сохнет само, поэтому подпитываем его три раза в секунду. 24: луч держат — пар сходит со всего стекла сразу: одинокий овал посередине приняли за ошибку картинки.
    const k = Math.floor(t / 0.35); if (k === m.beat) return; m.beat = k;
    if (fx === 24) { r.wipe(e.frame, m.pane, 0.72); return; }
    if (fx === 31) { if (k % 4 === 0) { this.p.set(e.x, e.y + 0.02, e.z + Math.sign(e.x) * PALM); const g = r.groups[e.frame]; if (g) { r.breath(e.frame, e.x, e.y + 0.02, e.z + Math.sign(e.x) * PALM, 0.2, 1); g.updateWorldMatrix(true, false); r.palm(g.localToWorld(this.p), 0.12); } } return; }
    if (fx === 35) { r.breath(e.frame, e.x, e.y + 0.1, e.z - 0.2, 0.2, 0.95); r.breath(e.frame, e.x, e.y + 0.1, e.z + 0.2, 0.2, 0.95); return; }
    for (const z of [-0.26, 0, 0.26]) r.breath(e.frame, e.x, e.y - (z ? 0.16 : 0.02), e.z + z, Math.min(0.34, 0.1 + t * 0.06), 0.9); if (k % 7 === 3) r.shiver(e.frame, e.z, 0.35, 0.5);
  }
  private me(): NetEntity | undefined { const s = this.net.state; return s.entities.get(s.me); }
  /** Чей-то фонарь смотрит на вещь: мой — по взгляду, второго — по тому, куда он повёрнут. */
  beam(v: Seen): boolean { return this.mine(v) || this.other(v); }
  mine(v: Seen, far = REACH): boolean { const s = this.me(); if (!s || (s.state & 1) === 0 || s.frame !== v.e.frame) return false; const q = this.q.set(v.x, v.y, v.z).sub(this.eyes.pos), d = q.length(); return d < far && q.dot(this.eyes.dir) > 0.92 * d; }
  other(v: Seen, far = REACH): boolean { const m = this.beings.mate, e = m?.e; if (!e || (e.state & 3) !== 1 || e.frame !== v.e.frame) return false; const x = v.e.x - e.x, z = v.e.z - e.z, d = Math.hypot(x, z); return d < far && x * Math.sin(e.yaw) + z * Math.cos(e.yaw) > 0.88 * d; }

  /** Слова кнопки у сундука. */
  key(v: Seen): string { return chestKey(v.e.fx, this.mine(v, LID), this.other(v, LID)); }

  /** Мест четыре: сперва живое событие, потом сундуки и следы, из равных — ближнее. */
  private light(line: Mark[]): void {
    const w = (m: Mark): number => (trace(m.fx) ? 1e4 : 0) + m.v.d2; line.sort((a, b) => w(a) - w(b)); let i = 0; const { marks } = this.engine, o = this.look;
    for (const m of line) {
      if (i >= marks.length) break; const v = m.v; if (v.d2 > 1200 || !omen(m.fx, m.t, v.e.frame, o, m.fx === 20 ? m.near : 0)) continue; const s = marks[i++]!, near = Math.min(1, m.t / 0.4); s.at.set(v.x, v.y, v.z);
      if (v.name === 'lamp') { const d = car(v.e.frame), a = m.t * 1.3, g = this.roll.groups[v.e.frame]; if (d && g) s.at.set(v.e.x + Math.sin(a) * 0.22, d.floor + 0.02, v.e.z + Math.cos(a) * 0.3).applyMatrix4(g.matrix); } // круг под лампой: сюда встать
      else if (v.name === 'chest') s.at.y += 0.35; /* над раскрытой крышкой: стена за лавкой светлеет, и сундук видно из прохода */ else if (v.name === 'bench') s.at.y += 0.1; else if (v.name === 'workbench') s.at.y += 0.45; /* столешница, а не ведро под ней */ else if (v.name === 'guard_table') { s.at.y += 0.8; o.shine = 0; } // светится столешница, края у пятна нет
      s.r = o.wide; s.glow.set(o.r * o.k * near, o.g * o.k * near, o.b * o.k * near, o.shine); s.shake.set(Math.sin(m.t * 71) * o.shake, Math.sin(m.t * 57 + 1) * o.shake * 0.5, Math.sin(m.t * 63 + 2) * o.shake);
    }
    // Лицо за стеклом: к свету оно подходит, и отсвет отделяет его от леса.
    for (const m of line) if (m.fx === 31 && m.near > 0.02 && i < marks.length) { const e = m.v.e, g = this.roll.groups[e.frame]; if (!g) continue; const s = marks[i++]!; s.at.set(e.x + Math.sign(e.x) * (outside(m.near) - 0.12), e.y + 0.02, e.z + Math.sign(e.x) * FACE).applyMatrix4(g.matrix); s.r = 0.42; s.glow.set(1.5, 1.7, 1.9, 0).multiplyScalar(0.55 * m.near); s.shake.set(0, 0, 0); }
    for (; i < marks.length; i++) marks[i]!.r = 0;
  }
  /** Тот же материал со своим цветом: шейдер и картинки общие, поэтому ни памяти, ни сборки это не стоит. Модель приезжает позже, до неё список пуст. */
  private cloth(b: Box): MeshStandardMaterial[] {
    if (b.cloth.length) return b.cloth;
    b.open.traverse((o) => { const m = o as Mesh, s = m.material as MeshStandardMaterial; if (!m.isMesh || Array.isArray(m.material) || !s.color) return; const c = s.clone(); c.onBeforeCompile = s.onBeforeCompile; c.customProgramCacheKey = s.customProgramCacheKey; m.material = c; b.cloth.push(c); });
    return b.cloth;
  }
  private cases(dt: number): void {
    for (const b of this.boxes.values()) { const v = b.v, on = !!v && (offered(v.e.fx) > 0 || v.e.fx === 21 || v.e.fx === 22); if (b.open.visible !== on || b.shut.visible === on) { b.open.visible = on; b.shut.visible = !on; }
      if (on) { const to = offered(v!.e.fx) && !held(v!.e.fx) ? DARK : 1; b.lit += (to - b.lit) * ease(9, dt); for (const c of this.cloth(b)) c.color.setScalar(b.lit); }
      if (v) b.root.visible = v.d2 < FAR * FAR; }
  }
  /** Подпись только у самой вещи: стою в том же салоне, рядом, и сундук в кадре. Раньше обе висели сквозь стены и в небе и ложились на цель и кнопки. Сундуки в разных вагонах, поэтому больше одной не бывает. */
  private words(screen: (p: Vector3) => { x: number; y: number; edge: boolean }): void {
    const ui = this.ui; if (!ui.offer) return; const me = this.me();
    for (const i of [0, 1] as const) {
      const v = this.boxes.get(i + 2)?.v, p = v && offered(v.e.fx) && me && beside(me, v.e, this.eyes.pos.distanceTo(this.p.set(v.x, v.y, v.z)), this.shown[i] > 0) ? screen(this.p.set(v.x, v.y + 0.35, v.z)) : null, up = p && !p.edge ? offered(v!.e.fx) : 0; if (!up) { if (this.shown[i]) { this.shown[i] = 0; ui.offer(i, 0, 0, 0, false); } continue; }
      this.shown[i] = up; ui.offer(i, p!.x, p!.y, up, held(v!.e.fx));
    }
  }
  dispose(): void { for (const m of this.engine.marks) m.r = 0; for (const b of this.boxes.values()) b.root.removeFromParent(); for (const b of this.boxes.values()) for (const c of b.cloth) c.dispose(); this.boxes.clear(); this.marks.clear(); }
}
