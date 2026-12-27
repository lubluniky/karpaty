/** Главы 2–5: что слышно по их событиям. Кто здесь не безбилетник, тот не пугает сопением и сердцем: у каждого свой звук или тишина. */
import { Kind, What, type Event } from '../net/proto.gen.ts';
import type { Net, NetEntity } from '../net/types.ts';
import type { World } from '../world/types.ts';
import type { Beings, Seen } from './beings.ts';
import type { Hero } from './hero.ts';

interface Spot { x: number; y: number; z: number }
/** Чем Sound делится: сыграть, замолчать на столько секунд, сделать потом, ближнее окно. */
export interface Hands { play(name: string, p?: Spot, volume?: number, close?: boolean): void; still(sec: number): void; after(sec: number, f: () => void): void; glass(): Spot | null; quiet(): boolean }
/** Полы: x0, z0, x1, z1. Чего здесь нет, спрашиваем у мира: выше земли — значит, доски. */
const FLOORS: Record<number, readonly (readonly [string, number, number, number, number])[]> = {
  2: [['step_stone', 10.5, 150.5, 17.5, 167.5], ['step_wood', 10.5, 182.5, 19.5, 189.5], ['step_wood', 9.5, 193.5, 13.5, 197.5]],
  5: [['step_wood', 6.5, 144.5, 15.5, 161.5]],
};
const ON = 1, SITS = 1, PHONE = 2, CUP = 8, BARE = 128, GIVES = 2;

/** Настоящий безбилетник: только он сопит, пугает и ждёт в очереди с кашлем. В главе 5 очередь не страшная, она ждёт молча. */
export const scares = (v: Seen, chapter: number): boolean => chapter < 2 || (v.name === 'passenger' && chapter !== 5);

export class Later {
  private t = 0; private chapter = 0; private readonly was = new Map<number, number>(); private readonly off: (() => void)[] = [];
  private clicked = -9; private lampAt = -9; private drip = 0; private ice = 0; private plate = false; private open = false; private bird = 0; private rustle = 0;
  private readonly beings: Beings; private readonly hero: Hero; private readonly h: Hands;
  constructor(net: Net, beings: Beings, hero: Hero, h: Hands) {
    this.beings = beings; this.hero = hero; this.h = h;
    this.off.push(net.on('vanish', (e: NetEntity) => this.leave(e)), net.on('event', (e: Event) => { if (e.what === What.click) this.clicked = this.t; }));
  }
  dispose(): void { for (const f of this.off) f(); }

  /** Пол под ногами вне поезда; null — лес. */
  ground(x: number, z: number, y: number, w: World | null): string | null {
    for (const [n, a, b, c, d] of FLOORS[this.chapter] ?? []) if (x > a && x < c && z > b && z < d) return n;
    if (this.chapter === 3 && (w?.biome?.shelter ?? 0) > 0.5) return 'step_stone';
    return this.chapter > 1 && w && w.floor(x, z, y) > w.height(x, z) + 0.05 ? 'step_wood' : null;
  }
  /** Звук с сервера, вокруг которого нужна тишина. true — сыграем сами. */
  own(key: string, p: Spot | undefined): boolean {
    if (this.chapter === 2 && key === 'gate') { this.open = true; const q = p && { x: p.x + 4, y: p.y, z: p.z - 45 }; this.h.after(3.4, () => this.h.play('feet', q)); return false; }
    if (this.chapter === 3 && key === 'ctl.breath') { this.h.after(4.8, () => this.h.play('relief')); return false; }
    if (this.chapter !== 5) return false; const q = p && { x: p.x, y: p.y, z: p.z };
    if (key === 'clack') { this.h.still(3.4); this.h.play('clack', q, 1, true); return true; }
    if (key === 'minute') { this.h.still(4.2); this.h.after(2, () => this.h.play('minute', q, 1, true)); return true; }
    return false;
  }
  /** Реплика, после которой молчат. */
  said(key: string, sec: number): void { if (key === 'scene.ch5.tea.1') this.h.still(sec + 3); }

  private leave(e: NetEntity): void {
    this.was.delete(e.id); const a = this.hero.at;
    // Удара нет: лес просто забывает звучать.
    if (this.chapter === 2 && e.typeName === 'mavka' && !this.open && Math.hypot(e.x - a.x, e.z - a.z) < 32) this.h.still(3.2);
  }

  update(dt: number, chapter: number, w: World | null): void {
    if (chapter !== this.chapter) { this.chapter = chapter; this.was.clear(); this.plate = this.open = false; this.drip = this.ice = this.bird = 0; this.t = 0; }
    this.t += dt; if (chapter < 2) return; const { t, h } = this, a = this.hero.at, l = this.beings.list; let guest = false;
    for (let i = 0; i < l.length; i++) {
      const v = l[i]!, e = v.e; if (v.name === 'controller' && chapter === 3) guest = true;
      if (v.name === 'deadtrain') { this.chase(v, t); continue; }
      const lamp = v.name === 'lamp' && v.kind === Kind.build, watch = lamp || v.name === 'vira' || v.name === 'loner' || (chapter === 5 && (v.name === 'controller' || v.name === 'passenger')); if (!watch && v.name !== 'dawn') continue;
      const now = v.name === 'passenger' ? e.target : e.state, old = this.was.get(v.id); this.was.set(v.id, now);
      if (v.name === 'dawn') { if (now > 0) this.birds(now / 100, t); continue; }
      if (old === undefined || old === now) continue; const p = { x: v.x, y: v.y + 1, z: v.z }, up = (b: number): boolean => (now & b) !== 0 && (old & b) === 0, down = (b: number): boolean => (now & b) === 0 && (old & b) !== 0;
      if (lamp) { // щёлкает там, где погасла. Свой выключатель уже щёлкнул в руке
        if ((up(ON) || down(ON)) && t - this.clicked > 0.6 && t - this.lampAt > 0.08 && t > 2) { this.lampAt = t; h.play('click', p, 1.8, down(ON)); }
      } else if (v.name === 'vira' && chapter === 5) { if (up(PHONE)) h.play('phone_up', p); if (down(PHONE)) h.play('phone_down', p); if (down(SITS)) h.play('chair', p); if (up(CUP)) h.play('cup', p); }
      else if (v.name === 'controller') { if (up(BARE)) h.play('cloth', p, 1.6); }
      else if (v.name === 'loner') { if (up(GIVES)) h.play('half', p); }
      else if (v.name === 'passenger' && t - this.rustle > 0.12) { this.rustle = t; h.play('cloth', p, 1.3); } // головы повернулись одна за другой
    }
    const deep = chapter === 3 && !this.hero.frame ? 1 : 0.6;
    if (chapter === 3 && (w?.biome?.shelter ?? 0) > 0.5 && t > this.drip) { // пока идёт проверка, не капает
      if (this.drip && !guest && !h.quiet()) { const q = Math.random() * 6.28, r = 4 + Math.random() * 10; h.play('drip', { x: a.x + Math.sin(q) * r, y: a.y, z: a.z + Math.cos(q) * r }, (0.6 + Math.random() * 0.6) * deep); }
      this.drip = t + 2.5 + Math.random() * 7;
    }
    if (chapter === 2 && !this.plate && !h.quiet() && a.x > 3 && a.x < 26 && a.z > 144 && a.z < 174 && !(a.x > 10.5 && a.x < 17.5 && a.z > 150.5 && a.z < 167.5)) { this.plate = true; h.play('plate', { x: 12.5, y: a.y + 1, z: Math.abs(a.z - 165) > 6 ? 164 : 154 }); }
  }
  /** Чем ближе хвост, тем чаще дрожит стекло. Догнал — темно и ничего не слышно. */
  private chase(v: Seen, t: number): void {
    const m = v.e.value; if (m === 0) { this.h.still(1.5); return; } if (m > 25 || (v.e.state & 1) === 0 || t < this.ice) return;
    const k = m / 25; this.ice = t + 0.9 + 4.6 * k + Math.random() * (0.4 + k); const p = this.h.glass(); if (p) this.h.play('ice_glass', p, 1.1 - 0.6 * k);
  }
  private birds(k: number, t: number): void {
    if (t < this.bird) return; if (this.bird && !this.h.quiet()) { const a = this.hero.at, q = Math.random() * 6.28, r = 18 + Math.random() * 22; this.h.play('bird', { x: a.x + Math.sin(q) * r, y: a.y + 5, z: a.z + Math.cos(q) * r }, 0.5 + 0.5 * k); }
    this.bird = t + 7 - 3.5 * k + Math.random() * 5;
  }
}
