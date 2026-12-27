/**
 * Одна поверхность на весь поезд, станции и постройки: массив сканов, слой записан в вершине.
 * Цвет вершины: rgb — оттенок и грязь, a — номер слоя / 255. uv — в плитках скана, uv1 — карта света (R лампы, G улица, B огонь, A затенение).
 */
import { MeshStandardMaterial, NoColorSpace, RepeatWrapping, ShaderChunk, SRGBColorSpace, Vector3, type CompressedArrayTexture, type Texture } from 'three';
import { uRainWet } from '../world/wet/knob.ts';

export interface SurfaceSet { name: string; color: CompressedArrayTexture; nrm: CompressedArrayTexture; layers: string[]; /** Номер слоя в вершине → место в массиве: в файл набора идут только слои, которые кто-то читает (keep в tools/tex/sets.mjs). */ slots: number[] }
export interface SurfaceOptions {
  lightMap?: Texture | null;
  /** Чему равна единица в каждом канале карты света. Пишет bl.export в json рядом с моделью. */
  scale?: readonly number[];
  /** 0–1, насколько всё мокрое без дождя: темнее и глаже. Менять можно на ходу: material.userData.wet.value. */
  wet?: number;
  /** 0–1, сколько прибавит дождь, ручка общая: world/wet/knob.ts. Под крышей оставляем 0. */
  rain?: number;
}

/** Сколько номеров слоёв знает шейдер. */
const SLOTS = 24;
export function surfaceSet(name: string, color: CompressedArrayTexture, nrm: CompressedArrayTexture, layers: string[], anisotropy: number, slots?: readonly number[]): SurfaceSet {
  if ((slots ?? layers).length > SLOTS) throw new Error(`surface: в наборе ${name} больше ${SLOTS} слоёв`);
  for (const t of [color, nrm]) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = anisotropy; t.needsUpdate = true; }
  color.colorSpace = SRGBColorSpace; nrm.colorSpace = NoColorSpace; return { name, color, nrm, layers, slots: Array.from({ length: SLOTS }, (_, i) => (slots ? Math.max(0, slots[i] ?? 0) : i)) };
}

/** Движок читает карту как sqrt(свет / 4), Blender отдаёт яркость белой стены, то есть свет / π. Множитель до возведения в квадрат. */
const toEngine = (s = 1): number => Math.sqrt((s * Math.PI) / 4);
const TEXEL = 'vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );';

/** У металла нет рассеянного света, и без лампы рядом он чёрный. Даём ему отражение комнаты из той же карты света: сверху светлее, чем снизу, поэтому труба остаётся круглой. */
const METAL = `
#if defined( USE_LIGHTMAP ) && defined( RE_IndirectSpecular )
{ vec3 r = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ); float h = 0.5 + 0.5 * r.y; radiance += lightMapIrradiance * metalnessFactor * ( 0.09 + 0.30 * h * h ); }
#endif`;

export function surfaceMaterial(set: SurfaceSet, o: SurfaceOptions = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true }), s = o.scale ?? [1, 1, 1], wet = { value: o.wet ?? 0 };
  const u = { uSurfColor: { value: set.color }, uSurfNrm: { value: set.nrm }, uSurfSlot: { value: set.slots }, uSurfWet: wet, uRainWet, uSurfRain: { value: o.rain ?? 0 }, uSurfDull: { value: set.layers.indexOf('coal') }, uSurfBake: { value: new Vector3(toEngine(s[0]), toEngine(s[1]), toEngine(s[2])) } };
  if (o.lightMap) { o.lightMap.channel = 1; o.lightMap.colorSpace = NoColorSpace; m.lightMap = o.lightMap; }
  m.name = `surf-${set.name}`; m.userData.wet = wet;
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, u);
    p.vertexShader = swap(p.vertexShader, [
      ['#include <common>', `#include <common>\nflat varying float vLayer;\nvarying vec2 vTile;\nuniform float uSurfSlot[${SLOTS}];`],
      ['#include <uv_vertex>', `#include <uv_vertex>\nvLayer = uSurfSlot[ min( int( color.a * 255.0 + 0.5 ), ${SLOTS - 1} ) ];\nvTile = uv;`],
    ]);
    p.fragmentShader = swap(p.fragmentShader, [
      ['#include <common>', '#include <common>\nflat varying float vLayer;\nvarying vec2 vTile;\nuniform mediump sampler2DArray uSurfColor;\nuniform mediump sampler2DArray uSurfNrm;\nuniform float uSurfWet, uRainWet, uSurfRain;\nuniform vec3 uSurfBake;\nuniform float uSurfDull;'],
      ['#include <color_fragment>', `float zWet = min( 1.0, uSurfWet + uRainWet * uSurfRain );
vec4 zNrm = texture( uSurfNrm, vec3( vTile, vLayer ) );
float zDull = 1.0 - step( 0.5, abs( vLayer - uSurfDull ) ); zNrm.rg = mix( zNrm.rg, vec2( 0.5 ), 0.6 * zDull ); zNrm.b = mix( zNrm.b, 0.25 + 0.75 * zNrm.b, zDull ); // уголь: блестят целые грани, а не каждая морщина, иначе он как мятая фольга
diffuseColor = vec4( diffuseColor.rgb * texture( uSurfColor, vec3( vTile, vLayer ) ).rgb * vColor.rgb * ( 1.0 - 0.4 * zWet * ( 1.0 - zNrm.a ) ) * ( 1.0 - 0.62 * zDull ), 1.0 );`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * zNrm.b * ( 1.0 - 0.6 * zWet );'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * zNrm.a;'],
      ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColorBlended *= 1.0 - 0.68 * zDull; material.specularF90 *= 1.0 - 0.68 * zDull;'],
      // Касательные из производных, как у three без атрибута tangent. В скане зелёный смотрит вверх, v в glTF — вниз.
      ['#include <normal_fragment_maps>', `{
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), a = cross( q1, normal ), b = cross( normal, q0 );
  vec2 s0 = dFdx( vTile ), s1 = dFdy( vTile ), n = zNrm.rg * 2.0 - 1.0;
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float k = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-20 ) ) * faceDirection;
  normal = normalize( T * ( k * n.x ) - B * ( k * n.y ) + normal * sqrt( max( 0.04, 1.0 - dot( n, n ) ) ) );
}`],
      ['#include <lights_fragment_maps>', swap(ShaderChunk.lights_fragment_maps, [[TEXEL, `${TEXEL}\nlightMapTexel.rgb *= uSurfBake;`]]) + METAL],
    ]);
  };
  m.customProgramCacheKey = () => 'surface-4';
  return m;
}

/** Замена с проверкой: обновили three — ошибка сразу, а не серый поезд. */
export function swap(src: string, pairs: readonly (readonly [string, string])[]): string {
  for (const [a, b] of pairs) { if (!src.includes(a)) throw new Error(`surface: в шейдере three нет «${a.slice(0, 60)}»`); src = src.replace(a, () => b); }
  return src;
}
