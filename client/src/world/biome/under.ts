/** Под горой ли место: тоннель, залы, галереи, караулка. */
import { nearestS, railAt, type RailPose, type WorldData } from '../data.ts';
import { bareAt, type Shape } from './shape.ts';
export function under(d: WorldData, b: Shape): (x: number, z: number) => boolean {
  const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
  return (x, z) => { const s = nearestS(d.rail, x, z); railAt(d.rail, s, p); return !!bareAt(b, s, Math.hypot(x - p.x, z - p.z)); };
}
