/** Материал леса: Lambert движка плюс ветер, рубка, растворение уровней, мох, блик мокрой коры, просвет хвои. Программа одна на все породы. */
import { Color, DoubleSide, MeshDepthMaterial, MeshLambertMaterial, Vector4, type Material, type Texture } from 'three';
import { shared } from '../../engine/shared.ts';
import { LAYER, SOLIDS } from './textures.ts';

/**
 * Экземпляр — 16 чисел: iA мировые x y z и масштаб; iB поворот, зерно, время удара (у падающей — подъём земли по ходу падения), время падения;
 * iC уклон x z, куда падать, вид картинки вдали, 1 — стоит с наклоном, 2 — исчезает на месте, 3 — пень срубленной (iC.x — его рост);
 * iD когда началась смена уровня и куда: 1 проявляется, −1 тает, 0 стоит; куда рубили и зарубка: целое — радиус ствола в мм, дробь — глубина в поперечниках, 0 — нет.
 */
export const STRIDE = 16, FADE = 0.45, NEVER = 1e9;
/** Рубка: высота реза у ели роста 1, м; удар о землю, начало и конец таяния, секунды от последнего удара топора. Звук tree_fall выверен по FELL. */
export const STUMP_H = 0.42, CUT = 1, FELL = 1.5, MELT = 4.2, MELTED = 5.4;
/** Угол падения: треск, потом разгон до угла a. Обратный счёт в index.ts, соседям нужно знать, когда их заденет. */
export const FALL_FROM = 0.1, FALL_POW = 2.3;
const glsl = (n: number) => n.toFixed(3);

export const common = {
  uAlb: { value: null as Texture | null }, uNrm: { value: null as Texture | null },
  /** мох (или снег в горах) сверху: оттенок и сколько */
  uCap: { value: new Vector4(0.42, 0.38, 0.36, 1) },
  /** хвоя и подлесок: оттенок; w — сколько снега на лапах */
  uNeedle: { value: new Vector4(0.55, 0.6, 0.59, 0) },
  /** Порог края листа: со сглаживанием край уходит в покрытие, без него режем посередине. */
  uEdge: { value: 0.5 },
};
/** Снег по ходу пути, от forge-biome: от мировой z = x до z = y сила идёт от z к w. */
const snowy = (shared as { uSnowy?: { value: Vector4 } }).uSnowy ?? { value: new Vector4(0, 1, 0, 0) };
const SNOW = 'float zSnow(float z) { return mix(uSnowy.z, uSnowy.w, smoothstep(uSnowy.x, uSnowy.y, z)); }';
const ours = (lod: Vector4, low = false) => ({ ...common, uSnowy: snowy, uLow: { value: low ? 1 : 0 }, uTime: shared.uTime, uWind: shared.uWind, uWalkers: shared.uWalkers, uOrigin: shared.uOrigin, uLod: { value: lod } });

const INST = /* glsl */`
attribute vec4 aA; attribute vec4 aB; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
uniform float uTime; uniform vec3 uWind; uniform vec4 uLod; uniform vec4 uWalkers[6]; uniform vec3 uOrigin; uniform vec4 uSnowy; uniform float uLow;
varying vec3 vPUv; varying vec4 vPA; varying vec4 vPFade; varying vec3 vPW; varying vec4 vCutP; varying vec4 vCutV; varying vec2 zSide;
${SNOW}
void zPlant(inout vec3 p, inout vec3 n) {
  float s = sin(iB.x), c = cos(iB.x), k = aB.y / 255., cut = ${glsl(CUT)}, fallT = uTime - iB.w;
  bool falling = fallT >= 0. && iC.w < 1.5;
  // комель острый, как от топора: кольцо под резом сходится в точку
  if (falling && p.y < cut - .01) { p.xz *= .05; p.y = cut - .16; }
  if (iC.w > 2.5) { cut = ${glsl(STUMP_H)} * iC.x; if (p.y > 0.) p.y *= iC.x; }
  if (iC.w > 1.5 && iC.w < 2.5) p *= 1. - smoothstep(0., .45, fallT);
  float snow = zSnow(iA.z); p *= 1. - uLow * smoothstep(.12, .55, snow + (iB.y - .5) * .2 * step(.001, snow)); // мелкая зелень под снегом
  p *= iA.w; cut *= iA.w;
  vec3 c0 = p, eye = cameraPosition - iA.xyz + uOrigin; vec2 le = vec2(0.); if (iC.w > .5 && iC.w < 1.5 && !falling) le = iC.xy * cut;
  c0.xz = vec2(c0.x * c + c0.z * s, c0.z * c - c0.x * s); eye.xz += vec2(le.x * c + le.y * s, le.y * c - le.x * s);
  if (iC.w > .5 && iC.w < 1.5) p.xz -= iC.xy * max(0., p.y - cut * step(0., fallT));
  p.xz = vec2(p.x * c + p.z * s, p.z * c - p.x * s); n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s);
  if (iC.w < 2.5) p.y += dot(p.xz, iC.xy);
  float fq = falling ? clamp((fallT - ${glsl(FALL_FROM)}) / ${glsl(FELL - FALL_FROM)}, 0., 1.) : 0.;
  // макушки ходят медленно и вразнобой, лапы вздыхают
  float ph = iB.y * 6.2832, gust = .5 + .5 * sin(uTime * .47 - dot(iA.xz, uWind.xy) * .045 + ph * .3), amp = uWind.z * (.35 + .9 * gust * gust) * (1. - fq);
  vec2 dir = vec2(sin(iC.z), cos(iC.z));
  vec2 sway = uWind.xy * (.5 + .34 * sin(uTime * .83 + ph)) + vec2(-uWind.y, uWind.x) * .3 * sin(uTime * .61 + ph * 2.);
  p.xz += sway * k * k * amp * 2.1 * iA.w;
  float f = aA.y, t = uTime * (1.1 + aA.z * .9) + aA.z * 40. + ph;
  p += f * vec3(sin(t), .8 * sin(t * 1.31 + 1.), cos(t * .87)) * (.02 + .13 * amp);
  if (aB.w > 0.) for (int i = 0; i < 6; i++) { vec4 w = uWalkers[i]; if (w.w > 0.) {
    vec2 q = p.xz + iA.xz - uOrigin.xz - w.xz; float l = length(q), e = (1. - smoothstep(w.w * .3, w.w, l)) * step(abs(iA.y - w.y), 1.5) * aB.w / 255.; p.xz += q / max(l, .05) * e * .3; p.y *= 1. - .6 * e; } }
  float ht = uTime - iB.z;
  if (!falling && ht >= 0. && ht < 1.4) { float e = exp(-ht * 4.2) * sin(ht * 34.); p.xz += dir * e * (.012 + .4 * k) * min(1., p.y * .5); p += f * vec3(sin(t * 9.), cos(t * 8.), sin(t * 7.)) * .1 * exp(-ht * 3.); }
  if (falling) {
    // трещит, клонится, рушится, отскакивает
    float bt = fallT - ${glsl(FELL)}, th = .04 * smoothstep(0., .12, fallT) * (1. - fq) + (1.54 - atan(iB.z)) * pow(fq, ${glsl(FALL_POW)}) - (bt > 0. ? .05 * abs(sin(bt * 7.)) * exp(-bt * 3.6) : 0.);
    float al = dot(p.xz, dir), y = p.y - cut, cs = cos(th), sn = sin(th), na = dot(n.xz, dir);
    p.xz += dir * (al * cs + y * sn - al); float py = cut * (1. - .5 * fq * fq); p.y = y * cs - al * sn + py; p.y = max(p.y, -.12 + .5 * f * aA.z + max(0., dot(p.xz, dir)) * iB.z);
    float ea = dot(eye.xz, dir), ey = eye.y - py; eye.xz += dir * (ea * cs - ey * sn - ea); eye.y = ey * cs + ea * sn + cut;
    n.xz += dir * (na * cs + n.y * sn - na); n.y = n.y * cs - na * sn;
  }
  // зарубка: место на стволе и луч от глаза в осях дерева (к рубящему, вверх от реза, вбок), дальше считает фрагмент
  vCutP = vec4(0.); vCutV = vec4(0.); zSide = -vec2(sin(iD.z), cos(iD.z));
  if (iD.w > 0. && abs(aB.x - ${LAYER.bark}.) < .5 && f == 0.) {
    vec2 sd = zSide, sp = vec2(-sd.y, sd.x); vec3 ev = c0 - eye; float R = floor(iD.w) * .001;
    vCutP = vec4(dot(c0.xz, sd), c0.y - cut, dot(c0.xz, sp), R - fract(iD.w) * 2. * R + 10.); vCutV = vec4(dot(ev.xz, sd), ev.y, dot(ev.xz, sp), falling ? -R : R);
  }
  p += iA.xyz - uOrigin;
  float d = distance(iA.xyz - uOrigin, cameraPosition);
  vPFade = vec4(smoothstep(uLod.x, uLod.y, d), smoothstep(uLod.z, uLod.w, d), falling ? smoothstep(${glsl(MELT)}, ${glsl(MELTED)}, fallT) : 0., snow);
  if (iD.y > 0.) vPFade.x = min(vPFade.x, clamp((uTime - iD.x) / ${FADE.toFixed(2)}, 0., 1.)); else if (iD.y < 0.) vPFade.y = max(vPFade.y, clamp((uTime - iD.x) / ${FADE.toFixed(2)}, 0., 1.));
  vPUv = vec3(uv, aB.x); vPA = vec4(aA.x, aA.w, iB.y, aB.z); vPW = p;
}`;
/** Белый шум: растворение читается зерном хвои, а не сеткой. */
const NOISE = 'float zNoise(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
const FRAG = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform vec4 uCap; uniform vec4 uNeedle; uniform float uEdge;
varying vec3 vPUv; varying vec4 vPA; varying vec4 vPFade; varying vec3 vPW; varying vec4 vCutP; varying vec4 vCutV; varying vec2 zSide;
float gLeaf = 0., gGloss = 0.; vec3 gTrans = vec3(0.);
${NOISE}`;
const LIT = /* glsl */`
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction; float nl = dot( geometryNormal, L ), back = saturate( dot( geometryViewDir, - L ) ), b2 = back * back;
  float wrap = mix( saturate( nl ), saturate( nl * .7 + .3 ), gLeaf ), nh = saturate( dot( geometryNormal, normalize( L + geometryViewDir + 1e-4 ) ) );
  float rim = pow( 1. - saturate( dot( geometryNormal, geometryViewDir ) ), 3. ) * b2 * ( 1. - gLeaf );
  reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * ( ( wrap + rim ) * material.diffuseColor + gTrans * ( .15 + 1.6 * b2 * b2 ) * saturate( .5 - nl * .6 ) + gGloss * pow( nh, 34. ) * saturate( nl * 4. ) );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
const S0 = SOLIDS.toFixed(1);

export function plantMaterial(lod: Vector4, low = false): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, ours(lod, low));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${INST}`)
      .replace('#include <beginnormal_vertex>', 'vec3 transformed = position; vec3 objectNormal = normal; zPlant(transformed, objectNormal);').replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <lights_lambert_pars_fragment>', LIT)
      .replace('#include <map_fragment>', /* glsl */`
        bool leaf = vPUv.z > ${S0} - .5, cutWood = !leaf && vPA.w > 1.5; vec3 zu = vec3(vPUv.xy, floor(vPUv.z + .5));
        vec4 zT = texture(uAlb, zu), zM = texture(uAlb, vec3(vPW.xz * .5 + vPW.y * vec2(.31, .43), 2.)); vec3 zN = texture(uNrm, zu).xyz;
        // край листа держит толщину в точку на любом расстоянии
        if (leaf) { float ed = clamp((zT.a - .5) / max(fwidth(zT.a), .001) + .5, 0., 1.); if (ed < uEdge) discard; diffuseColor.a = ed; }
        // вплотную к глазам хвоя редеет плавно, с полутора метров; ствол остаётся стволом до последнего
        float zR = zNoise(gl_FragCoord.xy);
        if (zR >= vPFade.x || zR < max(vPFade.y, vPFade.z) || zR < 1. - (leaf ? smoothstep(.4, 1.7, distance(vPW, cameraPosition)) : smoothstep(.22, .55, distance(vPW, cameraPosition)))) discard;
        vec3 zc = zT.rgb; gLeaf = leaf ? 1. : 0.;
        // зарубка — клин, вынутый из круглого ствола: луч идёт дальше, до одной из двух щёк
        vec3 zCut = vec3(0.); float zDeep = 0.;
        if (vCutP.w > 0.) {
          vec3 q = vCutP.xyz, r = vCutV.xyz; vec4 zW = textureLod(uAlb, vec3(q.z * 1.7 + vPA.z, q.y * .5 + q.x * .3, 2.), 1.); q.y += .03 * (zW.a - .5);
          float R = abs(vCutV.w), s0 = vCutP.w - 10. + .05 * (zW.a - .5) + .01 * sin(q.z * 57. + vPA.z * 40.) + .007 * sin(q.z * 131. + vPA.z * 90.);
          // четыре грани: косой верх (1,1), почти ровный низ (6) и обе сходятся к бокам, чтобы кора там осталась целой
          vec3 k0 = vec3(1., -1.1, -.4), k1 = vec3(1., -1.1, .4), k2 = vec3(1., 6., -.4), k3 = vec3(1., 6., .4); vec4 g = vec4(dot(q, k0), dot(q, k1), dot(q, k2), dot(q, k3)) - s0;
          if (vCutV.w < 0. && vCutP.y < -.004) { zCut = vec3(.8, .6, 0.); zDeep = 1.; }
          else if (min(min(g.x, g.y), min(g.z, g.w)) > 0.) {
            if (!cutWood && dot(q.xz, r.xz) > 0.) discard;
            vec4 a = vec4(dot(r, k0), dot(r, k1), dot(r, k2), dot(r, k3)), t4 = mix(vec4(1e3), -g / min(a, vec4(-1e-4)), step(a, vec4(-1e-4))); float t = min(min(t4.x, t4.y), min(t4.z, t4.w)); q += r * t;
            if (dot(q.xz, q.xz) > R * R * 1.3) discard;
            bool top = min(t4.x, t4.y) < min(t4.z, t4.w); zCut = top ? vec3(.95, -.3, 0.) : vec3(.16, .98, 0.); zDeep = mix(.4, 1., smoothstep(0., .14, q.x - s0)) * (top ? .8 : 1.);
          }
          if (zDeep > 0.) { float chop = fract(q.y * 13. + 2.3 * sin(q.z * 19. + vPA.z * 9.)), gr = .5 + .5 * sin(q.z * 190. + 14. * zW.a); zc = mix(vec3(.15, .09, .046), vec3(.28, .185, .1), .22 + .22 * gr + .5 * zW.a + .2 * chop) * zDeep; cutWood = true; }
        }
        if (zDeep > 0.) {}
        else if (leaf) {
          bool low = zu.z > 3.5; if (!low) zc = max(zc, vec3(.04, .053, .02)); float g = dot(zc, vec3(.3, .55, .15)); // в провалах между иглами цвет почти чёрный: без пола лапа рвётся на клочья
          // подлесок глуше хвои: зелень выцвела, каждый третий куст рыжеет
          zc = mix(vec3(g), zc, low ? .46 : .72) * uNeedle.rgb * (.82 + .36 * vPA.z); if (low) zc *= 1.35 * mix(vec3(1.), vec3(1.3, .92, .66), smoothstep(.6, 1., fract(vPA.z * 7.3)));
        }
        else if (zu.z > 1.5) zc *= uCap.rgb * 1.15;
        else if (cutWood) { float r = length(vPUv.xy), a = atan(vPUv.y, vPUv.x), w = r + .03 * sin(a * 3. + vPA.z * 9.) + .012 * sin(a * 11.); zc = mix(vec3(.24, .155, .083), vec3(.34, .24, .14), .5 + .32 * sin(w * 74. + 2.5 * sin(w * 9.)) + .3 * (zM.a - .5)) * (.6 + .7 * zM.a) * (1. - .55 * smoothstep(.965, .995, sin(a * 5. + w * 3.)) * smoothstep(.15, .5, r)); zc = mix(zc, vec3(.05, .035, .025), smoothstep(.9, .95, r));
          // старый срез посерел до тона коры и зарос: светлый круг в тумане висел бы без ствола
          if (vPA.y > .5) zc = mix(vec3(dot(zc, vec3(.3, .55, .15))), zc, .45) * .3 * mix(vec3(1.), vec3(.62, .8, .5), smoothstep(.35, .65, zM.g + .25 * r));
          else if (vPA.y > .1) zc *= .62; }
        diffuseColor.rgb *= zc;`)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        float faceDirection = 1.; vec3 normal = normalize(vNormal), up = normalize(viewMatrix[1].xyz);
        { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 u0 = dFdx(vPUv.xy), u1 = dFdy(vPUv.xy);
          vec3 a = cross(q1, normal), b = cross(normal, q0), tT = a * u0.x + b * u1.x, tB = -(a * u0.y + b * u1.y); float k = inversesqrt(max(max(dot(tT, tT), dot(tB, tB)), 1e-20));
          vec3 mn = vec3(zN.xy * 2. - 1., 0.) * (leaf ? .8 : 1.35); mn.z = sqrt(max(.05, 1. - min(.9, dot(mn.xy, mn.xy)))); if (cutWood) mn = vec3(0., 0., 1.);
          normal = normalize(tT * k * mn.x + tB * k * mn.y + normal * mn.z);
          if (zDeep > 0.) normal = normalize((viewMatrix * vec4(zCut.x * zSide.x, zCut.y, zCut.x * zSide.y, 0.)).xyz);
          float upn = dot(normal, up), h = zT.a, cap;
          if (leaf) { cap = max(uNeedle.w, vPFade.w) * smoothstep(.1, .6, upn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .77, .82), cap); }
          else {
            // мох ползёт от корней и сверху, забирается в щели
            cap = cutWood ? 0. : uCap.w * smoothstep(.42, .7, vPA.y * .62 + upn * .34 * step(.12, vPA.y) + (.5 - h) * .3 + (zM.g - .22) * 1.1);
            diffuseColor.rgb = mix(diffuseColor.rgb, zM.rgb * uCap.rgb, cap);
            float sn = vPFade.w * smoothstep(.3, .62, upn + (h - .5) * .3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .77, .82), sn); cap = max(cap, sn);
            gGloss = (1. - cap) * (.015 + .11 * h * h) * (cutWood ? .15 : 1.);
          }
          diffuseColor.rgb *= vPA.x; gTrans = leaf ? diffuseColor.rgb * vec3(1.25, 1.2, .7) : vec3(0.);
        }
        vec3 nonPerturbedNormal = normal;`);
  };
  m.customProgramCacheKey = () => 'forest';
  return m;
}
export function plantDepth(): Material {
  const m = new MeshDepthMaterial({ side: DoubleSide }), lod = new Vector4(-2, -1, 1e8, 1e9);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, ours(lod));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${INST}`).replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 zNn = normal; zPlant(transformed, zNn);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', `if (vPUv.z > ${S0} - .5 && texture(uAlb, vec3(vPUv.xy, floor(vPUv.z + .5))).a < .45) discard; if (zNoise(gl_FragCoord.xy) < vPFade.z) discard;`);
  };
  m.customProgramCacheKey = () => 'forest-depth';
  return m;
}

/** Дальняя ель — плоская картинка, повёрнутая к глазу. Четыре снимка по кругу, между соседними — растворение. */
export const VIEWS = 4, SORTS = 6, ROWS = Math.ceil(SORTS * VIEWS / 8);
export const far = { uFar: { value: null as Texture | null }, uSize: { value: Array.from({ length: SORTS }, () => new Vector4(1, 1, 0, 0)) } };
export function farMaterial(lod: Vector4): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, ours(lod), far);
    s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
      attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD; uniform vec3 uOrigin; uniform vec3 uWind; uniform float uTime; uniform vec4 uLod; uniform vec4 uSize[${SORTS}]; uniform vec4 uSnowy;
      varying vec4 vFar; varying vec4 vFar2; varying vec3 vTurn; ${SNOW}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 base = iA.xyz - uOrigin; vec2 c2 = cameraPosition.xz - base.xz; float az = atan(c2.x, c2.y), d = distance(base, cameraPosition), ph = iB.y * 6.2832; vec2 w = normalize(c2); vec4 z = uSize[int(iC.w)];
        vec3 transformed = base + (vec3(w.y, 0., -w.x) * position.x * z.x + vec3(0., position.y * z.y, 0.)) * iA.w, objectNormal = vec3(w.x, .3, w.y);
        transformed.xz += uWind.xy * uWind.z * position.y * position.y * (.5 + .34 * sin(uTime * .83 + ph)) * 1.2 - iC.xy * position.y * z.y * iA.w;
        float ft = clamp((uTime - iD.x) / ${FADE.toFixed(2)}, 0., 1.); vTurn = vec3(mod((az - iB.x) / 6.2832 * ${VIEWS}. + 8., ${VIEWS}.), iD.y < 0. ? ft : 0., zSnow(iA.z)); vFar = vec4(position.x * .5 + .5, position.y, iC.w, iD.y > 0. ? ft : 1.); vFar2 = vec4(w.y, -w.x, iB.y, 1. - smoothstep(uLod.z, uLod.w, d));`).replace('#include <begin_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uFar; uniform float uEdge; varying vec4 vFar; varying vec4 vFar2; varying vec3 vTurn; ${NOISE}`)
      .replace('#include <map_fragment>', /* glsl */`
        float r = zNoise(gl_FragCoord.xy), r2 = zNoise(gl_FragCoord.yx + 17.); if (r >= vFar.w || r < vTurn.y || r >= vFar2.w) discard;
        float v0 = floor(vTurn.x), v = mod(v0 + step(r2, smoothstep(.42, .58, vTurn.x - v0)), ${VIEWS}.), id = vFar.z * ${VIEWS}. + v; vec2 fu = vec2(vFar.x, vFar.y);
        vec2 cell = vec2(mod(id, 8.), floor(id / 8.)), q = (cell + clamp(fu, .008, .992)) / vec2(8., ${ROWS}.);
        vec4 t = textureGrad(uFar, q, dFdx(fu) / vec2(8., ${ROWS}.), dFdy(fu) / vec2(8., ${ROWS}.)); float mip = max(0., log2(max(length(dFdx(fu * vec2(192., 512.))), length(dFdy(fu * vec2(192., 512.))))));
        float fa = t.a * (1. + mip * .3), ed = clamp((fa - .5) / max(fwidth(fa), .001) + .5, 0., 1.); if (ed < uEdge) discard; diffuseColor.a = ed; vec3 far = t.rgb / max(t.a, .3); far *= far; far = mix(vec3(dot(far, vec3(.3, .55, .15))), far, .72); far *= .82 + .36 * vFar2.z; if (vTurn.z > 0.) far = mix(far, vec3(.72, .77, .82), vTurn.z * .9 * smoothstep(-.02, .12, (far.g - far.r) / (far.g + .002)) * smoothstep(.001, .022, far.g)); diffuseColor.rgb *= far;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 nW = normalize(vec3(vFar2.x, 0., vFar2.y) * (vFar.x * 2. - 1.) * 1.1 + vec3(-vFar2.y, .35, vFar2.x) * .8); vec3 normal = normalize((viewMatrix * vec4(nW, 0.)).xyz); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'forest-far';
  return m;
}
export const tint = (o: { cap?: Color; moss?: number; needle?: Color; snow?: number }) => { const c = common.uCap.value, n = common.uNeedle.value; if (o.cap) c.set(o.cap.r, o.cap.g, o.cap.b, c.w); if (o.moss !== undefined) c.w = o.moss; if (o.needle) n.set(o.needle.r, o.needle.g, o.needle.b, n.w); if (o.snow !== undefined) n.w = o.snow; };
