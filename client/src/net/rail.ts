/** Путь и вагоны на нём. Близнец server/internal/game/rail.go: одни и те же числа. */
export const RAIL_STEP = 4;
export interface RailPoint { x: number; y: number; z: number; /** по ходу */ yaw: number; /** уклон, dy/ds */ grade: number }
/** Часть поезда из data/train.json, frames[]. Её середина в s + offset. */
export interface Car { id: string; len: number; half: number; offset: number; bogies: number; floor: number; roof: number }
/** Где стоит система отсчёта. Для three: rotation.set(-pitch, yaw, 0, 'YXZ'). */
export interface Pose { x: number; y: number; z: number; yaw: number; /** нос вверх */ pitch: number }
export interface Place { x: number; y: number; z: number }

export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
export const railLength = (rail: ArrayLike<number>) => (rail.length / 3 - 1) * RAIL_STEP;

/** Место на рельсах в s метрах от начала; за концами путь продолжается по прямой. rail: x, y, z через 4 м. */
export function railAt(rail: ArrayLike<number>, s: number, out: RailPoint): RailPoint {
  const n = rail.length / 3 - 1, i = Math.max(0, Math.min(n - 1, Math.floor(s / RAIL_STEP))), t = s / RAIL_STEP - i, q = t < 0 ? 0 : t > 1 ? 1 : t;
  const b = i * 3, c = b + 3;
  let dx = 0, dy = 0, dz = 0;
  for (let k = 0; k < 3; k++) {
    const p1 = rail[b + k]!, p2 = rail[c + k]!, p0 = i > 0 ? rail[b - 3 + k]! : 2 * p1 - p2, p3 = i < n - 1 ? rail[c + 3 + k]! : 2 * p2 - p1;
    const m0 = (p2 - p0) / 2, m1 = (p3 - p1) / 2, w = 3 * (p2 - p1) - 2 * m0 - m1, u = m0 + m1 - 2 * (p2 - p1);
    const g = m0 + q * (2 * w + 3 * u * q), v = p1 + q * (m0 + q * (w + q * u)) + g * (t - q);
    if (k === 0) { out.x = v; dx = g; } else if (k === 1) { out.y = v; dy = g; } else { out.z = v; dz = g; }
  }
  out.yaw = Math.atan2(dx, dz);
  out.grade = dy / (Math.hypot(dx, dz) || 1);
  return out;
}

const a: RailPoint = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, b: RailPoint = { ...a };
/** Где вагон, когда голова поезда в s. */
export function carPose(rail: ArrayLike<number>, car: Car, s: number, out: Pose): Pose {
  railAt(rail, s + car.offset + car.bogies / 2, a);
  railAt(rail, s + car.offset - car.bogies / 2, b);
  const dx = a.x - b.x, dz = a.z - b.z;
  out.x = (a.x + b.x) / 2; out.y = (a.y + b.y) / 2; out.z = (a.z + b.z) / 2;
  out.yaw = Math.atan2(dx, dz);
  out.pitch = Math.atan2(a.y - b.y, Math.hypot(dx, dz));
  return out;
}
/** Из вагона в мир. */
export function toWorld(p: Pose, x: number, y: number, z: number, out: Place): void {
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch), f = z * cp - y * sp;
  out.x = p.x + x * cy + f * sy; out.y = p.y + z * sp + y * cp; out.z = p.z + f * cy - x * sy;
}
/** Из мира в вагон. */
export function toLocal(p: Pose, x: number, y: number, z: number, out: Place): void {
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.pitch), cp = Math.cos(p.pitch);
  const dx = x - p.x, dy = y - p.y, dz = z - p.z, f = dx * sy + dz * cy;
  out.x = dx * cy - dz * sy; out.y = dy * cp - f * sp; out.z = f * cp + dy * sp;
}
