/**
 * Мокрое: одна строка поверх любого MeshStandardMaterial или MeshLambertMaterial, в том числе с чужим onBeforeCompile.
 *   wet(material)                          дерево, кора, камень
 *   wet(material, { porous: 0.15 })        металл, краска, лак: почти не темнеет, зато блестит и течёт
 *   wet(material, { puddles: 0.6 })        щебень, доски платформы: лужи с кругами от капель
 *   wet(material, { local: true })         всё, что едет: вода держится за предмет, а не за мир
 * Общая ручка: wetness.level и wetness.rain, или wetness.follow(dt, weather.now.rain) раз в кадр — намокает за полминуты, сохнет минуты три.
 * Материалу нужен туман (fog: true и scene.fog), отсюда берётся место в мире. Цена: три выборки из картинки 256², в сухую погоду — одно сравнение.
 */
import { Vector4, type Material } from 'three';
import { shared } from '../../engine/shared.ts';
import { noiseMap } from '../sky/common.ts';

export interface WetOptions { porous?: number; runs?: number; puddles?: number; power?: number; local?: boolean }

const uWet = { value: new Vector4() };
export const wetness = {
  /** 0 сухо, 1 льёт со всего. */
  get level() { return uWet.value.x; }, set level(k: number) { uWet.value.x = k; },
  /** Идёт ли дождь сейчас: круги в лужах, бегущая вода. */
  get rain() { return uWet.value.y; }, set rain(k: number) { uWet.value.y = k; },
  follow(dt: number, rain: number): void {
    const v = uWet.value; v.y += (rain - v.y) * Math.min(1, dt);
    v.x = rain > v.x ? Math.min(rain, v.x + dt * rain / 30) : Math.max(rain, v.x - dt / 180);
  },
};

const PARS = /* glsl */`
uniform vec4 uWet, uWetOpt;
uniform sampler2D tWet;
uniform float uWetTime;
#ifdef WET_LOCAL
varying vec3 vWetP, vWetN;
#endif
// Круги от капель: наклон воды в точке, p в клетках
vec2 wetRing( vec2 p, float seed ) {
  vec2 i = floor( p ), f = p - i;
  vec3 h = fract( vec3( i.xyx + seed ) * vec3( .1031, .1030, .0973 ) ); h += dot( h, h.yxz + 33.33 ); h = fract( ( h.xxy + h.yzz ) * h.zyx );
  float t = uWetTime * ( .9 + .5 * h.z ) + h.x * 9., c = floor( t ), a = t - c; vec2 o = f - .25 - .5 * fract( h.xy + c * vec2( .618, .755 ) );
  float d = length( o ), r = a * .24, k = ( d - r ) * 60.;
  return o / max( d, 1e-3 ) * sin( k ) * exp( - k * k * .12 ) * ( 1. - a ) * ( 1. - a );
}`;

/** Встаёт после нормалей и до света: там уже есть цвет, шероховатость и карта нормалей. */
const BODY = /* glsl */`
#if defined( USE_FOG ) || defined( WET_LOCAL )
{
  float w = uWet.x * uWetOpt.w;
  if ( w > .003 ) {
#ifdef WET_LOCAL
    vec3 wp = vWetP, wn = normalize( vWetN );
#else
    vec3 wp = vFogWorld, wn = inverseTransformDirection( normal, viewMatrix );
#endif
    float px = max( length( dFdx( wp ) ), length( dFdy( wp ) ) ), lod = log2( max( px * 256., 1e-4 ) ), near = smoothstep( .012, .003, px );
    float flat_ = smoothstep( .55, .9, wn.y ), wall = 1. - smoothstep( .3, .75, abs( wn.y ) );
    vec2 axis = abs( wn.x ) > abs( wn.z ) ? vec2( 0., 1. ) : vec2( 1., 0. ); float along = dot( wp.xz, axis );
    vec4 n0 = textureLod( tWet, mix( vec2( along, wp.y ) * .5, wp.xz * .5, flat_ ), lod - 1. );
    float under = smoothstep( -.75, -.1, wn.y );
    // впитало: темнее и гуще; пятнами, пока намокает
    float soak = saturate( w * 1.7 - ( 1. - w ) * n0.r * .9 ) * mix( .35, 1., under );
    diffuseColor.rgb = pow( max( diffuseColor.rgb, vec3( 0. ) ), vec3( 1. + .12 * soak * uWetOpt.x ) ) * mix( 1., .64, soak * uWetOpt.x );
    // стекает: узкие дорожки, вода бежит вниз, пока идёт дождь
    float run = 0.; vec2 slope = vec2( 0. );
    if ( wall * uWetOpt.y > .01 ) {
      vec4 s = textureLod( tWet, vec2( along * 5. + n0.b * .12, wp.y * .22 + uWetTime * .16 ), lod + 2. );
      run = smoothstep( .66 - .26 * w, .8 - .16 * w, s.g ) * wall * uWetOpt.y * w * under; slope = ( s.ba - .5 ) * run * near;
    }
    // лужи: сначала в низинах
    float pool = 0.; vec2 ring = vec2( 0. );
    if ( uWetOpt.z > 0. && wn.y > .5 ) {
      float low = textureLod( tWet, wp.xz * .125, lod - 3. ).r * .65 + n0.g * .35;
      pool = smoothstep( .02, .1, uWetOpt.z * w * 1.15 - low ) * smoothstep( .5, .8, wn.y );
      if ( uWet.y > .01 && pool > 0. && near > 0. ) ring = ( wetRing( wp.xz * 5., 0. ) + wetRing( wp.xz * 8. + .37, 7. ) ) * uWet.y * near;
      diffuseColor.rgb *= 1. - .4 * pool;
    }
    float film = saturate( ( w * 1.35 - n0.g * .55 ) * mix( .75, 1., flat_ ) * under ); film = max( film, max( run, pool ) );
#ifdef STANDARD
    roughnessFactor = mix( roughnessFactor, mix( .3, .07, film ), saturate( film * 1.2 ) * .92 ); roughnessFactor = mix( roughnessFactor, .035, pool );
#endif
    vec3 side = vec3( axis.x, 0., axis.y ), bend = side * slope.x * 1.6 + vec3( 0., slope.y * .7, 0. );
    bend += vec3( n0.b - .5, 0., n0.a - .5 ) * .25 * film * flat_ * ( 1. - pool ) * near;
#ifdef WET_LOCAL
    vec3 up = normalize( vWetUp ), bv = vWetX * bend.x + vWetUp * bend.y + vWetZ * bend.z, rv = vWetX * ring.x + vWetZ * ring.y;
#else
    vec3 up = viewMatrix[ 1 ].xyz, bv = mat3( viewMatrix ) * bend, rv = mat3( viewMatrix ) * vec3( ring.x, 0., ring.y );
#endif
    normal = normalize( mix( normal, up, pool * .94 ) + bv - rv * .3 * pool );
  }
}
#endif
#include <emissivemap_fragment>`;

export function wet<M extends Material>(material: M, o: WetOptions = {}): M {
  if (material.userData.wet) { (material.userData.wet as { value: Vector4 }).value.set(o.porous ?? 1, o.runs ?? 1, o.puddles ?? 0, o.power ?? 1); return material; }
  const own = { value: new Vector4(o.porous ?? 1, o.runs ?? 1, o.puddles ?? 0, o.power ?? 1) }, before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.userData.wet = own;
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r);
    Object.assign(s.uniforms, { uWet, uWetOpt: own, tWet: { value: noiseMap().tex }, uWetTime: shared.uTime });
    if (!s.fragmentShader.includes('#include <emissivemap_fragment>')) throw new Error(`wet: в материале «${material.name}» нет emissivemap_fragment`);
    const local = o.local ? '#define WET_LOCAL\nflat varying vec3 vWetX, vWetUp, vWetZ;\n' : '';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', () => `#include <common>\n${local}${PARS}`).replace('#include <emissivemap_fragment>', () => BODY);
    if (o.local) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWetP, vWetN;\nflat varying vec3 vWetX, vWetUp, vWetZ;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWetP = position; vWetN = normal; vWetX = normalMatrix[ 0 ]; vWetUp = normalMatrix[ 1 ]; vWetZ = normalMatrix[ 2 ];');
  };
  material.customProgramCacheKey = () => `${key}|wet${o.local ? '-local' : ''}`;
  material.needsUpdate = true;
  return material;
}
