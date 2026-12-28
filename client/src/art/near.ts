/** Вещи у самых глаз: фонарь в полуметре выжигает кожу добела. Прямой свет для них поджимаем, форма и цвет остаются. */
import { ShaderChunk, type Material, type MeshStandardMaterial, type Object3D, type Mesh } from 'three';
import { swap } from './surface.ts';

const made = new WeakMap<Material, Material>();
/** Чем деталь была до нас. Модель рук одна на всех: куртку перекрашиваем от исходного материала, иначе остаётся цвет первой. */
const raw = new WeakMap<Mesh, Material>();
const SOFT = `#include <lights_fragment_end>
{ vec3 d = reflectedLight.directDiffuse, s = reflectedLight.directSpecular, e = d / max( diffuseColor.rgb, vec3( 0.04 ) ); // поджимаем свет, а не цвет: иначе синяя куртка в луче белеет
  reflectedLight.directDiffuse = d / ( 1.0 + 3.0 * max( e.r, max( e.g, e.b ) ) ); reflectedLight.directSpecular = s / ( 1.0 + 3.0 * max( s.r, max( s.g, s.b ) ) ); }`;
/** Палец к краю темнеет, как в щели между соседями: при ровном свете кабины кулак иначе похож на варежку. */
const EDGE = `
{ float k = mix( 0.34, 1.0, smoothstep( 0.05, 0.72, saturate( dot( geometryNormal, geometryViewDir ) ) ) ); reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k; }`;
/** Стали у глаз нечего отражать, и полотно пилы чернело, как вырезанное из бумаги. Отсвет комнаты считаем сами: светлее там, где плоскость глядит на потолок и лампу. */
const SHEEN = `
{ float hi = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), own = smoothstep( 0.45, 0.65, 1.0 - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) / max( hi, 0.01 ) ); // латунь и медь отражают в свой цвет, сталь — серым
  vec3 r = reflect( - geometryViewDir, geometryNormal ); float q = ( vViewPosition.x * 1.1 - vViewPosition.y * 0.5 + 0.16 ) * 4.5, k = 0.22 + 1.3 * smoothstep( -0.35, 0.80, r.y + 0.55 * r.x ) + 1.5 * exp( - q * q ); reflectedLight.indirectSpecular += irradiance * min( 1.0, metalnessFactor * 2.2 ) * mix( vec3( 0.30 ), diffuseColor.rgb, mix( 0.35, 1.0, own ) ) * k * ( 1.0 - 0.5 * roughnessFactor ); }`;
/** Ткань и кожа рассеивают свет: он заходит за край складки. Без этого поджатый свет режет рукав на рыжее и чёрное. */
const WRAP = new Set(['jacket', 'hands']), /** Белое в ладони лицом к глазам: без рассеянного света бинт и циферблат темнее пальцев. */ PALE = new Set(['gauze', 'watch']), PARS = '#include <lights_physical_pars_fragment>';
/** Рассеянный край фонаря: линза в полуметре, и рука чуть в стороне от луча не бывает чёрной, пока соседняя светлая. Конус для дальнего прежний. */
const SPILL = '#include <lights_pars_begin>';
const spill = (): string => swap(ShaderChunk.lights_pars_begin, [['float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );', 'float spotAttenuation = max( getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos ), 0.6 * smoothstep( 0.45, 0.92, angleCos ) * step( dot( lVector, lVector ), 1.0 ) );']]);
/** Свой фонарь ближе метра тени на руки не кладёт: в карте теней ладонь — десяток точек, и край выходил рваным. Рисунок луча тоже: у края он чёрный и обрезан по квадрату. */
const CLEAN = '#include <lights_fragment_begin>';
const clean = (): string => swap(ShaderChunk.lights_fragment_begin, [['( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ]', '( directLight.visible && receiveShadow && distance( spotLight.position, geometryPosition ) > 1.0 ) ? getShadow( spotShadowMap[ i ]'],
  ['inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );', 'inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) ) && distance( spotLight.position, geometryPosition ) > 1.0;']]);
const wrap = (): string => swap(ShaderChunk.lights_physical_pars_fragment, [['reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + 0.5 ) / 1.5 ) * directLight.color * diffuseBRDF']]);
export function near(root: Object3D, tint?: Record<string, number>): void {
  root.traverse((o) => { const m = o as Mesh; if (!m.isMesh || Array.isArray(m.material)) return; let src = raw.get(m); if (src && !tint) return; if (!src) raw.set(m, (src = m.material)); m.material = soft(src, tint, PALE.has(root.name)); });
}
function soft(src: Material, tint?: Record<string, number>, pale = false): Material {
  const c = tint?.[src.name]; let m = c === undefined ? made.get(src) : undefined; if (m || !(src as MeshStandardMaterial).isMeshStandardMaterial) return m ?? src;
  const w = WRAP.has(src.name), s = m = src.clone(), old = src.onBeforeCompile, key = src.customProgramCacheKey(); if (c !== undefined) (s as MeshStandardMaterial).color.set(c); else made.set(src, s); if (!w) (s as MeshStandardMaterial).metalness *= 0.45; if (src.name === 'jacket') (s as MeshStandardMaterial).normalScale.multiplyScalar(0.65); /* складки есть и в сетке */ if (src.name === 'hands') (s as MeshStandardMaterial).normalScale.multiplyScalar(1.5);
  s.onBeforeCompile = (p, r) => { old.call(src, p, r); p.fragmentShader = swap(p.fragmentShader, [['#include <lights_fragment_end>', src.name === 'hands' ? SOFT + EDGE : w ? SOFT : SOFT + SHEEN], [SPILL, spill()], [CLEAN, clean()], ...(w || pale ? [[PARS, wrap()] as const] : [])]); };
  s.customProgramCacheKey = () => `${key}-near${w ? '-w' : pale ? '-p' : ''}${src.name === 'hands' ? '-e' : ''}`; return s;
}
