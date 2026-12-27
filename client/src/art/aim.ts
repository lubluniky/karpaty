import { type Quaternion, Vector3 } from 'three';

const FACE = new Vector3(0, 0, 1);
/** Доворот головы лицом на цель: at — точка в осях самой головы, лицо смотрит по +z. Кратчайшая дуга, поэтому завал на плечо остаётся. Дальше max радиан голова не идёт. Портит at. */
export function faceTo(out: Quaternion, at: Vector3, max: number): Quaternion {
  if (at.lengthSq() < 1e-6) return out.identity();
  out.setFromUnitVectors(FACE, at.normalize()); const a = 2 * Math.acos(Math.min(1, Math.abs(out.w)));
  if (a > max) { const s = Math.sin(max / 2) / Math.sin(a / 2), w = out.w < 0 ? -s : s; out.set(out.x * w, out.y * w, out.z * w, Math.cos(max / 2)); }
  return out;
}
