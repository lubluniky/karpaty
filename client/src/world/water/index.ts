/** Вода: море, озёра, ручьи и болото одним вызовом. Сцену второй раз не рисуем: отражения считает формула. */
import { BufferAttribute, BufferGeometry, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three';
import type { Engine, System } from '../../engine/types.ts';
import type { WorldData } from '../data.ts';
import { GLSL, surfaceOf, uniforms } from '../sky/common.ts';
import type { Surface } from '../sky/common.ts';

export interface Water extends System {
  /** 0 зеркало лесного озера, 1 неспокойный берег */
  swell: number;
  /** 0 чистая вода, 1 болото в ряске */
  weed: number;
}

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime, uSwell;
varying vec3 vP;
void main(){
  vec3 transformed = position;
  transformed.y += uSwell * .035 * sin(uTime * .7);
  vec4 worldPosition = vec4(transformed, 1.);
  vP = transformed;
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${GLSL}
uniform sampler2D tGround, tWater;
uniform float uSize, uSwell, uWeed, uFine;
varying vec3 vP;
vec2 slope(vec2 p, float lod){ return textureLod(tNoise, p, lod).ba * 2. - 1.; }
/* круги от капель: x — светлый гребень, yz — наклон */
vec3 rings(vec2 p, float t){
  vec2 c = floor(p), f = fract(p) - .5; float h = fract(sin(dot(c, vec2(12.99, 78.23))) * 43758.5);
  float ph = fract(t + h), r = length(f + (vec2(h, fract(h * 57.)) - .5) * .4), w = (r - ph * .34) * 34.;
  float a = exp(-w * w) * (1. - ph) * (1. - ph) * step(.2, fract(h * 91. + floor(t + h) * .37));
  return vec3(a, normalize(f + 1e-4) * a * sign(w));
}
void main(){
  vec2 p = vP.xz, uv = p / uSize + .5;
  vec4 m = texture2D(tWater, uv);
  float dep = texture2D(tGround, uv).g + uSwell * .035 * sin(uTime * .7);
  if (dep < 0.) discard;
  float shore = m.r * 16., dist = distance(cameraPosition, vP);
  vec3 V = (cameraPosition - vP) / dist;
  float px = max(length(dFdx(p)), length(dFdy(p))) * 256., wind = uWind.z;
  vec2 flow = m.ba * 2. - 1.; float run = smoothstep(.04, .3, length(flow));
  /* рябь: два слоя навстречу, в ручье её несёт течение */
  float l1 = log2(max(px * .055, 1.)) , l2 = log2(max(px * .19, 1.));
  vec2 n = slope(p * .055 + uWind.xy * uTime * .012, l1 * .8) * .55 + slope(p.yx * .19 + vec2(uTime * .021, -uTime * .017), l2 * .8) * .45;
  if (run > .01) {
    float a = fract(uTime * .45), b = fract(uTime * .45 + .5);
    vec2 s = slope(p * .33 - flow * a * .5, log2(max(px * .33, 1.))) * (1. - abs(a * 2. - 1.)) + slope(p * .33 - flow * b * .5 + .4, log2(max(px * .33, 1.))) * (1. - abs(b * 2. - 1.));
    n = mix(n, s * 1.5, run);
  }
  float amp = mix(.07, .2, uSwell) * (.6 + wind) + run * .12, crest = 0.;
  if (uRains.x > .01 && dist < 30.) {
    vec3 r = rings(p * 1.7, uTime * 1.5) + rings(p * 2.3 + 7.3, uTime * 1.27 + .4);
    float k = uRains.x * (1. - smoothstep(12., 30., dist));
    n += r.yz * k * 1.6; crest = r.x * k; amp += .05 * k;
  }
  vec3 N = normalize(vec3(n.x * amp, 1., n.y * amp));
  float F = .025 + .975 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + .004; R = normalize(R);
  float rough = .05 + amp * .35 + .035 * l1;

  /* отражение: небо, тёмная стена леса на том берегу, луна, костёр */
  vec3 refl = skyBase(R);
  vec2 far = normalize(R.xz) * min(7. / max(R.y, .08), 60.);
  float bank = max(1. - texture2D(tWater, uv + far * .45 / uSize).r * 16. * .22, 1. - texture2D(tWater, uv + far / uSize).r * 16. * .13);
  refl *= 1. - sat(bank) * .62 * uFine;
  vec3 light = uMoonColor * uMoon.w * .11 + uFogA * .45 + uFireColor * fireAt(vP + vec3(0., .1, 0.)) * 1.5 + beamAt(vP) * .35 + vec3(.5, .7, .8) * uFlash * .4;
  vec3 body = mix(vec3(.040, .055, .052), vec3(.010, .016, .020), smoothstep(.1, 2.2, dep)) * (.35 + light * 5.);
  vec3 Ns = normalize(vec3(n.x * amp * 2.2, 1., n.y * amp * 2.2)), H = normalize(V + uMoon.xyz);
  float nh = max(dot(Ns, H), 0.), a2 = rough * rough * .5, g = nh * nh * (a2 - 1.) + 1., glint = a2 / (g * g) * .055;
  float spark = smoothstep(.5, .95, textureLod(tNoise, p * .23 + uTime * vec2(.03, -.02), l2 * .5).g + n.x * .35);
  vec3 shine = uMoonColor * uMoon.w * min(glint * (.45 + 1.6 * spark), 2.4) * smoothstep(0., .1, uMoon.y);
  if (uFire.w > 0.) {
    vec3 q = uFire.xyz + vec3(0., .55, 0.) - vP; float along = max(dot(q, R), 0.), d2 = dot(q, q) - along * along, s = .3 + pow(along * (rough * .55 + .02), 2.);
    float flick = .85 + .15 * sin(uTime * 9.) * sin(uTime * 13.7);
    shine += uFireColor * exp(-d2 / s) * flick * 2.6 / (1. + dot(q, q) * .0035) * (.55 + .9 * spark) * step(.01, along);
  }

  float hide = 1. - exp(-dep * mix(1.5, 4., uWeed)), edge = smoothstep(0., .1, dep);
  /* пена: волны идут к берегу и рвутся в кружево */
  float lace = textureLod(tNoise, p * .21 + vec2(uTime * .006), l2 * .7).g, slow = textureLod(tNoise, p * .02, 0.).r;
  float wave = sin(shore * 1.5 + uTime * .8 + slow * 9.), foam = smoothstep(.55, 1., wave) * exp(-shore * .33) * uSwell + smoothstep(.13, .02, dep) * (.35 + .4 * uSwell);
  foam = sat(foam * smoothstep(.34, .66, lace) * 1.25 + run * smoothstep(.62, .8, lace) * .35) * edge;

  vec3 c = body * hide * (1. - F) + refl * F + shine * (F * .6 + .4);
  float a = 1. - (1. - hide) * (1. - F);
  c = mix(c, light * vec3(.78, .83, .86), foam * .6); a = mix(a, 1., foam * .6);
  c += light * crest * .5;
  if (uWeed > .01) {
    float w = textureLod(tNoise, p * .031, 0.).r * .72 + textureLod(tNoise, p * .27, max(l2, 0.)).g * .28, e = mix(1., .36, uWeed) + run;
    float mat = smoothstep(e, e + .05, w), grain = textureLod(tNoise, p * 1.1, log2(max(px * 1.1, 1.))).g;
    c = mix(c, light * mix(vec3(.10, .17, .045), vec3(.30, .40, .12), grain), mat); a = mix(a, 1., mat);
  }
  gl_FragColor = vec4(c / max(a, .001), 1.);
  #include <fog_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a * edge, a * edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Крупные квадраты там, где уровень ровный, мелкие вдоль ручьёв. Берег режет проверка глубины. */
function surfaceMesh(s: Surface): BufferGeometry {
  const n = s.size, h = n / 2, pos: number[] = [], idx: number[] = [], { level, wet, bed } = s;
  const corner = (i: number, j: number) => {
    let v = 0, w = 0;
    for (const [x, y] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]] as const) if (x >= 0 && y >= 0 && x < n && y < n && wet[y * n + x]) { v += level[y * n + x]!; w++; }
    return w ? v / w : NaN;
  };
  const quad = (i: number, j: number, k: number, flat: number) => {
    const y = [corner(i, j), corner(i, j + k), corner(i + k, j), corner(i + k, j + k)], o = pos.length / 3, some = y.find((q) => !Number.isNaN(q)) ?? flat;
    for (let t = 0; t < 4; t++) pos.push(i + (t > 1 ? k : 0) - h, Number.isNaN(flat) ? (Number.isNaN(y[t]!) ? some : y[t]!) : flat, j + (t & 1 ? k : 0) - h);
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  };
  const visit = (i: number, j: number, k: number) => {
    let any = false, lo = Infinity, hi = -Infinity;
    for (let y = j; y < j + k; y++) for (let x = i; x < i + k; x++) { const o = y * n + x; if (wet[o]) { any = true; const l = level[o]!; if (l < lo) lo = l; if (l > hi) hi = l; } }
    if (!any) return;
    let fits = hi - lo < 0.012;
    if (fits) for (let y = j; y < j + k && fits; y++) for (let x = i; x < i + k; x++) { const o = y * n + x; if (!wet[o] && bed[o]! < hi + 0.1) { fits = false; break; } }
    if (fits) quad(i, j, k, hi); else if (k <= 2) quad(i, j, k, NaN); else { const q = k / 2; visit(i, j, q); visit(i + q, j, q); visit(i, j + q, q); visit(i + q, j + q, q); }
  };
  const step = 32; for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) visit(i, j, step);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

export function createWater(d: WorldData): Water {
  const s = surfaceOf(d), swell = { value: 1 }, weed = { value: 0 }, fine = { value: 1 };
  const mat = new ShaderMaterial({
    name: 'water', vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: uniforms({ tGround: { value: s.ground }, tWater: { value: s.water }, uSize: { value: s.size }, uSwell: swell, uWeed: weed, uFine: fine }),
  });
  const mesh = new Mesh(surfaceMesh(s), mat); mesh.name = 'water'; mesh.renderOrder = -50; mesh.matrixAutoUpdate = false;
  return {
    get swell() { return swell.value; }, set swell(v) { swell.value = v; },
    get weed() { return weed.value; }, set weed(v) { weed.value = v; },
    init(e: Engine) { swell.value = d.chapter === 1 ? 1 : d.chapter === 3 ? 0.1 : 0.35; weed.value = d.chapter === 3 ? 1 : 0; if (mesh.geometry.index!.count) e.scene.add(mesh); },
    update(_dt, e) { fine.value = e.quality === 'low' ? 0.7 : 1; },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); },
  };
}
