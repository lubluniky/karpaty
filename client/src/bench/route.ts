/**
 * Путь замера поверх настоящей игры с сервером понарошку: вагон → кабина на ходу → лес с фонарём → нападение.
 * Место и взгляд — функция времени отрезка, а не ввода, поэтому каждый запуск идёт одинаково. Типы описаны по месту, чтобы не зависеть от папки game.
 */
import { Do } from '../net/proto.gen.ts';

interface Hero { frame: number; x: number; y: number; z: number; yaw: number; pitch: number; way: number; speed: number; place(f: number, x: number, y: number, z: number, yaw: number, poses: unknown, world: unknown): void }
interface World { height(x: number, z: number): number; point(n: string): { x: number; z: number; yaw: number } | undefined }
export interface App {
  engine: import('../engine/types.ts').Engine; world: World | null; game: { hero: Hero; placed: boolean };
  net: { state: { frames: { x: number; y: number; z: number; yaw: number }[]; train: { s: number; v: number; drive: number; brake: number }; self: { held: number } }; act(a: { do: number; n?: number; id?: number }): void };
}
export interface Leg { name: string; /** доля общего времени */ share: number; /** Поставить поезд; место героя — в place, через пару кадров, когда вагоны уже встали. */ enter(a: App): void; place(a: App): void; /** t — секунды отрезка, k — доля 0–1 */ go(a: App, t: number, k: number, dt: number): void }

const hold = (a: App, slot: number): void => { if (a.net.state.self.held !== slot + 1) a.net.act({ do: Do.equip, n: slot }); };
const run = (a: App, s: number, v: number): void => { const t = a.net.state.train; t.s = s; t.v = v; t.drive = v ? 100 : 0; t.brake = 0; };
const wave = (t: number, every: number): number => Math.sin((t / every) * Math.PI * 2);
const spot = { x: 0, z: 0, yaw: 0 }; let swing = 0;
/** Ноги на земле: шаг ведёт покачивание камеры и рук, как при ходьбе. */
const step = (h: Hero, x: number, y: number, z: number, dt: number): void => { const d = Math.hypot(x - h.x, z - h.z); h.x = x; h.y = y; h.z = z; if (d < 1) { h.way += d / 1.25; h.speed = Math.max(h.speed, d / Math.max(dt, 1e-3)); } };
const outside = (a: App): void => { const p = a.net.state.frames[2]!; spot.yaw = p.yaw; spot.x = p.x + Math.cos(p.yaw) * 6; spot.z = p.z - Math.sin(p.yaw) * 6; a.game.hero.place(0, spot.x, 0, spot.z, p.yaw, a.net.state.frames, a.world); };

export const LEGS: Leg[] = [
  { name: 'вагон', share: 0.24, enter(a) { run(a, 620, 12); }, place(a) { a.game.hero.place(2, 0, 1.05, -3, 0, a.net.state.frames, a.world); hold(a, 3); },
    go(a, t, k, dt) { const h = a.game.hero; step(h, 0, h.y, -3 + 5.6 * Math.min(1, k * 1.4), dt); h.yaw = 0.2 + wave(t, 9) * 1.5; h.pitch = -0.08 + wave(t, 5) * 0.12; } },
  { name: 'кабина', share: 0.24, enter(a) { run(a, 180, 12); }, place(a) { a.game.hero.place(1, 0.55, 1.05, -2.2, 0, a.net.state.frames, a.world); hold(a, 1); },
    go(a, t) { const h = a.game.hero; h.yaw = wave(t, 11) * 0.55; h.pitch = -0.04 + wave(t, 7) * 0.08; } },
  { name: 'лес', share: 0.28, enter(a) { run(a, 120, 0); }, place(a) { outside(a); hold(a, 1); },
    go(a, t, k, dt) { const h = a.game.hero, y = spot.yaw, f = Math.sin(k * Math.PI) * 26, r = 14 + 6 * wave(k, 1), x = spot.x + Math.cos(y) * r * Math.sin(k * Math.PI) + Math.sin(y) * f, z = spot.z - Math.sin(y) * r * Math.sin(k * Math.PI) + Math.cos(y) * f; step(h, x, a.world?.height(x, z) ?? 0, z, dt); h.yaw = y + 0.6 + t * 0.35; h.pitch = -0.02 + wave(t, 6) * 0.14; } },
  { name: 'нападение', share: 0.24, enter(a) { run(a, 120, 0); }, place(a) { outside(a); hold(a, 0); swing = 0; },
    go(a, t) { const h = a.game.hero; h.yaw = spot.yaw + wave(t, 8) * 2.4; h.pitch = -0.05; if (t > swing) { swing = t + 0.8; a.net.act({ do: Do.attack }); } } },
];
