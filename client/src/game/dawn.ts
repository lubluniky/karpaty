/** Рассвет последней главы. Одно число 0–100: небо, даль, настроение, свет в окнах. Меньше нуля — его нет. */
import type { Vector3 } from 'three';
import { setMood } from '../engine/mood/index.ts';
import { shared } from '../engine/shared.ts';
import type { Engine } from '../engine/types.ts';
import type { World } from '../world/types.ts';
import type { Air } from '../world/air/index.ts';
import { SUNUP, type Sky } from '../world/sky/index.ts';
import { Lamp } from './lamps.ts';
import type { Hero } from './hero.ts';
import type { Rolling } from './trainview.ts';

/** Откуда солнце: справа по ходу, над долиной, чуть впереди. */
const YAW = -1.25;
/** Прожектор-солнце стоит в стольких метрах и освещает круг вокруг героя. */
const FAR = 90, WIDE = 11, POWER = 7, INSIDE = 42, CAB = 20;
const ss = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Dawn {
  /** Что на экране сейчас, 0–100; −1 — ночь. */ now = -1;
  private readonly sun: Lamp; private sky: Sky | null = null; private air: Air | null = null; private shown = -2; private warm = 0;
  constructor(private readonly engine: Engine, private readonly roll: Rolling) {
    this.sun = new Lamp(engine, 'spot'); Object.assign(this.sun, { sun: true, color: 0xffb878, key: 3, soft: 0.35, range: 260, angle: Math.atan(WIDE / FAR) });
  }
  world(w: World | null, air: Air | null): void { this.air = air; this.sky = w?.sky ?? null; this.now = -1; this.shown = -2; this.warm = 0; }

  /** goal — число с сервера. Идёт к нему ровно; далеко или впервые — встаёт сразу. */
  update(dt: number, goal: number, hero: Hero): void {
    const jump = goal < 0 || this.now < 0 || Math.abs(goal - this.now) > 6;
    if (jump) this.now = goal; else { const d = goal - this.now; this.now += Math.sign(d) * Math.min(Math.abs(d), dt * Math.max(2, Math.abs(d) * 2)); }
    if (this.now !== this.shown) this.show(jump);
    const l = this.sun, k = this.now / 100, m = shared.uMoon.value, sunup = this.now >= 0 ? ss(SUNUP, 0.9, k) : 0;
    // Первая тень от солнца собирает шейдеры, это заметный рывок. Делаем его в начале главы, еле светя, а не в миг восхода.
    const heat = this.now >= 0 && this.warm < 0.6; if (heat) this.warm += dt; const on = heat ? Math.max(sunup, 0.004) : sunup;
    if (on > 0) {
      // В вагоне круг света держится за вагон, на улице идёт за героем.
      const c = hero.at as Vector3; l.dir.set(-m.x, -m.y, -m.z).normalize(); l.pos.set(c.x, c.y + 1, c.z).addScaledVector(l.dir, -FAR);
    }
    l.goal = on * (hero.frame > 0 && !hero.roof ? (hero.frame === 1 ? CAB : INSIDE) : POWER) * FAR ** 1.5; if (jump) l.intensity = l.goal; l.update(dt, 4);
    // Пятна в салоне ярче честных, а туман за окном от этого гореть не должен.
    if (this.air && l.intensity > 0) this.air.look.sun[0] = 0.0025 * Math.min(1, on * POWER * FAR ** 1.5 / l.intensity);
  }
  private show(jump: boolean): void {
    if (this.now >= 0 && this.shown < 0) this.sky?.setDawn(YAW); // в других главах сторону зари задаёт файл места
    this.shown = this.now; const e = this.engine, k = this.now / 100; this.sky?.rise(this.now < 0 ? null : k);
    if (this.now < 0) { e.night = 1; this.roll.dryness(0, false); return; }
    e.night = 1 - 0.95 * ss(0, 0.9, k); setMood(e, 'terminus', 1); setMood(e, 'dawn', k); if (this.air) e.mood.beams = 0; // луч рисует воздух, второй раз не нужен
    this.roll.dryness(ss(0.05, 0.5, k), jump);
    for (const s of this.roll.saloons.values()) s.daylight(ss(0.1, 0.75, k));
  }
  dispose(): void { this.sun.dispose(); this.sky?.rise(null); }
}
