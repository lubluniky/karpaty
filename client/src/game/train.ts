/** Поезд как система отсчёта: размеры из data/train.json, перевод координат, столкновения внутри и снаружи. */
import raw from '@data/train.json';
import { clamp } from './math.ts';

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number }
export interface V3 { x: number; y: number; z: number }
export interface Step { id: string; x: number; z: number; r: number; to: [number, number] }
/** Подъём на крышу. shaft — лестница внутри вагона: лезут прямо под люк, а foot — где встают, спустившись. */
export interface Ladder { id: string; x: number; z: number; r: number; top: [number, number]; shaft?: [number, number]; foot?: [number, number] }
export interface Room { id: string; x: [number, number]; z: [number, number]; roofed: boolean }
export interface Spot { id: string; at: [number, number, number]; yaw: number }
export interface FrameDef {
  id: string; len: number; half: number; offset: number; bogies: number; floor: number; roof: number;
  rooms: Room[]; walls: [number, number, number, number][];
  windows?: { id: string; x: number; y: number; z: number; w: number; h: number }[];
  doors?: { id: string; x: number; z: number; w: number; yaw: number }[];
  steps: Step[]; ladders: Ladder[];
  fittings: Spot[]; mounts?: { id: string; for: string[]; at: [number, number, number] }[];
}
export const TRAIN = raw as unknown as { gauge: number; gap: number; maxSpeed: number; outrun: number; frames: FrameDef[]; board: { reach: number; maxSpeed: number; fall: number } };
/** Номер frame из сети: 1 паровоз, 2 и дальше вагоны; 0 — мир. */
export const car = (f: number): FrameDef | undefined => TRAIN.frames[f - 1];
export const CARS = TRAIN.frames.length;

export function toWorld(p: Pose, x: number, y: number, z: number, out: V3): V3 {
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), f = z * cp - y * sp;
  out.x = p.x + x * cy + f * sy; out.y = p.y + y * cp + z * sp; out.z = p.z - x * sy + f * cy; return out;
}
export function toLocal(p: Pose, wx: number, wy: number, wz: number, out: V3): V3 {
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), dx = wx - p.x, dy = wy - p.y, dz = wz - p.z, f = dx * sy + dz * cy;
  out.x = dx * cy - dz * sy; out.y = dy * cp - f * sp; out.z = f * cp + dy * sp; return out;
}
/** Место вагона по двум тележкам (для заглушки сети; настоящая считает сама): rail(s) пишет точку пути. */
export function placeCar(def: FrameDef, s: number, rail: (s: number, out: V3) => void, out: Pose): void {
  rail(s + def.offset + def.bogies / 2, A); rail(s + def.offset - def.bogies / 2, C);
  const dx = A.x - C.x, dy = A.y - C.y, dz = A.z - C.z;
  out.x = (A.x + C.x) / 2; out.y = (A.y + C.y) / 2; out.z = (A.z + C.z) / 2; out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
const A: V3 = { x: 0, y: 0, z: 0 }, C: V3 = { x: 0, y: 0, z: 0 };

/** Лавки: с какого числа в SOLID идут три боковины и где середина. */
const SEATS: { at: number; x: number; z: number }[][] = TRAIN.frames.map(() => []);
/** Стены и мебель отрезками: x1, z1, x2, z2. */
export const SOLID: readonly Float32Array[] = TRAIN.frames.map((f, k) => {
  const l = f.walls.map((w) => [...w]);
  for (const q of f.fittings) if (q.id === 'bench') { const [x, , z] = q.at, i = Math.sign(-x) || 1; SEATS[k]!.push({ at: l.length * 4, x: x - i * 0.05, z }); l.push([x - i * 0.3, z - 0.18, x + i * 0.2, z - 0.18], [x - i * 0.3, z + 0.18, x + i * 0.2, z + 0.18], [x + i * 0.2, z - 0.18, x + i * 0.2, z + 0.18]); }
    else if (q.id === 'chest' || q.id === 'workbench') { const [x, , z] = q.at, i = Math.sign(-x) || 1; l.push([x + i * 0.18, z - 0.35, x + i * 0.18, z + 0.35]); }
  return new Float32Array(l.flat());
});
export const BODY = 0.24;

/** Шаг внутри вагона. roof — ходим по крыше. */
export function slideInside(f: number, x: number, z: number, dx: number, dz: number, roof: boolean, out: { x: number; z: number }): void {
  const d = car(f)!;
  if (roof) { const c = d.half - 0.12; out.x = clamp(x + dx, -c, c); out.z = clamp(z + dz, -d.len / 2 + 0.25, d.len / 2 - 0.25); return; }
  // На 15 кадрах бегом выходит 0,36 м за кадр, больше тела: целым шагом перескочили бы стенку. Идём долями.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (BODY * 0.5))); out.x = x; out.z = z;
  for (let i = 0; i < n; i++) nudge(f, d, out.x, out.z, dx / n, dz / n, out);
}
/** Сколько до края лавки, 0 — внутри неё. */
const off = (q: { x: number; z: number }, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - q.x) - 0.25), Math.max(0, Math.abs(z - q.z) - 0.18));
function nudge(f: number, d: FrameDef, x: number, z: number, dx: number, dz: number, out: { x: number; z: number }): void {
  let px = x + dx, pz = z + dz;
  const s = SOLID[f - 1]!, seats = SEATS[f - 1]!;
  // Встаёт с лавки: боковины держали бы внутри. Пока герой в ней и уходит прочь, она не мешает.
  let free = -99; for (let i = 0; i < seats.length; i++) { const q = seats[i]!, was = off(q, x, z); if (was < BODY && off(q, px, pz) >= was) free = q.at; }
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < s.length; i += 4) {
    if (i >= free && i < free + 12) continue;
    const ax = s[i]!, az = s[i + 1]!, bx = s[i + 2]! - ax, bz = s[i + 3]! - az, l = bx * bx + bz * bz, t = l > 0 ? clamp(((px - ax) * bx + (pz - az) * bz) / l, 0, 1) : 0;
    let ex = px - ax - bx * t, ez = pz - az - bz * t; const q = ex * ex + ez * ez;
    if (q >= BODY * BODY) continue;
    const e = Math.sqrt(q);
    // Стоим ровно на стене: выталкиваем туда, откуда пришли.
    if (e < 1e-4) { ex = x - px; ez = z - pz; const k = Math.hypot(ex, ez) || 1; px += ex / k * BODY; pz += ez / k * BODY; continue; }
    px += ex / e * (BODY - e); pz += ez / e * (BODY - e);
  }
  // Пол есть только в комнатах: у открытого борта останавливаемся, сойти можно лишь у подножки.
  const rooms = d.rooms; let lo = 1e9, hi = -1e9, hit: Room | null = null;
  for (let i = 0; i < rooms.length; i++) { const r = rooms[i]!; lo = Math.min(lo, r.z[0]); hi = Math.max(hi, r.z[1]); if (pz >= r.z[0] - 0.12 && pz <= r.z[1] + 0.12 && !hit) hit = r; }
  pz = clamp(pz, lo + 0.12, hi - 0.12);
  const r = hit ?? rooms[0]!; px = clamp(px, r.x[0] + 0.12, r.x[1] - 0.12);
  out.x = px; out.z = pz;
}

/** Снаружи поезд — ящики: выталкивает из-под бортов. true, если задел. */
export function pushOutside(poses: readonly Pose[], p: { x: number; z: number }, y: number, r: number): boolean {
  let hit = false;
  for (let f = 1; f <= CARS; f++) {
    const q = poses[f], d = car(f); if (!q || !d || Math.abs(p.x - q.x) + Math.abs(p.z - q.z) > 14) continue;
    toLocal(q, p.x, y, p.z, L); if (L.y > d.roof) continue;
    const hx = d.half + r, hz = d.len / 2 + r; if (Math.abs(L.x) >= hx || Math.abs(L.z) >= hz) continue;
    if (hx - Math.abs(L.x) < hz - Math.abs(L.z)) L.x = Math.sign(L.x || 1) * hx; else L.z = Math.sign(L.z || 1) * hz;
    toWorld(q, L.x, L.y, L.z, L); p.x = L.x; p.z = L.z; hit = true;
  }
  return hit;
}
const L: V3 = { x: 0, y: 0, z: 0 };
