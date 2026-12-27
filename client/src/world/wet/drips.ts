/**
 * Капель с крыши, балок и веток: повисла, набухла, сорвалась, брызнула. Один вызов отрисовки, всё считает шейдер.
 *   const drips = createDrips({ edges: [{ a, b, ground: 0.2 }], perMetre: 4 }); car.add(drips.root); engine.add(drips);
 *   createDrips({ around: 60 }) — капли с веток вокруг камеры, root класть в engine.scene.
 */
import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { System } from '../../engine/types.ts';
import { GLSL, uniforms } from '../sky/common.ts';

/** Край, с которого капает, и высота, где капля разбивается; в осях того, куда положен root. */
export interface Edge { a: Vector3; b: Vector3; ground: number }
export interface Drips extends System { readonly root: Mesh; /** 0–1, сколько капает. */ power: number; /** Скорость поезда вдоль +z предмета: каплю сносит назад. */ speed: number }

const VERT = /* glsl */`
${GLSL}
attribute vec4 aFrom, aR;
uniform float uPower, uSpeed, uAround, uPx;
varying vec2 vQ; varying vec4 vC; flat varying float vKind;
#if NUM_POINT_LIGHTS > 0
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
#endif
void main() {
  float T = mix( 3.2, .9, aR.y * uPower ), t = uTime / T + aR.x * 17., n = floor( t ), s = ( t - n ) * T;
  vec3 p = aFrom.xyz; float floor_ = aFrom.w;
  if ( uAround > .5 ) {
    vec2 box = vec2( 14. ), j = fract( aFrom.xz + fract( n * vec2( .618, .755 ) ) ) * box;
    p.xz = cameraPosition.xz + mod( j - cameraPosition.xz - uOrigin.xz, box ) - box * .5; floor_ = groundAt( p.xz ).r; p.y = floor_ + 2.2 + 3.6 * aR.z;
  }
  float hang = T * .45, drop = p.y - floor_, fall = sqrt( max( drop, .01 ) / 4.9 ), a = step( aR.w, uPower ), size = .0035 + .002 * aR.z;
  vec2 q = position.xy * 2.; vec3 off = vec3( 0. ); float len = size, wide = size; vKind = 0.;
  if ( s < hang ) { float g = s / hang; wide = size * ( .25 + .75 * g ); len = wide * ( 1. + .5 * g * g ); off.y = - len * .7; }
  else { float f = s - hang;
    if ( f < fall ) { off.y = - 4.9 * f * f; off.z = - uSpeed * f * .8; len = max( size * 1.4, 9.8 * f * .011 ); wide = size * .75; }
    else { float h = ( f - fall ) / .16; vKind = 1.; off.y = - drop + .012; off.z = - uSpeed * fall * .8; wide = .012 + .05 * h; len = wide * .7; off.y += len * .5; a *= max( 0., 1. - h ); }
  }
  vec4 w = modelMatrix * vec4( p + off, 1. ); if ( uAround > .5 ) w = vec4( p + off, 1. );
  vec3 to = cameraPosition - w.xyz; float dist = length( to ); to /= dist;
  if ( uAround > .5 ) a *= outside( w.xyz ) * smoothstep( 7., 5., length( w.xz - cameraPosition.xz ) );
  float thin = max( wide, dist * uPx * .6 ); a *= wide / thin; a *= smoothstep( .15, .4, dist );
  vec3 up = vec3( 0., 1., 0. ), side = normalize( cross( up, to ) );
  vec3 c = uFogA * 2.2 + uMoonColor * uMoon.w * .12 + beamAt( w.xyz ) * .05;
#if NUM_POINT_LIGHTS > 0
  vec3 v = ( viewMatrix * w ).xyz;
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) { float d = distance( v, pointLights[ i ].position ), k = max( 0., 1. - d / max( pointLights[ i ].distance, .1 ) ); c += pointLights[ i ].color * k * k / ( 1. + d * d ) * .16; }
#endif
  vQ = q; vC = vec4( c, a );
  gl_Position = a < .01 ? vec4( 2., 2., 2., 1. ) : projectionMatrix * viewMatrix * vec4( w.xyz + side * q.x * thin + up * q.y * len, 1. );
}`;
const FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vC; flat varying float vKind;
void main() {
  float r2 = dot( vQ, vQ ), a, k = 1.;
  if ( vKind > .5 ) { float r = sqrt( r2 ); a = smoothstep( .5, .8, r ) * smoothstep( 1., .85, r ) * step( - .3, vQ.y ); }
  else { a = smoothstep( 1., .7, r2 ); vec2 h = vQ - vec2( - .3, .35 ); k = .5 + .5 * smoothstep( .3, 1., - vQ.y + .5 ) + 5. * smoothstep( .12, .0, dot( h, h ) ); }
  gl_FragColor = vec4( vC.rgb * k, vC.a * a * .9 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createDrips(o: { edges?: Edge[]; perMetre?: number; around?: number; seed?: number }): Drips {
  let seed = o.seed ?? 77; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const from: number[] = [], v = new Vector3();
  for (const e of o.edges ?? []) { const n = Math.max(1, Math.round(e.a.distanceTo(e.b) * (o.perMetre ?? 4))); for (let i = 0; i < n; i++) { v.lerpVectors(e.a, e.b, (i + rnd()) / n); from.push(v.x, v.y, v.z, e.ground); } }
  for (let i = 0; i < (o.around ?? 0); i++) from.push(rnd(), 0, rnd(), 0);
  const n = from.length / 4, g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute('aFrom', new InstancedBufferAttribute(new Float32Array(from), 4)); g.setAttribute('aR', new InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, rnd), 4)); g.instanceCount = n;
  const u = { uPower: { value: 1 }, uSpeed: { value: 0 }, uAround: { value: o.around ? 1 : 0 }, uPx: { value: 0.0012 } };
  const m = new ShaderMaterial({ name: 'drips', uniforms: { ...UniformsUtils.clone(UniformsLib.lights), ...uniforms(u) }, vertexShader: VERT, fragmentShader: FRAG, lights: true, transparent: true, depthWrite: false, side: DoubleSide });
  const root = new Mesh(g, m); root.name = 'drips'; root.frustumCulled = false; root.renderOrder = 55;
  const self: Drips = {
    root, power: 1, speed: 0,
    update(_dt, e) { u.uPower.value = self.power; u.uSpeed.value = self.speed; root.visible = self.power > 0.01; const c = e.camera; u.uPx.value = 2 * Math.tan(c.fov * Math.PI / 360) / e.renderer.domElement.height; },
    dispose() { root.removeFromParent(); g.dispose(); m.dispose(); },
  };
  return self;
}
