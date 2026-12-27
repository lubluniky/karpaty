/** Материал растений: Lambert движка, наши ветер, рубка, растворение, просвет листвы. Программа одна на все породы и уровни. */
import { Color, DoubleSide, MeshDepthMaterial, MeshLambertMaterial, Vector4, type Material, type Texture } from 'three';
import { shared } from '../../engine/shared.ts';
import type { Atlas } from './textures.ts';

/** Экземпляр — 12 чисел: iA x y z масштаб; iB поворот, зерно, время удара, время падения; iC уклон x z, куда падать, состояние (1 собрано). */
export const STRIDE = 12;
export const NEVER = 1e9;

export const common = {
  uAlb: { value: null as Texture | null }, uNrm: { value: null as Texture | null }, uSolids: { value: 0 },
  /** мох или снег сверху: цвет и сколько */
  uCap: { value: new Vector4(0.13, 0.2, 0.06, 1) },
  uTintA: { value: new Color(0.82, 1.0, 0.72) }, uTintB: { value: new Color(1.5, 1.08, 0.5) },
};

const INST = /* glsl */`
attribute vec4 aA; attribute vec4 aB; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
uniform float uTime; uniform vec3 uWind; uniform vec4 uLod; uniform vec4 uWalkers[6];
varying vec3 vPUv; varying vec4 vPA; varying vec3 vPFade; varying vec3 vPW;
void zPlant(inout vec3 p, inout vec3 n) {
  float s = sin(iB.x), c = cos(iB.x), k = aB.y / 255., cut = .42;
  float fallT = uTime - iB.w; bool falling = fallT >= 0. && iC.w < 1.5;
  if (falling && p.y < cut) { p.xz *= .02; p.y = cut; }
  if (iC.w > 1.5) p *= 1. - smoothstep(0., .5, fallT); else if (iC.w > .5 && aB.z > .5) p *= 0.;
  p *= iA.w; cut *= iA.w;
  p.xz = vec2(p.x * c + p.z * s, p.z * c - p.x * s); n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s);
  p.y += dot(p.xz, iC.xy);
  float ph = iB.y * 6.2832, gust = .5 + .5 * sin(uTime * .8 - dot(iA.xz, uWind.xy) * .11 + ph * .4), amp = uWind.z * (.3 + .9 * gust * gust);
  vec2 dir = vec2(sin(iC.z), cos(iC.z));
  vec2 sway = uWind.xy * (.55 + .3 * sin(uTime * 1.35 + ph)) + vec2(-uWind.y, uWind.x) * .22 * sin(uTime * 1.02 + ph * 2.);
  p.xz += sway * k * k * amp * 1.5 * iA.w;
  float f = aA.y, t = uTime * (1.6 + aA.z * 1.3) + aA.z * 40. + ph;
  p += f * vec3(sin(t) + .4 * sin(t * 2.7), .35 * sin(t * 1.9 + 1.), cos(t * .87) + .4 * cos(t * 3.1)) * (.035 + .16 * amp);
  float ht = uTime - iB.z;
  if (ht >= 0. && ht < 1.4) { float e = exp(-ht * 4.2) * sin(ht * 31.); p.xz += dir * e * (.05 + .3 * k) * min(1., p.y); p += f * vec3(sin(t * 9.), cos(t * 8.), sin(t * 7.)) * .16 * exp(-ht * 3.); }
  if (falling) {
    float q = min(fallT / 1.65, 1.), th = 1.53 * q * q * q + (fallT > 1.65 ? -.07 * abs(sin((fallT - 1.65) * 7.)) * exp(-(fallT - 1.65) * 3.6) : 0.);
    float al = dot(p.xz, dir), y = p.y - cut, cs = cos(th), sn = sin(th), na = dot(n.xz, dir);
    p.xz += dir * (al * cs + y * sn - al); p.y = y * cs - al * sn + cut * (1. - .55 * q * q); p.y = max(p.y, -.12 + .3 * f * aA.z);
    n.xz += dir * (na * cs + n.y * sn - na); n.y = n.y * cs - na * sn;
  }
  p += iA.xyz;
  float d = distance(iA.xyz, cameraPosition);
  vPFade = vec3(smoothstep(uLod.x, uLod.y, d), smoothstep(uLod.z, uLod.w, d), falling ? smoothstep(3.4, 4.8, fallT) : 0.);
  vPUv = vec3(uv, aB.x); vPA = vec4(aA.x, aA.w, iB.y, aB.z); vPW = p;
}`;

const FRAG_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform float uSolids; uniform vec4 uCap; uniform vec3 uTintA; uniform vec3 uTintB; uniform vec4 uWalkers[6]; uniform vec4 uFire;
varying vec3 vPUv; varying vec4 vPA; varying vec3 vPFade; varying vec3 vPW;
float gLeaf = 0.; vec3 gTrans = vec3(0.);
float zNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
/** Что стоит между камерой и героем, тает: договор с forge-play. */
float zVeil() {
  float near = 1. - smoothstep(1.1, 1.7, distance(vPW, cameraPosition));
  if (uWalkers[0].w <= 0.) return near;
  vec3 a = cameraPosition, ab = uWalkers[0].xyz + vec3(0., 1.2, 0.) - a; float L = length(ab), t = dot(vPW - a, ab) / (L * L);
  if (t >= .97 || t < 0.) return near;
  float r = distance(vPW, a + ab * t); return max(near, (1. - smoothstep(.75, 1.35, r)) * (1. - smoothstep(.86, .97, t)) * .94);
}`;

const LIT = /* glsl */`
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction ), back = saturate( dot( geometryViewDir, - directLight.direction ) );
  float wrap = mix( saturate( nl ), saturate( nl * .62 + .38 ), gLeaf ), b2 = back * back;
  float rim = pow( 1. - saturate( dot( geometryNormal, geometryViewDir ) ), 3. ) * b2 * ( 1. - gLeaf ) * .8;
  reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * ( ( wrap + rim ) * material.diffuseColor + gTrans * ( .22 + 1.5 * b2 * b2 ) * saturate( .55 - nl * .6 ) );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

const ALB = /* glsl */`
bool zLeaf = vPUv.z > uSolids - .5; vec3 zUv = vec3(vPUv.xy, floor(vPUv.z + .5));
vec4 zT = texture(uAlb, zUv); vec4 zM = texture(uAlb, vec3(vPUv.xy * vec2(1., .31) + vec2(.37, .11 + vPA.z), zUv.z));
if (zLeaf) { float a = (zT.a - .5) / max(fwidth(zT.a), .001) + .5; if (a < .5) discard; }
float zN = zNoise(gl_FragCoord.xy);
if (zN >= vPFade.x || zN < max(vPFade.y, vPFade.z) || zN < zVeil()) discard;
`;

export function plantMaterial(lod: Vector4): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, common, { uTime: shared.uTime, uWind: shared.uWind, uWalkers: shared.uWalkers, uFire: shared.uFire, uLod: { value: lod } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${INST}`)
      .replace('#include <beginnormal_vertex>', 'vec3 transformed = position; vec3 objectNormal = normal; zPlant(transformed, objectNormal);').replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <lights_lambert_pars_fragment>', LIT)
      .replace('#include <map_fragment>', /* glsl */`${ALB}
        vec3 zc = zT.rgb;
        if (zLeaf) { zc *= mix(vec3(1.), mix(uTintA, uTintB, smoothstep(.45, 1., vPA.z) * .85), vPA.y); gLeaf = 1.; }
        else {
          zc *= mix(1., .72 + .5 * dot(zM.rgb, vec3(.34)), .7);
          float burn = smoothstep(.32, .62, vPA.y + (.5 - zM.a) * .5 + (.5 - zT.a) * .25 - .04);
          zc = mix(zc, vec3(.032, .027, .026) + zc * .12 * zM.a, burn * step(.001, vPA.y) * (1. - vPA.w));
        }
        diffuseColor.rgb *= zc;`)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;
        { vec3 q0 = dFdx(vPW), q1 = dFdy(vPW); vec2 u0 = dFdx(vPUv.xy), u1 = dFdy(vPUv.xy); vec3 up = normalize(viewMatrix[1].xyz);
          if (!zLeaf) {
            q0 = (viewMatrix * vec4(q0, 0.)).xyz; q1 = (viewMatrix * vec4(q1, 0.)).xyz;
            vec3 a = cross(q1, normal), b = cross(normal, q0), tT = a * u0.x + b * u1.x, tB = a * u0.y + b * u1.y; float k = inversesqrt(max(max(dot(tT, tT), dot(tB, tB)), 1e-20));
            vec4 nt = texture(uNrm, zUv); vec3 mn = nt.xyz * 2. - 1.; normal = normalize(tT * k * mn.x + tB * k * mn.y + normal * mn.z);
          }
          float upn = dot(normal, up), cap = uCap.w * (zLeaf ? step(1.01, uCap.w) : vPA.w) * smoothstep(.28, .72, upn * .85 + (zT.a - .5) * .35 * (zLeaf ? 0. : 1.) + (zM.g - .4) * .5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uCap.rgb * (.55 + .95 * zM.a), saturate(cap));
          diffuseColor.rgb *= vPA.x; gTrans = zLeaf ? diffuseColor.rgb * vec3(1.5, 1.25, .6) * (vPA.w < .5 ? 1. : .25) : vec3(0.);
        }`);
  };
  m.customProgramCacheKey = () => 'karpaty-plant';
  return m;
}
export function plantDepth(): Material {
  const m = new MeshDepthMaterial({ side: DoubleSide }), lod = new Vector4(-2, -1, 1e8, 1e9);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, common, { uTime: shared.uTime, uWind: shared.uWind, uWalkers: shared.uWalkers, uFire: shared.uFire, uLod: { value: lod } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${INST}`).replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 zNn = normal; zPlant(transformed, zNn);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', 'if (vPUv.z > uSolids - .5 && texture(uAlb, vec3(vPUv.xy, floor(vPUv.z + .5))).a < .42) discard; if (zNoise(gl_FragCoord.xy) < vPFade.z) discard;');
  };
  m.customProgramCacheKey = () => 'karpaty-plant-depth';
  return m;
}
/** Привязка общего атласа ко всем материалам растений. */
export function bindAtlas(a: Atlas) { common.uAlb.value = a.albedo; common.uNrm.value = a.normal; common.uSolids.value = a.solids; }
