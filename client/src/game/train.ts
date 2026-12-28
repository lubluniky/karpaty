/** Поезд как система отсчёта: размеры из data/train.json, перевод координат, столкновения внутри и снаружи. */
import raw from '@data/train.json';
import { clamp, smooth } from './math.ts';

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

/** Бра у стола в пассажирском вагоне (2): в модели оно одно погашено. Сюда ставят запасную лампу главы 3, место знает и сервер: data/chapters/ch3.json, lamp.sconce. */
export const SCONCE = [-1.025, 2.55, 0] as const;
/** Свободное место на лавке рядом с тем, кто сидит в mx от середины вагона: у окна или у прохода, как в server/internal/rules/seat.go. */
export const beside = (bx: number, mx: number): number => Math.sign(bx) * (Math.abs(mx) > 0.72 ? 0.51 : 0.93);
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
/** Лавка сбоку: спинка от прохода до стены и боковина у прохода. Полтолщины вдоль вагона, верх над полом, от и до по ширине, м. Числа из assets/models/src/wagon/car.py, bench. */
const BENCH = [[0.05, 1.145, 0.3, 1.2], [0.09, 1.04, 0.3, 1.2], [0.13, 0.8, 0.3, 1.2], [0.455, 0.65, 0.28, 0.32]] as const;
/** Закрывает ли лавка точку b от глаз в a. Обе в осях вагона f. Сиденье не считаем: что закатилось под него, видно плохо, но взять можно. */
export function backed(f: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const c = car(f), l = SEATS[f - 1]; if (!c || !l) return false;
  for (let i = 0; i < l.length; i++) {
    const z = l[i]!.z, s = Math.sign(l[i]!.x); if (Math.min(az, bz) > z + 0.46 || Math.max(az, bz) < z - 0.46) continue;
    for (let k = 0; k < BENCH.length; k++) {
      const [w, h, from, to] = BENCH[k]!, top = c.floor + h; if (k === 3 && by < c.floor + 0.4) continue;
      if (Math.abs(bz - z) < w && by < top && bx * s > from && bx * s < to) continue; // вещь прижата к самой лавке
      U = 0; V = 1; slab(az - z, bz - az, -w, w); slab(ay, by - ay, -9, top); slab(ax * s, (bx - ax) * s, from, to); if (U < V) return true;
    }
  }
  return false;
}
/** Какая часть отрезка, от U до V, лежит между двумя плоскостями. */
let U = 0, V = 1;
function slab(a: number, d: number, lo: number, hi: number): void {
  if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) V = -1; return; } const p = (lo - a) / d, q = (hi - a) / d; U = Math.max(U, Math.min(p, q)); V = Math.min(V, Math.max(p, q));
}

/** Где рисовать напарника в проходе. Герою у лавки можно встать в 0,28 м от середины, а плечо и рука шире: рукав входит в торец. Поэтому рисунок у самой лавки жмётся к середине, место по правилам прежнее. */
export function aisle(f: number, x: number, z: number): number {
  const l = SEATS[f - 1], a = Math.abs(x); if (!l || a <= SLIM || a > 0.5) return x; let k = 0;
  for (let i = 0; i < l.length; i++) { const q = l[i]!; if (q.x * x > 0) k = Math.max(k, 1 - smooth(0.24, 0.62, Math.abs(z - q.z))); }
  return x - Math.sign(x) * (a - SLIM) * k * (1 - smooth(0.32, 0.5, a));
}
const SLIM = 0.05;

/** Узкие места: ось прохода (z или x), середина поперёк, где узкое начинается и кончается вдоль, на сколько телу можно сойти с середины. */
interface Pass { z: boolean; mid: number; a: number; b: number; s: number }
const PASS: Pass[][] = TRAIN.frames.map((f) => {
  const l: Pass[] = [], add = (z: boolean, mid: number, a: number, b: number, half: number) => l.push({ z, mid, a, b, s: half - BODY - 0.02 }), has = (z: number) => f.walls.filter((w) => w[1] === z && w[3] === z);
  // Стена поперёк вагона с дырой посередине — дверь: косяки берём у самой стены.
  for (const z of new Set(f.walls.filter((w) => w[1] === w[3]).map((w) => w[1]))) { const w = has(z), r = Math.min(...w.map((q) => q[0]).filter((x) => x > 0)), m = Math.max(...w.map((q) => q[2]).filter((x) => x < 0)); if (r - m < 1.2) add(true, (r + m) / 2, z, z, (r - m) / 2); }
  // Кабина: коридор между ящиками и две боковые двери, там же сходят на землю.
  if (f.id === 'loco') { add(true, 0, -3.3, -2.55, 0.375); for (const q of f.steps) { const x = Math.sign(q.x); add(false, q.to[1], x, x, 0.3); } }
  for (const q of f.fittings) { const h = q.id === 'bench' ? 0.18 : q.id === 'chest' || q.id === 'workbench' ? 0.35 : 0; if (h) add(true, 0, q.at[2] - h, q.at[2] + h, 0.52); }
  return l;
});
/** Как рано начинаем заводить в проём, м, и какой угол к нему ещё считаем «иду туда» (косинус 50°). */
const EARLY = 0.6, TOWARD = 0.64;
/** Идёт в проём мимо середины или наискосок: заводим внутрь вместо упора в косяк. Быстрее шага вбок не несём; кто идёт вдоль стены, того не трогаем. */
function guide(f: number, x: number, z: number, dx: number, dz: number, out: { x: number; z: number }): void {
  const l = PASS[f - 1]!, go = Math.hypot(dx, dz); out.x = dx; out.z = dz; if (go < 1e-5) return;
  // Лавка вплотную к двери: оба прохода рядом, слушаемся того, что уже.
  let room = 9, p: Pass | null = null;
  for (let i = 0; i < l.length; i++) {
    const q = l[i]!, u = q.z ? z : x, d = q.z ? dz : dx; if (Math.abs(d) < go * TOWARD) continue;
    const far = d > 0 ? q.a - u : u - q.b; if (far < q.a - q.b - 0.01 || far > EARLY || Math.abs((q.z ? x : z) - q.mid) > q.s + 0.32 + Math.max(0, far)) continue;
    // У боковой двери кабины спереди рация и тормоз: машинист у котла стоит в 38 см от середины проёма и шагает к ним вбок, его не тянем. Сзади запас чуть больше.
    if (!q.z) { const aim = z - q.mid + dz / Math.abs(d) * Math.max(0.2, far - BODY), half = q.s + BODY; if (aim > half + 0.06 || aim < -half - 0.15) continue; }
    const r = q.s + Math.max(0, far - BODY); if (r < room) { room = r; p = q; }
  }
  if (!p) return;
  const w = (p.z ? x : z) - p.mid, d = p.z ? dx : dz, to = clamp(clamp(w + d, -room, room), w - go * 0.8, w + go * 0.8) - w;
  if (p.z) out.x = to; else out.z = to;
}

/** Шаг внутри вагона. roof — ходим по крыше. */
export function slideInside(f: number, x: number, z: number, dx: number, dz: number, roof: boolean, out: { x: number; z: number }): void {
  const d = car(f)!;
  if (roof) { const c = d.half - 0.12; out.x = clamp(x + dx, -c, c); out.z = clamp(z + dz, -d.len / 2 + 0.25, d.len / 2 - 0.25); return; }
  // На 15 кадрах бегом выходит 0,36 м за кадр, больше тела: целым шагом перескочили бы стенку. Идём долями.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (BODY * 0.5))); out.x = x; out.z = z;
  for (let i = 0; i < n; i++) { guide(f, out.x, out.z, dx / n, dz / n, G); nudge(f, d, out.x, out.z, G.x, G.z, out); }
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
const L: V3 = { x: 0, y: 0, z: 0 }, G = { x: 0, z: 0 };

/** Ось тела на лестнице от плоскости перекладин, м: на столько вперёд тянутся руки в клипе climb. */
export const ARM = 0.28;
/** За какую лестницу вагона f держится тот, кто полез из x, y, z. Внутренняя за торцевой стеной, с площадки до неё не достать; с крыши — та, чей верх ближе. */
export function ladderAt(f: number, x: number, y: number, z: number): Ladder | null {
  const d = car(f); if (!d) return null; const above = y > d.roof - 1; let best = 1e9, out: Ladder | null = null;
  for (const q of d.ladders) { if (!above && Math.abs(z) < 4.3 !== (q.shaft !== undefined)) continue; const k = above ? Math.hypot(x - q.top[0], z - q.top[1]) : Math.hypot(x - q.x, z - q.z); if (k < best) { best = k; out = q; } }
  return out;
}
/** Где стоит тело на лестнице и куда смотрит: внутри вагона под люком, снаружи — за торцом, лицом к вагону. */
export function rungs(q: Ladder, out: { x: number; z: number; yaw: number }): void {
  if (q.shaft) { out.x = q.shaft[0]; out.z = q.shaft[1]; out.yaw = Math.atan2(q.x - out.x, q.z - out.z); return; }
  const s = Math.sign(q.z); out.x = q.x; out.z = q.z + s * ARM; out.yaw = s > 0 ? Math.PI : 0;
}
