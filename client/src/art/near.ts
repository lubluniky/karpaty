/** Вещи у самых глаз: фонарь в полуметре выжигает кожу добела. Прямой свет для них поджимаем, форма и цвет остаются. */
import type { Material, MeshStandardMaterial, Object3D, Mesh } from 'three';
import { swap } from './surface.ts';

const made = new WeakMap<Material, Material>();
/** Блик ткани и кожи давим сильнее, чем блик металла: иначе в своём же луче горчичный рукав кремовый. */
const GLINT: Record<string, string> = { jacket: '14.0', hands: '7.0' };
const SOFT = (k: string) => `#include <lights_fragment_end>
{ vec3 d = reflectedLight.directDiffuse, s = reflectedLight.directSpecular;
  reflectedLight.directDiffuse = d / ( 1.0 + 7.0 * max( d.r, max( d.g, d.b ) ) ); reflectedLight.directSpecular = s / ( 1.0 + ${k} * max( s.r, max( s.g, s.b ) ) ); }`;
export function near(root: Object3D, tint?: Record<string, number>): void {
  root.traverse((o) => { const m = o as Mesh; if (!m.isMesh || Array.isArray(m.material) || m.userData.near) return; m.userData.near = true; m.material = soft(m.material, tint); });
}
function soft(src: Material, tint?: Record<string, number>): Material {
  const c = tint?.[src.name]; let m = c === undefined ? made.get(src) : undefined; if (m || !(src as MeshStandardMaterial).isMeshStandardMaterial) return m ?? src;
  const k = GLINT[src.name] ?? '3.0', s = m = src.clone(), old = src.onBeforeCompile, key = src.customProgramCacheKey(); if (c !== undefined) (s as MeshStandardMaterial).color.set(c); else made.set(src, s);
  s.onBeforeCompile = (p, r) => { old.call(src, p, r); p.fragmentShader = swap(p.fragmentShader, [['#include <lights_fragment_end>', SOFT(k)]]); };
  s.customProgramCacheKey = () => `${key}-near${k}`; return s;
}
