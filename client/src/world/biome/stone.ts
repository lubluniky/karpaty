/**
 * Камень тоннелей и виадуков: один материал на всё, фактуры те же, что у земли (ground.ts), своих картинок нет.
 * uv — метры вдоль и поперёк поверхности. k: x — тёсаная кладка вместо скалы, y > 0 — на пологом хвоя и мох, y < 0 — щебень, z — побелка, w — копоть и тень.
 */
import { MeshStandardMaterial } from 'three';
import { shared } from '../../engine/shared.ts';
import { ground, REPEAT } from '../ground.ts';

const rep = (l: number) => (REPEAT[l]! / 64).toFixed(5);
const VERT = 'attribute vec4 k; varying vec4 vK; varying vec2 vM; varying vec3 vAt, vUp;';
const FRAG = /* glsl */`
uniform highp sampler2DArray tGround, tGroundN; uniform vec4 uSnowy; uniform float uTime;
varying vec4 vK; varying vec2 vM; varying vec3 vAt, vUp;
float bRough; vec2 bTilt; vec3 bUp;
float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/* Кладка: ряды 0,31 м, камни 0,45–0,75 м вразбежку. xy — от края камня, zw — номер камня. */
vec4 bBlock(vec2 p) {
  float row = floor(p.y / .31), w = .5 + .2 * bHash(vec2(row, 3.)), x = p.x / w + bHash(vec2(row, 7.)) * 3.; vec2 id = vec2(floor(x), row), f = vec2(fract(x) * w, fract(p.y / .31) * .31);
  return vec4(min(f.x, w - f.x) * (f.x < w * .5 ? 1. : -1.), min(f.y, .31 - f.y) * (f.y < .155 ? 1. : -1.), id);
}
vec3 stone() {
  vec2 p = vM; float far = length(vViewPosition);
  vec4 big = texture(tGround, vec3(p.yx * .031 + .37, 6.)), a = texture(tGround, vec3(p * ${rep(6)} + big.rg * .02, 6.)), b = texture(tGround, vec3(p.yx * vec2(.71, -.71) * ${rep(6)} + .4, 6.));
  float pick = smoothstep(.42, .58, big.a + (a.a - b.a) * .35); vec4 c = mix(a, b, pick);
  vec2 n = mix(texture(tGroundN, vec3(p * ${rep(6)} + big.rg * .02, 6.)).rg * 2. - 1., (texture(tGroundN, vec3(p.yx * vec2(.71, -.71) * ${rep(6)} + .4, 6.)).gr * 2. - 1.) * vec2(-1., 1.), pick);
  float rough = .92 - c.a * .12, cut = vK.x; vec3 col = c.rgb * (.8 + big.a * .8);
  if (cut > .01) {
    vec4 q = bBlock(p + (big.rg - .5) * .05); float own = bHash(q.zw), e = min(abs(q.x), abs(q.y)) + (c.a - .5) * .022, fade = 1. - smoothstep(14., 40., far);
    float seam = (1. - smoothstep(.006, .02, e)) * mix(.45, 1., fade), edge = (1. - smoothstep(.012, .05, e)) * fade; vec2 out_ = abs(q.x) < abs(q.y) ? vec2(-sign(q.x), 0.) : vec2(0., -sign(q.y));
    vec4 face = texture(tGround, vec3(p * ${rep(6)} * 1.7 + own * 7., 6.)); vec2 fn = texture(tGroundN, vec3(p * ${rep(6)} * 1.7 + own * 7., 6.)).rg * 2. - 1.;
    vec3 brick = mix(face.rgb, vec3(dot(face.rgb, vec3(.4))) * vec3(1.06, 1., .9), .5) * (.85 + .6 * own) * (.8 + big.a * .55);
    brick = mix(brick, vec3(.05, .047, .042), seam * .8); col = mix(col, brick, cut); n = mix(n, fn * .55 + out_ * edge * .55, cut); rough = mix(rough, .9 + seam * .08, cut);
  }
  // Потёки: вода идёт сверху вниз полосами и собирается у подошвы.
  float drip = texture(tGround, vec3(p.x * .11 + big.r * .03, p.y * .013 + .2, 3.)).a * .6 + big.a * .5, wet = smoothstep(.5, .72, drip + .12 * smoothstep(1.6, 0., p.y)) * (1. - max(vK.y, 0.));
  vec4 soil = vec4(0.); float flat_ = smoothstep(.45, .8, bUp.y + (c.a - .5) * .5) * abs(vK.y);
  if (flat_ > .01) {
    float l = vK.y > 0. ? (big.a > .52 ? 0. : 1.) : 3.; float r = vK.y > 0. ? .6 : .56; vec2 g = vAt.xz * r; soil = texture(tGround, vec3(g, l)); vec2 gn = texture(tGroundN, vec3(g, l)).rg * 2. - 1.;
    float t = smoothstep(.3, .7, flat_ + (soil.a - c.a) * .5); col = mix(col, soil.rgb * .85, t); n = mix(n, gn, t); rough = mix(rough, .94, t); wet *= 1. - t;
  }
  // Побелка: облезла и закоптилась.
  float lime = vK.z * smoothstep(.3, .62, c.a * .5 + big.a * .55 + .1); col = mix(col, vec3(.5, .49, .45) * (.55 + c.a * .5), lime);
  col *= 1. - .78 * vK.w; col = mix(col, vec3(dot(col, vec3(.33))), .4 * vK.w);
  col *= mix(1., .45, wet); rough = mix(rough, .24 + .1 * c.a, wet * .95); n *= mix(1., .7, wet);
  float white = uSnowy.w + uSnowy.z; if (white > 0.) {
    white = mix(uSnowy.z, uSnowy.w, smoothstep(uSnowy.x, uSnowy.y, vAt.z)) * (1. - step(.01, karpatyCave(vFogWorld)));
    float s = smoothstep(.4, .7, bUp.y + ((c.a - .5) * .35 + (big.a - .5) * .5) * smoothstep(.1, .5, bUp.y)) * white; col = mix(col, vec3(.62, .66, .7) * (.92 + .16 * big.a), s); rough = mix(rough, .8, s); n *= 1. - .8 * s;
  }
  bRough = rough; bTilt = n; return col;
}`;
const NORMAL = /* glsl */`{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), a = cross(q1, normal), b = cross(normal, q0); vec2 s0 = dFdx(vM), s1 = dFdy(vM);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float z = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  normal = normalize((T * bTilt.x + B * bTilt.y) * z * 1.15 + normal);
}`;

let one: MeshStandardMaterial | null = null;
export function stoneMaterial(): MeshStandardMaterial {
  if (one) return one;
  const g = ground(), m = new MeshStandardMaterial({ color: 0xffffff }), u = { tGround: g.color, tGroundN: g.normal, uSnowy: shared.uSnowy, uTime: shared.uTime };
  m.name = 'biome-stone'; m.customProgramCacheKey = () => 'biome-stone';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = k; vM = uv; vAt = (modelMatrix * vec4(position, 1.)).xyz + uOrigin; vUp = normal;')
      .replace('attribute vec4 k;', 'attribute vec4 k; uniform vec3 uOrigin;');
    s.uniforms.uOrigin = shared.uOrigin;
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAG}`)
      .replace('#include <map_fragment>', 'bUp = normalize(vUp); diffuseColor.rgb = stone();').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;').replace('#include <normal_fragment_maps>', NORMAL);
  };
  return one = m;
}
