/**
 * Мавка: спереди напарник, со спины сквозь неё виден мир.
 * Сетка своя (assets/models/mavka-*.glb, собирает src/mavka/build.py), карты и клипы — напарника, те же объекты в памяти.
 * До 100° от лица проём закрыт крышкой из его же ткани, поэтому отличий нет ни в силуэте, ни в свете, ни в тени. Дальше крышка уходит от середины к краям, и всё своё, что видно сквозь проём
 * (перед куртки, рукав, лямки), не рисуется: остаются загнутый край и мир за ней. Угол считает сама видеокарта, для каждого смотрящего свой. То же правило у тени, только «смотрит» лампа: светят сзади — тени нет.
 */
import { DoubleSide, MeshDepthMaterial, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial, type SkinnedMesh } from 'three';
import { Actor } from './actor.ts';
import { model, type Model } from './assets.ts';
import { swap } from './surface.ts';
import type { MavkaView } from './types.ts';

interface Hole { za: number; zb: number; x: number; y: [number, number, number]; bone: string }
type Shader = Parameters<Material['onBeforeCompile']>[0];

/** Своя сетка, материалы и клипы напарника. */
const cache = new Map<string, Promise<Model | null>>();
const load = (id: string): Promise<Model | null> => {
  let p = cache.get(id); if (p) return p;
  p = (async () => {
    const own = await model(id); if (!own) return null; const mate = await model(own.info.like as string); if (!mate) return null; const mats = new Map<string, Material>();
    mate.root.traverse((o) => { const m = (o as Mesh).material as Material | undefined; if (m) mats.set(m.name, m); });
    own.root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as BufferGeometry; if (g.hasAttribute('color')) { g.setAttribute('aHole', g.getAttribute('color')); g.deleteAttribute('color'); } const like = mats.get((m.material as Material).name); if (like) m.material = like; });
    const mine = new Set(own.clips.map((c) => c.name)); return { root: own.root, clips: [...own.clips, ...mate.clips.filter((c) => !mine.has(c.name))], batch: null, info: { ...mate.info, ...own.info, clips: { ...(mate.info.clips as object), ...(own.info.clips as object) } } };
  })(); cache.set(id, p); return p;
};

const HEAD = /* glsl */`
attribute vec4 aHole; varying vec4 vHole; varying vec3 vRest; varying vec3 vBody; varying vec3 vEye; varying float vOpen; uniform float uSpine;`;
/** Глаз и точка в осях спины: кость рюкзака твёрдая, обратный поворот — транспонированный. */
const BODY = /* glsl */`
{ mat4 zB = bindMatrixInverse * getBoneMatrix( uSpine ) * bindMatrix; mat3 zR = transpose( mat3( zB ) ); vec3 zE = transpose( mat3( modelMatrix ) ) * ( cameraPosition - modelMatrix[ 3 ].xyz );
  vHole = aHole; vRest = position; vBody = zR * ( transformed - zB[ 3 ].xyz ); vEye = zR * ( zE - zB[ 3 ].xyz ); vec2 zD = normalize( zE.xz ); vOpen = smoothstep( 0.18, 0.36, - zD.y ); }`;
const FRAG = /* glsl */`
varying vec4 vHole; varying vec3 vRest; varying vec3 vBody; varying vec3 vEye; varying float vOpen; uniform float uDissolve; uniform vec4 uHole; uniform vec4 uTear;
float zHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float zNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( zHash( i ), zHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( zHash( i + vec3( 0, 1, 0 ) ), zHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( zHash( i + vec3( 0, 0, 1 ) ), zHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( zHash( i + vec3( 0, 1, 1 ) ), zHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
float zBox( vec2 p, vec4 b ) { vec2 q = abs( p - 0.5 * ( b.xy + b.zw ) ) - 0.5 * ( b.zw - b.xy ); return max( q.x, q.y ); }
/** Далеко ли до проёма, если смотреть на эту точку: луч к глазу пересекает плоскость рюкзака или спины. Меньше нуля — видна сквозь дыру, метры. */
float zPort() {
  if ( vHole.a < 0.25 || vOpen <= 0.0 ) return 1.0; vec3 d = vEye - vBody; if ( d.z > -1e-4 ) return 1.0; float s = 0.12 * ( 1.0 - vOpen ), r = 1.0;
  if ( vBody.z > uHole.x + 0.05 ) { vec2 q = ( vBody + d * ( ( uHole.x - vBody.z ) / d.z ) ).xy; r = zBox( q, vec4( - uHole.z, uTear.x, uHole.z, uTear.y ) ) + 0.030 * zNoise( vec3( q * vec2( 34.0, 24.0 ), 3.0 ) ) + 0.010 * zNoise( vec3( q * 110.0, 7.0 ) ); }
  if ( vHole.a > 0.75 && vBody.z > uHole.y + 0.07 ) { vec2 q = ( vBody + d * ( ( uHole.y - vBody.z ) / d.z ) ).xy; r = min( r, zBox( q, vec4( - uHole.w, uTear.z, uHole.w, uTear.w ) ) + 0.03 * zNoise( vec3( q * vec2( 34.0, 24.0 ), 5.0 ) ) ); }
  return r + s;
}
/** Рассыпается от проёма к рукам, вместе с краями: порог общий у всех частей. */
float zMelt() { return 0.55 * vHole.b + 0.45 * ( 0.65 * zNoise( vRest * 38.0 ) + 0.35 * zNoise( vRest * 140.0 ) ); }
bool zGone( float port ) { return ( vHole.r > 0.02 && vHole.r > 1.0 - vOpen ) || port < 0.0; }`;

class Skin {
  readonly u: { uDissolve: { value: number }; uHole: { value: number[] }; uTear: { value: number[] }; uSpine: { value: number } };
  constructor(melt: { value: number }) { this.u = { uDissolve: melt, uHole: { value: [0, 0, 0, 0] }, uTear: { value: [0, 0, 0, 0] }, uSpine: { value: 0 } }; }
  set(h: Hole, spine: number): void { const [a, b, n] = h.y; this.u.uHole.value = [h.za, h.zb, h.x - 0.006, h.x - 0.02]; this.u.uTear.value = [a + 0.004, b + 0.03, a + 0.03, n - 0.035]; this.u.uSpine.value = spine; }
  private vertex(p: Shader): void { Object.assign(p.uniforms, this.u); p.vertexShader = swap(p.vertexShader, [['#include <common>', `#include <common>${HEAD}`], ['#include <skinning_vertex>', `#include <skinning_vertex>${BODY}`]]); }
  dress(src: MeshStandardMaterial): MeshStandardMaterial {
    const m = src.clone(); m.transparent = false; m.shadowSide = DoubleSide;
    m.onBeforeCompile = (p) => {
      this.vertex(p);
      p.fragmentShader = swap(p.fragmentShader, [
        ['#include <common>', `#include <common>${FRAG}`],
        ['#include <map_fragment>', '#include <map_fragment>\nfloat zP = zPort(); if ( zGone( zP ) ) discard;\nfloat zM = zMelt(), zK = uDissolve * 1.12; if ( zM < zK - 0.001 && uDissolve > 0.0 ) discard;\ndiffuseColor.rgb *= vHole.g * mix( 0.04, 1.0, smoothstep( 0.0, 0.022, zP ) ) * ( 1.0 - 0.85 * smoothstep( zK + 0.09, zK, zM ) * step( 0.001, uDissolve ) );'],
        // Изнанка не блестит: там нет ни лампы, ни неба.
        ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( 1.0, roughnessFactor, vHole.g );'],
      ]);
    };
    m.customProgramCacheKey = () => 'mavka-1'; return m;
  }
  /** Тень. Лампа спереди: ровно тень напарника (у него в тень идут обратные грани). Лампа сзади: тени нет вовсе, иначе всё, что видно в проёме, осталось бы тёмным. */
  shade(): MeshDepthMaterial {
    const m = new MeshDepthMaterial({ side: DoubleSide });
    m.onBeforeCompile = (p) => {
      this.vertex(p);
      p.fragmentShader = swap(p.fragmentShader, [['#include <common>', `#include <common>${FRAG}`], ['#include <map_fragment>', 'if ( vOpen > 0.5 || gl_FrontFacing || vHole.r > 1.0 - vOpen || ( uDissolve > 0.0 && zMelt() < uDissolve * 1.12 ) ) discard;']]);
    };
    m.customProgramCacheKey = () => 'mavka-shade-1'; return m;
  }
}

export class Mavka extends Actor implements MavkaView {
  private look3: Skin | null = null; private depth: MeshDepthMaterial | null = null;
  constructor(id: string, items?: ConstructorParameters<typeof Actor>[1], tint?: Record<string, number>) { super(load(id), items, tint); }
  private get coat(): Skin { return this.look3 ??= new Skin(this.dissolve); }
  protected override skin(src: MeshStandardMaterial): MeshStandardMaterial { return this.coat.dress(src); }
  protected override dress(m: Model): void {
    super.dress(m); const h = m.info.hole as Hole, d = this.depth = this.coat.shade(); let spine = 0;
    this.root.traverse((o) => { const s = o as SkinnedMesh; if (!s.isSkinnedMesh) return; const i = s.skeleton.bones.findIndex((b) => b.name === h.bone); if (i >= 0) spine = i; if ((s.material as MeshStandardMaterial).alphaTest === 0) s.customDepthMaterial = d; }); this.coat.set(h, spine);
  }
  override dispose(): void { super.dispose(); this.depth?.dispose(); }
}
