/** Шестеро попутчиков в руках: рукав, кисть и вещь каждого. Сетка и карты у всех одни (hands.glb), разницу рисует шейдер, поэтому видеопамяти она не стоит. */
import { Matrix4, Vector4, type Material, type MeshStandardMaterial, type Object3D, type SkinnedMesh, type Mesh } from 'three';
import type { Move } from './assets.ts';
import { swap } from './surface.ts';

/** Вещь по номеру персонажа, 0 — не выбран. Модели assets/models/props, в сумку они не попадают. */
export const GIFTS = ['', 'warmer', 'call', 'gauze', 'dynamo', 'railkey', 'watch'] as const;
export interface Dress {
  /** Ткань, sRGB. */ cloth: number;
  /** Узор: 0 гладко, 1 стёжка вдоль, 2 брезент, 3 валики поперёк. */ quilt: number;
  /** Край рукава: цвет и ширина, м. */ hem: number; hemWide: number;
  /** Сажа и грязь у кисти, 0–1. */ soot: number;
  /** Рабочая рукавица на правой руке: цвет, 0 — голая рука. */ glove: number;
  /** Кожа: множитель цвета и рельеф. С возрастом тыл кисти суше и рельефнее. */ skin: number; age: number;
}
const D = (cloth: number, quilt: number, hem: number, hemWide: number, soot: number, glove: number, skin: number, age: number): Dress => ({ cloth, quilt, hem, hemWide, soot, glove, skin, age });
export const DRESS: readonly (Dress | null)[] = [null, // ткань — та же, что у фигуры: cloth в assets/models/src/partner/who/<ключ>.py
  D(0x99743c, 1, 0, 0, 0.7, 0x5a4a37, 0xf2e2d8, 1.25), // Остап, 47: выцветшая охра, рукавица в саже
  D(0x4d5039, 2, 0, 0, 0.25, 0, 0xf6e6da, 1.0), // Назар, 35: болотный брезент
  D(0x661f26, 0, 0, 0, 0.05, 0, 0xffefe6, 0.8), // Марта, 32: гладкое бордовое сукно
  D(0x4a5867, 0, 0x3f4b59, 0.03, 0.15, 0, 0xffece0, 0.7), // Левко, 26: серо-синяя рубаха с манжетой
  D(0x1d253c, 0, 0, 0, 0.03, 0, 0xf4e4da, 1.3), // Орися, 54: тёмно-синяя форма
  D(0x6d7c8b, 3, 0, 0, 0.04, 0, 0xfff0e8, 0.85), // Ярина, 39: сизая куртка валиками поперёк
];

const VERT_PARS = `#include <common>
uniform mat4 uRest; uniform float uLeft; varying vec3 vRest; varying float vSide;`;
/** Точка руки в покое, метры: запястье в нуле, к локтю +Z. Левая — зеркало, её узнаём по кости. */
const VERT = `#include <begin_vertex>
vRest = ( uRest * vec4( position, 1.0 ) ).xyz; vSide = step( uLeft, skinIndex.x ); vRest.x *= 1.0 - 2.0 * vSide;`;
const FRAG_PARS = `#include <common>
varying vec3 vRest; varying float vSide; uniform vec4 uCloth; uniform vec4 uHem; uniform vec4 uGlove; uniform vec4 uSeat; uniform float uSoot; uniform vec3 uSkin; uniform vec4 uEmber; uniform float uWrap;
float zH( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }
float zN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( zH( i ), zH( i + vec2( 1, 0 ) ), f.x ), mix( zH( i + vec2( 0, 1 ) ), zH( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float zF( vec2 p ) { return zN( p ) * 0.55 + zN( p * 2.7 + 3.1 ) * 0.3 + zN( p * 6.1 + 7.7 ) * 0.15; }
/** Развёртка рукава: x — по кругу, y — вдоль, метры. */
vec2 zUv() { return vec2( atan( vRest.y, vRest.x ) * 0.048, vRest.z ); }
/** Высота стёжки, метры: валик между строчками. */
float zQuilt( vec2 p ) {
  if ( uCloth.w < 0.5 ) return 0.0; if ( uCloth.w > 1.5 && uCloth.w < 2.5 ) return ( sin( p.x * 5200.0 ) * sin( p.y * 5200.0 ) ) * 0.00006 + zF( p * 90.0 ) * 0.0007;
  vec2 q = uCloth.w < 1.5 ? vec2( p.x / 0.0302, 0.5 ) : vec2( ( p.y + zN( p * 40.0 ) * 0.004 ) / 0.046, 0.5 );
  vec2 d = abs( fract( q ) - 0.5 ) * 2.0; float e = d.x; return 0.0032 * sqrt( max( 0.0, 1.0 - e * e * 0.98 ) ) + zF( p * 70.0 ) * 0.0008; }`;
const CLOTH = `#include <color_fragment>
{ vec2 p = zUv(); float hem = vRest.z - 0.036, n = zF( p * 38.0 ); vec3 own = diffuseColor.rgb; // карта ткани серая: её свет и складки оставляем
  float edge = uHem.w > 0.0 ? 1.0 - smoothstep( uHem.w - 0.0008, uHem.w + 0.0008, hem ) : 0.0; own = mix( own * uCloth.rgb, own * uHem.rgb, edge );
  if ( uCloth.w > 0.5 ) { float h = zQuilt( p ); if ( uCloth.w < 1.5 || uCloth.w > 2.5 ) own *= mix( 0.42, 1.0, smoothstep( 0.0004, 0.0017, h ) ); }
  own *= 0.86 + 0.28 * zF( p * 150.0 ) ; own = mix( own, own * 1.22 + 0.012, smoothstep( 0.52, 0.8, n ) * 0.5 ); // выцвело пятнами
  float tab = smoothstep( 0.0005, 0.0, abs( hem - 0.011 ) - 0.0017 ); own = mix( own, uSeat.rgb * dot( diffuseColor.rgb, vec3( 0.8 ) ), tab * uSeat.w ); // узкая полоска цвета места у манжеты
  float soot = uSoot * smoothstep( 0.30, 0.95, 1.0 - hem / 0.17 + ( n - 0.5 ) * 1.3 ); own = mix( own, vec3( 0.017, 0.014, 0.012 ), soot * 0.86 );
  diffuseColor.rgb = own; }`;
const SKIN = `#include <color_fragment>
float zWrap = vSide * step( 0.001, uWrap ) * smoothstep( 0.0016, 0.0, abs( vRest.z - 0.006 ) - 0.026 * uWrap + 0.0025 * zN( vRest.xy * 260.0 ) );
float zGlove = uGlove.w * ( 1.0 - vSide ) * ( 1.0 - smoothstep( 0.0265, 0.0285, vRest.z ) );
{ vec2 p = vec2( vRest.x + vRest.y * 0.5, vRest.z + vRest.y * 0.3 ); float n = zF( p * 60.0 ), w = zF( p * 420.0 ); diffuseColor.rgb *= mix( vec3( 1.0 ), uSkin, 1.0 - zGlove );
  vec3 g = uGlove.rgb * ( 0.72 + 0.5 * w ); float s = smoothstep( 0.35, 0.72, n + 0.18 * ( w - 0.5 ) - vRest.z * 1.4 - 0.10 ); g = mix( g, vec3( 0.016, 0.013, 0.011 ), 0.35 + 0.6 * s );
  g = mix( g, uGlove.rgb * 0.35, smoothstep( 0.0011, 0.0003, abs( vRest.z - 0.0205 ) ) ); diffuseColor.rgb = mix( diffuseColor.rgb, g * ( 0.55 + 0.75 * smoothstep( 0.02, 0.30, dot( diffuseColor.rgb, vec3( 0.33 ) ) ) ), zGlove );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.03, 0.022, 0.018 ), uSoot * 0.45 * ( 1.0 - zGlove ) * smoothstep( 0.5, 0.8, n ) );
  float fold = fract( vRest.z / 0.0105 + vRest.x * 9.0 ), knit = 0.88 + 0.12 * sin( vRest.x * 3600.0 ) * sin( vRest.z * 3600.0 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.60, 0.565, 0.49 ) * knit * mix( 0.62, 1.0, smoothstep( 0.0, 0.16, fold ) ) * ( 0.86 + 0.2 * n ), zWrap ); }`;
/** Рельеф по высоте, как у bumpMap в three: в мм на экране, без карты. */
const BUMP = (h: string): string => `#include <normal_fragment_maps>
{ float hh = ${h}; vec3 a = dFdx( - vViewPosition ), b = dFdy( - vViewPosition ), r1 = cross( b, normal ), r2 = cross( normal, a ); float det = dot( a, r1 ) * faceDirection; vec2 d = vec2( dFdx( hh ), dFdy( hh ) ); vec3 g = sign( det ) * ( d.x * r1 + d.y * r2 ); normal = normalize( abs( det ) * normal - g ); }`;
/** Жар из вещи: близкий рыжий огонёк в осях камеры, xyz — где, w — сила. Настоящий источник света на миг пересобрал бы все шейдеры сцены. */
const EMBER = `
if ( uEmber.w > 0.0 ) { vec3 l = uEmber.xyz + vViewPosition; float q = dot( l, l ); reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1.0, 0.34, 0.075 ) * uEmber.w * saturate( ( dot( geometryNormal, l / sqrt( q + 1e-6 ) ) + 0.35 ) / 1.35 ) / ( 0.35 + q * 620.0 ); }`;

/** Ручки одной пары рук. Пока who = 0, руки прежние: материалы не трогаем. */
export class Sleeve {
  private readonly ember = { value: new Vector4() }; private readonly bound = { value: 0 }; private readonly rest = { value: new Matrix4() }; private readonly left = { value: 1e3 };
  constructor(private readonly dress: Dress, private readonly seat: number) {}
  /** Ткань красит шейдер, поэтому цвет материала белый. */
  readonly tint = { jacket: 0xffffff };
  wear(root: Object3D): void {
    root.traverse((o) => {
      const m = o as SkinnedMesh; if (!m.isMesh || !m.isSkinnedMesh) return; const src = m.material as MeshStandardMaterial; if (src.name !== 'jacket' && src.name !== 'hands') return;
      // Сетка сжата в целые числа, метры возвращает обратная матрица корня: сам корень стоит в нуле.
      const b = m.skeleton.bones, i = b.findIndex((x) => x.name === 'root'), l = b.findIndex((x) => /_l$/.test(x.name) && x.name !== 'socket_l'); if (i >= 0) this.rest.value.copy(m.skeleton.boneInverses[i]!); if (l >= 0) this.left.value = l - 0.5;
      m.material = this.sew(src);
    });
  }
  private sew(src: MeshStandardMaterial): Material {
    const d = this.dress, c = src.clone(), old = src.onBeforeCompile, key = src.customProgramCacheKey(), cloth = src.name === 'jacket', v = (hex: number, w: number): { value: Vector4 } => { const k = c.color.clone().set(hex); return { value: new Vector4(k.r, k.g, k.b, w) }; }, skin = v(d.skin, 0).value;
    const u = { uRest: this.rest, uLeft: this.left, uCloth: v(d.cloth, d.quilt), uHem: v(d.hem, d.hemWide), uGlove: v(d.glove || 0xffffff, d.glove ? 1 : 0), uSeat: v(this.seat, 1), uSoot: { value: d.soot }, uSkin: { value: skin }, uEmber: this.ember, uWrap: this.bound };
    // Ткань в модели серая с альбедо 0,34 (make.py, tone): возвращаем её к единице, дальше цвет персонажа.
    if (cloth) c.color.setScalar(1 / 0.34); else c.normalScale.multiplyScalar(d.age); if (!cloth && d.glove) c.roughness = Math.min(1, c.roughness * 1.15);
    c.onBeforeCompile = (p, r) => { old.call(src, p, r); Object.assign(p.uniforms, u); p.vertexShader = swap(p.vertexShader, [['#include <common>', VERT_PARS], ['#include <begin_vertex>', VERT]]);
      p.fragmentShader = swap(p.fragmentShader, [['#include <common>', FRAG_PARS.replace('uniform vec3 uSkin', 'uniform vec4 uSkin')], ['#include <color_fragment>', cloth ? CLOTH : SKIN.replace('uSkin,', 'uSkin.rgb,')], ['#include <normal_fragment_maps>', cloth ? BUMP('zQuilt( zUv() )') : BUMP('zWrap * 0.0009 * fract( vRest.z / 0.0105 + vRest.x * 9.0 ) + zGlove * ( zF( vec2( vRest.x, vRest.z ) * 900.0 ) * 0.00045 + zF( vec2( vRest.x + vRest.y, vRest.z ) * 130.0 ) * 0.0012 )')], ['#include <lights_fragment_end>', '#include <lights_fragment_end>' + EMBER]]); };
    c.customProgramCacheKey = () => `${key}-gift`; return c;
  }
  /** Бинт на левом запястье, 0–1. */
  wrap(k: number): void { this.bound.value = k; }
  /** Где жар и насколько силён; at — в осях камеры. */
  heat(x: number, y: number, z: number, k: number): void { this.ember.value.set(x, y, z, k); }
}
/** Доля хода части в секунду t: ломаная из json. */
export const course = (keys: readonly (readonly [number, number])[], t: number): number => {
  if (!keys.length) return 0; if (t <= keys[0]![0]) return keys[0]![1]; for (let i = 1; i < keys.length; i++) { const a = keys[i - 1]!, b = keys[i]!; if (t <= b[0]) return a[1] + (b[1] - a[1]) * (t - a[0]) / Math.max(1e-6, b[0] - a[0]); } return keys[keys.length - 1]![1];
};
/** Угли: у стенок бордовые, в середине и в трещинах рыжие. Ровная заливка на такой яркости становится жёлтой бумагой. */
function embers(c: MeshStandardMaterial, m: Mesh): void {
  m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere!, u = { value: new Vector4(b.center.x, b.center.y, b.center.z, 1 / b.radius) }; c.customProgramCacheKey = () => 'gift-embers';
  c.onBeforeCompile = (p) => {
    p.uniforms.uBed = u; p.vertexShader = swap(p.vertexShader, [['#include <common>', '#include <common>\nuniform vec4 uBed; varying vec2 vBed;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBed = ( position - uBed.xyz ).xz * uBed.w;']]);
    p.fragmentShader = swap(p.fragmentShader, [['#include <common>', '#include <common>\nvarying vec2 vBed;\nfloat eH( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }\nfloat eN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( eH( i ), eH( i + vec2( 1, 0 ) ), f.x ), mix( eH( i + vec2( 0, 1 ) ), eH( i + vec2( 1, 1 ) ), f.x ), f.y ); }'],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float r = length( vBed ), n = eN( vBed * 5.5 + 3.0 ) * 0.62 + eN( vBed * 17.0 ) * 0.38, h = smoothstep( 0.24, 0.80, n + 0.16 - 0.30 * r * r ); totalEmissiveRadiance *= mix( vec3( 0.045, 0.018, 0.010 ), vec3( 0.62, 0.62, 0.70 ), h * h ); }']]);
  };
}
/** Стекло динамо-фонаря светлеет вместе с лампочкой: к середине ярче, к ободу тает. */
function shine(c: MeshStandardMaterial, m: Mesh): void {
  m.geometry.computeBoundingSphere(); const b = m.geometry.boundingSphere!, u = { value: new Vector4(b.center.x, b.center.y, b.center.z, 1 / b.radius) }; c.emissive.setRGB(1, 0.68, 0.34); c.customProgramCacheKey = () => 'gift-shine';
  c.onBeforeCompile = (p) => {
    p.uniforms.uBed = u; p.vertexShader = swap(p.vertexShader, [['#include <common>', '#include <common>\nuniform vec4 uBed; varying vec3 vBed;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBed = ( position - uBed.xyz ) * uBed.w;']]);
    p.fragmentShader = swap(p.fragmentShader, [['#include <common>', '#include <common>\nvarying vec3 vBed;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float r = length( vBed ), k = 0.10 + 1.1 * exp( - r * r * 5.0 ); totalEmissiveRadiance *= k; diffuseColor.a = max( diffuseColor.a, saturate( k * emissive.r * 0.28 ) ); }']]);
  };
}
/** Светится внутри вещи (glow.*). Материалы только этой вещи: у второго игрока и у пояса такая же модель, а жар свой. */
export const glowing = (o: Object3D): MeshStandardMaterial[] => { const own = new Map<Material, MeshStandardMaterial>(), lamp = !!o.getObjectByName('glow.lamp'); o.traverse((n) => { const m = n as Mesh, s = m.material as MeshStandardMaterial | undefined; if (!m.isMesh || !s || !(lamp ? /^glow|^glass/ : /^glow/).test(s.name)) return; let c = own.get(s); if (!c) { own.set(s, c = s.clone()); if (s.name === 'glow.coals') embers(c, m); else if (s.name.startsWith('glass')) shine(c, m); } m.material = c; }); return [...own.values()]; };
type Keys = readonly (readonly [number, number])[];
/** Ход частей вещи: поворот, сдвиг или натяжение (лента бинта). stretch — вдоль какой оси тянется, доля 1 — длина как в модели. */
export type Way = Move & { stretch?: 'x' | 'y' | 'z' };
export function drive(o: Object3D, mv: Record<string, Way> | undefined, ways: Record<string, Keys> | undefined, t: number): void {
  if (mv) for (const n in mv) {
    const m = mv[n]!, p = o.getObjectByName(`mv.${n}`); if (!p) continue; const k = course(ways?.[n] ?? [], t);
    if (m.axis) p.rotation[m.axis] = (m.from ?? 0) + ((m.to ?? 1) - (m.from ?? 0)) * k; if (m.stretch) p.scale[m.stretch] = Math.max(0.02, k);
    if (m.slide) { const q = (p.userData.home ??= p.position.clone()) as { x: number; y: number; z: number }; p.position.set(q.x + m.slide[0] * k, q.y + m.slide[1] * k, q.z + m.slide[2] * k); }
  }
}
