/**
 * Мавка: спереди напарник, со спины сквозь неё виден мир.
 * Сетка своя (assets/models/mavka-*.glb, собирает src/mavka/build.py), карты и клипы — напарника, те же объекты в памяти.
 * До 100° от лица проём закрыт крышкой из его же ткани, поэтому отличий нет ни в силуэте, ни в свете, ни в тени. Дальше крышка уходит от середины к краям, и всё своё, что видно сквозь проём
 * (перед куртки, рукав, лямки), не рисуется: остаются загнутый край и мир за ней. Угол считает сама видеокарта, для каждого смотрящего свой. То же правило у тени, только «смотрит» лампа: смотрят и светят сзади — тени нет.
 */
import { DoubleSide, MathUtils, Matrix4, MeshDepthMaterial, Vector3, type BufferGeometry, type Camera, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type SkinnedMesh } from 'three';
import { Actor } from './actor.ts';
import { model, type Model } from './assets.ts';
import { swap } from './surface.ts';
import type { MavkaView } from './types.ts';

interface Hole { w: [number, number]; za: number; zb: number; x: number; y: [number, number, number]; bone: string }
type Shader = Parameters<Material['onBeforeCompile']>[0];

const E = new Vector3(), M = new Matrix4();
/** Своя сетка, материалы и клипы напарника. */
const cache = new Map<string, Promise<Model | null>>();
const load = (id: string): Promise<Model | null> => {
  let p = cache.get(id); if (p) return p;
  p = (async () => {
    const own = await model(id); if (!own) return null; const mate = await model(own.info.like as string); if (!mate) return null; if (own.info.of !== mate.info.bytes) console.error(`${id}: перепечён напарник, запусти assets/models/src/mavka/rebuild`); const mats = new Map<string, Material>();
    mate.root.traverse((o) => { const m = (o as Mesh).material as Material | undefined; if (m) mats.set(m.name, m); });
    own.root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as BufferGeometry; if (g.hasAttribute('color')) { g.setAttribute('aHole', g.getAttribute('color')); g.deleteAttribute('color'); } const like = mats.get((m.material as Material).name); if (like) m.material = like; });
    const mine = new Set(own.clips.map((c) => c.name)); return { root: own.root, clips: [...own.clips, ...mate.clips.filter((c) => !mine.has(c.name))], batch: null, info: { ...mate.info, ...own.info, clips: { ...(mate.info.clips as object), ...(own.info.clips as object) } } };
  })(); cache.set(id, p); return p;
};

const HEAD = /* glsl */`
attribute vec4 aHole; varying vec4 vHole; varying vec3 vRest; varying vec3 vBody; varying vec3 vEye; varying float vOpen; uniform float uSpine;`;
/** Глаз и точка в осях спины: кость рюкзака твёрдая, обратный поворот — транспонированный. Край и лоскуты загибаются внутрь вместе с открытием. */
const EYE = /* glsl */`
mat4 zB = bindMatrixInverse * getBoneMatrix( uSpine ) * bindMatrix; mat3 zR = transpose( mat3( zB ) ); vec3 zE = transpose( mat3( modelMatrix ) ) * ( cameraPosition - modelMatrix[ 3 ].xyz ); vec2 zD = normalize( zE.xz );
vOpen = smoothstep( 0.18, 0.36, - zD.y ); vHole = aHole; vRest = position; transformed += ( vec3( 0.0, 0.0, 0.045 ) - normal * 0.012 ) * aHole.b * vOpen;
`;
const BODY = /* glsl */`
vBody = zR * ( transformed - zB[ 3 ].xyz ); vEye = zR * ( zE - zB[ 3 ].xyz );`;
const FRAG = /* glsl */`
varying vec4 vHole; varying vec3 vRest; varying vec3 vBody; varying vec3 vEye; varying float vOpen; uniform float uDissolve; uniform vec4 uHole; uniform vec4 uTear; uniform float uTaper;
float zHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float zNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( zHash( i ), zHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( zHash( i + vec3( 0, 1, 0 ) ), zHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( zHash( i + vec3( 0, 0, 1 ) ), zHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( zHash( i + vec3( 0, 1, 1 ) ), zHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
float zBox( vec2 p, vec4 b ) { vec2 q = abs( p - 0.5 * ( b.xy + b.zw ) ) - 0.5 * ( b.zw - b.xy ); return max( q.x, q.y ); }
/** Далеко ли до проёма, если смотреть на эту точку: луч к глазу пересекает плоскость рюкзака или спины. Меньше нуля — видна сквозь дыру, метры. Дальний от смотрящего край сдвинут к середине: там видна тёмная изнанка бока, и рука остаётся при плече. */
float zPort( float face ) {
  if ( vHole.a < 0.25 && face > 0.5 || vOpen <= 0.0 ) return 1.0; vec3 d = vEye - vBody; if ( d.z > -1e-4 ) return 1.0; float s = 0.12 * ( 1.0 - vOpen ), r = 1.0, w; vec2 far = max( vec2( d.x, - d.x ), 0.0 ) / length( d.xz );
  if ( vBody.z > uHole.x + 0.05 ) { vec2 q = ( vBody + d * ( ( uHole.x - vBody.z ) / d.z ) ).xy; w = smoothstep( 0.5 * ( uTear.x + uTear.y ), uTear.y - 0.05, q.y ); q.x /= mix( 1.0, uTaper, w ); r = min( zBox( q, vec4( - uHole.z + ( 0.03 + 0.09 * w ) * far.x, uTear.x, uHole.z - ( 0.03 + 0.09 * w ) * far.y, uTear.y - 0.055 ) ), zBox( q, vec4( - 0.042, uTear.x + 0.1, 0.046, uTear.y ) ) ) + 0.016 * zNoise( vec3( q * vec2( 34.0, 24.0 ), 3.0 ) ) + 0.006 * zNoise( vec3( q * 110.0, 7.0 ) ); }
  if ( vHole.a > 0.75 && vBody.z > uHole.y + 0.07 ) { vec2 q = ( vBody + d * ( ( uHole.y - vBody.z ) / d.z ) ).xy; q.x /= 1.0 - 0.42 * smoothstep( uTear.y - 0.09, uTear.w - 0.02, q.y ); r = min( r, zBox( q, vec4( - uHole.w + 0.11 * far.x, uTear.z, uHole.w - 0.11 * far.y, uTear.w ) ) + 0.03 * zNoise( vec3( q * vec2( 34.0, 24.0 ), 5.0 ) ) ); }
  return r + s;
}
/** Рассыпается от проёма к рукам, вместе с краями: порог общий у всех частей. */
float zMelt() { vec2 q = max( abs( vRest.xy - vec2( 0.0, 0.5 * ( uTear.x + uTear.w ) ) ) - vec2( uHole.z, 0.5 * ( uTear.w - uTear.x ) ), 0.0 ); return 0.5 * min( 1.0, ( length( q ) + max( vRest.z + 0.05, 0.0 ) * 0.8 ) / 1.1 ) + 0.5 * ( 0.65 * zNoise( vRest * 38.0 ) + 0.35 * zNoise( vRest * 140.0 ) ); }
bool zGone( float port ) { return ( vHole.r > 0.02 && vHole.r > 1.0 - vOpen ) || port < 0.0; }`;

class Skin {
  readonly u: { uDissolve: { value: number }; uHole: { value: number[] }; uTear: { value: number[] }; uSpine: { value: number }; uTaper: { value: number }; uWatch: { value: number } };
  constructor(melt: { value: number }) { this.u = { uDissolve: melt, uHole: { value: [0, 0, 0, 0] }, uTear: { value: [0, 0, 0, 0] }, uSpine: { value: 0 }, uTaper: { value: 1 }, uWatch: { value: 0 } }; }
  set(h: Hole, spine: number): void { const [a, b, n] = h.y; this.u.uHole.value = [h.za, h.zb, h.w[0] - 0.008, h.w[0] - 0.042]; this.u.uTaper.value = h.w[1] / h.w[0]; this.u.uTear.value = [a + 0.013, b + 0.02, a + 0.05, n - 0.035]; this.u.uSpine.value = spine; }
  /** Открыта ли она тому, чей это экран. Тень рисуется глазами лампы, сама она зрителя не знает. */
  watch(o: Object3D, eye: Camera): void { E.setFromMatrixPosition(eye.matrixWorld).applyMatrix4(M.copy(o.matrixWorld).invert()); this.u.uWatch.value = MathUtils.smoothstep(-E.z / Math.hypot(E.x, E.z), 0.18, 0.36); }
  private vertex(p: Shader): void { Object.assign(p.uniforms, this.u); p.vertexShader = swap(p.vertexShader, [['#include <common>', `#include <common>${HEAD}`], ['#include <skinning_vertex>', `${EYE}#include <skinning_vertex>${BODY}`]]); }
  dress(src: MeshStandardMaterial): MeshStandardMaterial {
    const m = src.clone(); const thin = src.side === DoubleSide; m.transparent = false; m.shadowSide = m.side = DoubleSide;
    m.onBeforeCompile = (p) => {
      this.vertex(p);
      p.fragmentShader = swap(p.fragmentShader, [
        ['#include <common>', `#include <common>${FRAG}`],
        // Изнанка тёмная везде, кроме рукавов: на сгибе плеча ткань выворачивается, и чёрное там читалось бы дырой.
        ['#include <map_fragment>', `#include <map_fragment>\nfloat zFace = ${thin ? 'vHole.a < 0.25 && ! gl_FrontFacing ? 0.0 : 1.0' : 'gl_FrontFacing || abs( vHole.a - 0.5 ) < 0.25 ? 1.0 : 0.0; if ( ! gl_FrontFacing && vOpen < 0.05 ) discard'}; float zP = zPort( zFace ); if ( zGone( zP ) ) discard;\nfloat zM = zMelt(), zK = ( 0.1 + uDissolve * ( 0.6 + 0.25 * uDissolve ) ); if ( zM < zK - 0.001 && uDissolve > 0.0 ) discard;\ndiffuseColor.rgb *= mix( 1.0, vHole.g, vOpen ) * mix( 0.04, 1.0, smoothstep( 0.0, 0.012, zP ) ) * ( 1.0 - 0.85 * smoothstep( zK + 0.09, zK, zM ) * step( 0.001, uDissolve ) ) * mix( 0.05, 1.0, zFace );`],
        // Изнанка не блестит: там нет ни лампы, ни неба.
        ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 1.0, max( 1.0 - zFace, ( 1.0 - vHole.g ) * vOpen ) );'],
      ]);
    };
    m.customProgramCacheKey = () => `mavka-5${thin}`; return m;
  }
  /** Тень. Обычно ровно тень напарника: у него в неё идут обратные грани. И смотрят, и светят сзади — тени нет вовсе (тает точками вместе с крышкой, край карты теней их размывает), иначе всё, что видно в проёме, осталось бы тёмным. Кто смотрит спереди, тот видит обычную тень, откуда бы ни светили. */
  shade(thin: boolean): MeshDepthMaterial {
    const m = new MeshDepthMaterial({ side: DoubleSide });
    m.onBeforeCompile = (p) => {
      this.vertex(p);
      p.fragmentShader = swap(p.fragmentShader, [['#include <common>', `#include <common>${FRAG}\nuniform float uWatch;`], ['#include <map_fragment>', `#include <map_fragment>\nif ( vOpen * uWatch > fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) + 0.002 ${thin ? '' : '|| gl_FrontFacing '}|| ( uDissolve > 0.0 && zMelt() < ( 0.1 + uDissolve * ( 0.6 + 0.25 * uDissolve ) ) ) ) discard;`]]);
    };
    m.customProgramCacheKey = () => `mavka-shade-4${thin}`; return m;
  }
}

export class Mavka extends Actor implements MavkaView {
  private look3: Skin | null = null; private readonly depth: MeshDepthMaterial[] = [];
  /** Доля рассыпания как её задала игра: у напарника порог сдвинут под его зерно. */
  private readonly crumble = { value: 0 };
  constructor(id: string, items?: ConstructorParameters<typeof Actor>[1], tint?: Record<string, number>) { super(load(id), items, tint); }
  private get coat(): Skin { return this.look3 ??= new Skin(this.crumble); }
  protected override skin(src: MeshStandardMaterial): MeshStandardMaterial { return this.coat.dress(src); }
  protected override dress(m: Model): void {
    super.dress(m); const h = m.info.hole as Hole, d = this.depth; d.push(this.coat.shade(false), this.coat.shade(true)); let spine = 0;
    this.root.traverse((o) => { const s = o as SkinnedMesh; if (!s.isSkinnedMesh) return; const i = s.skeleton.bones.findIndex((b) => b.name === h.bone); if (i >= 0) spine = i; s.customDepthMaterial = d[(s.material as MeshStandardMaterial).alphaTest ? 1 : 0]; s.onBeforeShadow = (_r, o, eye) => { this.coat.watch(o, eye); }; }); this.coat.set(h, spine);
  }
  override setDissolve(v: number): void { super.setDissolve(v); this.crumble.value = Math.min(1, Math.max(0, v)); }
  /** Вещь зерном не тает: пропадает вместе с кистью, иначе ещё полсекунды висит в воздухе одна. Прячем после update: он каждый кадр ставит ей видимость заново. */
  override update(dt: number, lod: 0 | 1 | 2): void { super.update(dt, lod); if (this.held && this.crumble.value >= 0.5) this.held.visible = false; }
  override dispose(): void { super.dispose(); for (const d of this.depth) d.dispose(); }
}
