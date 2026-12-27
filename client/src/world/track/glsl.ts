/** Шейдеры полотна: изгиб звена по кривой, вид поверхностей, отражение мокрого. */
import { shared, BEAMS } from '../../engine/shared.ts';
import { REPEAT } from '../ground.ts';
import { RAIL_X } from './shape.ts';

const f = (n: number) => n.toFixed(5), rep = (l: number) => f(REPEAT[l]! / 64);

/** Свои имена, те же объекты: движок держит под этими именами свои копии в тумане. */
export const wetUniforms = {
  kBeamPos: shared.uBeamPos, kBeamDir: shared.uBeamDir, kBeamColor: shared.uBeamColor, kMoon: shared.uMoon, kHazeLow: shared.uFogLow, kHazeHigh: shared.uFogHigh, kTime: shared.uTime,
  /** сила: туман в лучах, небо, луна, общий множитель */
  kWet: { value: [0.05, 2.2, 0.6, 1] as number[] },
};

/** Что видно в мокром: небо, освещённый лучами туман и луна. P — место в осях сцены, dir — отражённый взгляд. */
export const MIRROR = /* glsl */`
uniform vec4 kBeamPos[${BEAMS}], kBeamDir[${BEAMS}], kBeamColor[${BEAMS}], kMoon; uniform vec3 kHazeLow, kHazeHigh; uniform float kWet[4], uRainWet;
vec3 kMirror(vec3 P, vec3 dir, float gloss, float open) {
  // Просвет над путём светлее леса по сторонам.
  vec3 sum = mix(kHazeLow, kHazeHigh, smoothstep(0., .5, dir.y)) * kWet[1] * open * smoothstep(-.05, .1, dir.y);
  for (int i = 0; i < ${BEAMS}; i++) {
    float far = kBeamPos[i].w; if (far <= 0.) continue;
    vec3 axis = kBeamDir[i].xyz, w = P - kBeamPos[i].xyz; float c = kBeamDir[i].w, tn = sqrt(1. - c * c) / c;
    // Три пробы вдоль отражённого взгляда: сколько света луча рассеяно на пути.
    float got = 0., t = 1.2;
    for (int k = 0; k < 4; k++) {
      vec3 v = w + dir * t; float s = dot(v, axis);
      if (s > .3 && s < far) { float e = .1 + s * tn, g = max(0., 1. - max(0., dot(v, v) - s * s) / (e * e)), tail = 1. - s / far; got += g * g * tail * tail * t * .9 / (2. + s * s * .12); }
      t *= 2.4;
    }
    sum += kBeamColor[i].rgb * got * kWet[0];
  }
  float m = max(0., dot(dir, normalize(kMoon.xyz)));
  sum += vec3(.55, .68, .85) * open * kMoon.w * kWet[2] * (pow(m, mix(12., 260., gloss)) * mix(.35, 2.2, gloss) + .1 * m * m * m);
  return sum * kWet[3];
}`;

export const VERT = /* glsl */`
attribute vec3 info; attribute vec4 aA, aB, aC, aD, aE;
uniform vec3 kEye;
varying vec3 vK, vKW, vKS; varying vec2 vKuv; flat varying vec4 vKi; varying float vKf;
float kHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
/** Волна насыпи: одна для щебня и камней на нём. */
float kWave(float x, float l) { return sin(x * 8.3 + l * 1.31) * sin(l * 5.3 + x * 2.) * .013 + sin(l * 1.7 + x * 1.3) * .014 - .012; }
vec3 bend(out vec3 nrm) {
  vec3 p = position, n = normal; float seg = aC.x, id = seg * 7. + floor(info.z), mt = info.x; vKf = 1.;
  bool gone = false; int flag = int(aE.x + .5);
  if (mt > 4.5) {
    // Камни и трава: метр повторяется, поэтому каждый кусок повёрнут и сдвинут по-своему.
    float cell = seg * 4. + aD.x, h = kHash(cell * 3.17 + 1.), own = kHash(cell + info.y * 91.3 + info.z * 37.1); vec3 c = vec3(info.z, 0., info.y); vec3 q = vec3(p.x - c.x, p.y, p.z - c.z);
    if (h > .5) { q.xz = -q.xz; n.xz = -n.xz; c.xz = vec2(-c.x, 1. - c.z); }
    c.z = fract(c.z + h * 7.) + aD.x;
    float ph = (fract(c.z * 1.75) - .5) / 1.75, wave = kWave(c.x, c.z + seg * 4.);
    bool on = abs(ph) < .135 && abs(c.x) < .8;
    float d = distance(kEye.xz, mix(aA.xz, aB.xz, c.z * .25)), k = 1. - smoothstep(aD.y, aD.z, d + own * 1.6);
    if (mt > 5.5) { if (on) k = 0.; float w = q.y - 0.; vec2 blow = vec2(sin(kTime * 1.3 + c.z * 2. + c.x), cos(kTime * 1.1 + c.z)) * uv.y * uv.y * .012; q.xz += blow; k *= step(.35, own); }
    else if (on) { if (own > .07) k = 0.; else q.y += .066; }
    q.xz *= k; q.y = mix(-.3, q.y + wave, min(1., k * 1.6)); p = c + q; vKf = own; gone = k <= 0.;
    if ((flag & 1) != 0) gone = true;
    if ((flag & 4) != 0 && p.x * sign(aE.w) > .8) gone = true;     // рядом боковой путь
  } else {
    if (mt < .5 && (flag & 1) != 0) gone = true; if ((flag & 2) != 0 && info.z > .5) gone = true;                          // мостик: щебня нет
    if (mt > 2.5 && info.z < .5 && mod(seg, 2.) > .5) gone = true;  // накладки и болты на каждом втором стыке
    if (info.z > .5) {                                              // шпала и её костыли: каждая лежит по-своему
      float r = kHash(id), q = kHash(id + 91.7), a = (r - .5) * .07; vec2 o = vec2(p.x, p.z - info.y);
      if (mt < 1.5) {
        p.xz = vec2(o.x * cos(a) + o.y * sin(a), o.y * cos(a) - o.x * sin(a) + info.y); n.xz = vec2(n.x * cos(a) + n.z * sin(a), n.z * cos(a) - n.x * sin(a));
        p.x = p.x * (1. + (r - .5) * .06) + (q - .5) * .08; p.y -= q * q * .016 + (kHash(id + 7.) - .5) * .018 * p.x;
      } else p.y -= q * q * .006;
    }
    // Стрелка: длинные шпалы и насыпь тянутся под уходящий путь, остряк тонкий и ходит от рамного рельса внутрь.
    float grow = mix(aE.z, aE.w, clamp(p.z * .25, 0., 1.)); if (grow * p.x > 0. && (flag & 8) != 0) { if (mt < .5) p.x += grow * smoothstep(.6, 1.1, abs(p.x)); else if (mt < 1.5) p.x *= 1. + abs(grow) / .76; }
    if (aE.y * p.x > 0. && mt > 1.5 && mt < 2.5) { float k = 1. - clamp(p.z * .25, 0., 1.), q = sign(p.x), s = q * ${f(RAIL_X)}; p.x = s + (p.x - s) * mix(1., .4, smoothstep(.35, 1., k)) - q * (.03 + .09 * (abs(aE.y) - 1.)) * k; p.y -= .004 * k; }
    if (mt < .5) p.y += kWave(p.x, p.z + seg * 4.) * smoothstep(2.45, 2.1, abs(p.x));
    if (mt > 1.5 && mt < 3.5) {
      // Стык просел, рельс чуть гуляет в стороны.
      float l = p.z + seg * 4., j = abs(l - floor(l / 8. + .5) * 8.); p.y -= .006 * exp(-j * 3.);
      p.x += (sin(l * .83 + sign(p.x) * 2.) + sin(l * 2.1)) * .0016;
    }
  }
  float t = clamp(p.z / 4., 0., 1.), over = p.z - t * 4., t2 = t * t, t3 = t2 * t;
  vec3 ta = vec3(sin(aA.w), aC.y, cos(aA.w)) * 4., tb = vec3(sin(aB.w), aC.z, cos(aB.w)) * 4.;
  vec3 c = aA.xyz * (2. * t3 - 3. * t2 + 1.) + ta * (t3 - 2. * t2 + t) + aB.xyz * (3. * t2 - 2. * t3) + tb * (t3 - t2);
  float y = mix(aA.w, aB.w, t), cy = cos(y), sy = sin(y); c += vec3(sy, 0., cy) * over;
  // Вдали рельс тоньше пикселя: держим ширину, иначе блик рябит.
  if (mt > 1.5 && mt < 2.5) { float s = sign(p.x) * ${f(RAIL_X)}, wide = max(1., distance(kEye, c) * kPix / .05); p.x = s + (p.x - s) * min(wide, 4.); vKf = 1. / min(wide, 4.); }
  nrm = vec3(n.x * cy + n.z * sy, n.y, n.z * cy - n.x * sy);
  vK = p; vKuv = uv; vKi = vec4(mt, id, seg, info.z);
  vec3 w = vec3(c.x + p.x * cy, c.y + p.y, c.z - p.x * sy); if (gone) w.y -= 400.;
  vKW = w; vKS = (modelMatrix * vec4(w, 1.)).xyz; return w;
}`;

export const FRAG = /* glsl */`
uniform highp sampler2DArray tGround, tGroundN; uniform mat3 normalMatrix; uniform vec4 uSnowy; uniform vec3 uOrigin;
varying vec3 vK, vKW, vKS; varying vec2 vKuv; flat varying vec4 vKi; varying float vKf;
float kH(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec4 kTex(vec2 q, float l) { return texture(tGround, vec3(q, l)); }
vec2 kNor(vec2 q, float l) { return texture(tGroundN, vec3(q, l)).xy * 2. - 1.004; }
${MIRROR}`;

/** Цвет, шершавость и металл. kShine — доля зеркального отражения, kGloss — его резкость. */
export const FRAG_MAP = /* glsl */`
float kRough = 1., kMetal = 0., kShine = 0., kGloss = .3, kFlat = 0., kScratch = 0.; vec3 kTilt = vec3(0.), kF0 = vec3(.02);
{
  float dist = length(vViewPosition), fade = 1. - .75 * smoothstep(10., 40., dist), ax = abs(vK.x), rail = abs(ax - ${f(RAIL_X)}), l = vK.z + vKi.z * 4.;
  float big = kTex(vKW.zx * .083, 1.).a, wide = kTex(vKW.xz * .0171 + .3, 2.).a;
  if (vKi.x < .5) {
    vec2 q = vKW.xz * 1.25, q2 = vKW.zx * vec2(-.578125, .578125); float swap = smoothstep(.35, .65, wide + (big - .5) * .5) * .8; vec4 c = mix(kTex(q, 3.), kTex(q2 * 2., 3.), swap); vec2 t = mix(kNor(q, 3.), kNor(q2 * 2., 3.).yx * vec2(1., -1.), swap);
    vec4 e = kTex(vKW.xz * ${rep(1)}, 1.), m = kTex(vKW.xz * ${rep(0)}, 0.);
    float crib = abs((fract(vK.z * 1.75) - .5) / 1.75), by = smoothstep(.09, .19, crib) + smoothstep(.74, .84, ax);
    // Мазут и ржавая пыль у рельсов, хвоя, земля и мох ближе к краю.
    float oil = 1. - smoothstep(.05, .4, ax + (big - .5) * .35), rust = 1. - smoothstep(.02, .17, rail);
    c.rgb *= .62 + .75 * c.a; c.rgb *= mix(vec3(1.), vec3(.5, .45, .4), oil * .8); c.rgb = mix(c.rgb, c.rgb * vec3(1.3, .78, .5), rust * .7);
    float dirt = smoothstep(.12, .42, smoothstep(.75, 1.9, ax) * .75 + big * .75 + wide * .3 - c.a * .8 - .12); c.rgb = mix(c.rgb, e.rgb * .8, dirt);
    float moss = smoothstep(.5, .7, smoothstep(.8, 1.7, ax) * .55 + wide * .5 + (m.a - .5) * .4 - .12); c.rgb = mix(c.rgb, m.rgb, moss);
    c.rgb *= mix(.45, 1., min(1., by));                             // темно под боком у шпал
    // Лужи между шпалами: вода стоит ниже камней.
    // Берег считаем по размытой высоте щебня, поэтому он плавный: торчат только самые высокие камни, а вокруг мокрая кайма.
    float soft = textureLod(tGround, vec3(q, 3.), 5.5).a, level = smoothstep(.5, .72, wide * .62 + kH(floor(l * 1.75 + .5)) * .42) * smoothstep(.72, .4, ax) * .62 + uRainWet * .09 * smoothstep(1.6, .4, ax);
    float deep = level - mix(soft, c.a, .3) * .7 - .06, pool = smoothstep(.0, .26, deep), damp = smoothstep(-.22, .06, deep);
    kTilt = vec3(t.x, 0., t.y) * fade * 1.15 * (1. - pool); kRough = mix(mix(.5, .85, max(dirt, moss)) + (c.a - .5) * .25, .34, damp); kRough = mix(kRough, .07, pool);
    c.rgb *= mix(1., .55, damp);
    c.rgb = mix(c.rgb, c.rgb * vec3(.32, .3, .27), pool); diffuseColor.rgb *= c.rgb;
    kShine = mix(.05 * (1. - moss) * (1. - dirt) + .05 * damp, .34, pool * pool); kGloss = mix(.1 + .2 * damp, .95, pool); kFlat = pool;
  } else if (vKi.x < 1.5) {
    float end = step(.25, fract(vKi.w)); vec2 q = vKuv * vec2(1., .55) + vec2(kH(vKi.y + 3.), kH(vKi.y + 7.)); vec4 c = kTex(q, 4.); vec2 t = kNor(q, 4.);
    float old = kH(vKi.y + 11.), low = smoothstep(-.115, -.19, vK.y); c.rgb *= 1.55 * (.6 + .6 * old) * mix(vec3(1.), vec3(1.1, .9, .7), kH(vKi.y));
    c.rgb = mix(c.rgb, c.rgb * vec3(1.25, .74, .5), (1. - smoothstep(.04, .15, rail)) * .75); // потёки ржавчины у подкладок
    c.rgb *= (1. - low * .7) * mix(1., .55, end) * (1. - .55 * (1. - smoothstep(.02, .05, rail)));
    vec4 m = kTex(mix(vKuv + vKi.yy * .37, vKW.xz, step(-.125, vK.y)) * .8, 0.); float moss = smoothstep(.42, .62, big * .55 + smoothstep(.42, .8, ax) * .3 + (1. - c.a) * .4 + (m.a - .5) * .45 + (old - .5) * .4 - .12); c.rgb = mix(c.rgb, m.rgb * vec3(.9, 1.15, .8), moss * .9);
    float film = smoothstep(.55, .85, wide * .6 + c.a * .5 + uRainWet * .3) * (1. - moss) * (1. - low);
    kTilt = vec3(t.y, 0., t.x) * fade * 1.5 * step(-.13, vK.y); kRough = mix(mix(.62, .34, film), .92, moss); diffuseColor.rgb *= c.rgb * mix(1., .7, film);
    kShine = film * .55; kGloss = .45;
  } else if (vKi.x < 4.5) {
    float grain = kTex(vec2(l * .11, vK.x * 7.), 5.).a, spots = kTex(vec2(l * .9, vK.x * 2.3), 5.).a;
    vec2 u = vec2(vKuv.x * 4. + vKi.x * .37, (vKi.x < 2.5 ? l : vKuv.y + vKi.y * .13) * 2.); vec4 c2 = kTex(u.yx * 1.7, 5.), fl = kTex(u * 2.3, 2.); vec2 t = kNor(u * 2.3, 2.);
    vec3 rusty = mix(vec3(.036, .02, .013), vec3(.098, .043, .021), smoothstep(.25, .8, c2.a * .6 + fl.a * .5)) * (.7 + big * .5); rusty = mix(rusty, vec3(.03, .025, .022), smoothstep(.55, .8, wide) * .6);
    kTilt = vec3(t.x, t.y, t.x) * .35 * fade; kRough = .36 + fl.a * .3; kMetal = .1; kShine = .1; kGloss = .25;
    if (vKi.x < 2.5) {
      // Накат: светлая полоса по головке, ближе к внутреннему краю, край у неё живой.
      float inner = (${f(RAIL_X)} - ax) * vKf, edge = .0165 + (spots - .5) * .006, band = smoothstep(edge + .003, edge - .003, abs(inner - .002)) * smoothstep(-.0065, -.0025, vK.y);
      float pit = smoothstep(.72, .82, spots) * .55; band *= 1. - pit * fade;
      // Мокрый накат рваный: плёнка воды блестит, между пятнами сталь тусклая и тёмная, местами бурый налёт.
      float sd = sign(vK.x) * 3.7, w1 = kTex(vec2(l * .071 + sd, .31 + sd * .3), 2.).a, w2 = kTex(vec2(l * .43 + sd, vK.x * 1.1), 4.).a, w3 = kTex(vec2(l * 1.9, vK.x * 6. + sd), 2.).a;
      float film = smoothstep(.34, .72, w1 * .55 + w2 * .22 + w3 * .38 - .06 + uRainWet * .2), streak = smoothstep(.2, .75, grain * .6 + w3 * .5);
      float lit = mix(.07, 1., film * (.35 + .65 * streak)); band *= mix(.55, 1., film); vec3 steel = mix(vec3(.30, .285, .27), vec3(.58, .59, .6), film);
      diffuseColor.rgb *= mix(rusty, steel * lit, band); kMetal = mix(kMetal, 1., band); kRough = mix(kRough, mix(.42, .2, film) + (grain - .5) * .16, band);
      kShine = mix(kShine, mix(.3, 1., film) * (.55 + .45 * streak), band); kGloss = mix(kGloss, mix(.35, .9, film), band); kF0 = mix(kF0, steel, band); kScratch = band; kTilt *= 1. - band; kTilt.x += inner * 5. * band * fade + (grain - .5) * .12 * band * fade;
      float gap = abs(l - floor(l / 8. + .5) * 8.); if (gap < .0045) { diffuseColor.rgb *= .03; kShine = kMetal = 0.; }
    } else { diffuseColor.rgb *= rusty * .9; kShine = .12; }
  } else if (vKi.x < 5.5) {
    vec2 q = vKuv * 2.1 + vKf * 7.3; vec4 c = kTex(q + vK.y, 4.); vec2 g = kNor(q * 1.7, 5.); kTilt = vec3(g.x, 0., g.y) * .7;
    float tone = kH(vKf * 71.), sink = smoothstep(-.02, .035, vK.y - (ax < .9 ? -.175 : -.16 - (ax - .9) * .6));
    vec3 s = mix(vec3(.05, .05, .053), vec3(.135, .13, .118), tone * tone) * (.45 + c.a * .75); s = mix(s, s * vec3(1.25, .8, .55), (1. - smoothstep(.03, .2, rail)) * .7);
    diffuseColor.rgb *= s * mix(.35, 1., sink); kRough = .38 + c.a * .22; kShine = .08; kGloss = .2;
  } else {
    float h = vKuv.y; vec3 a = mix(vec3(.028, .034, .014), mix(vec3(.10, .115, .045), vec3(.21, .165, .085), step(.6, vKf)), h); diffuseColor.rgb *= a; kRough = .55; kShine = .02;
  }
  // Снег (shared.uSnowy) на том, что смотрит вверх. Накат чист, у рельсов сметено, крупные камни торчат. Под горой его нет.
  if (uSnowy.z + uSnowy.w > 0.) {
    float s = mix(uSnowy.z, uSnowy.w, smoothstep(uSnowy.x, uSnowy.y, vKS.z + uOrigin.z)) * (1. - step(.01, karpatyCave(vKS))) * (1. - kScratch);
    float up = inverseTransformDirection(normalize(vNormal), viewMatrix).y, lie = vKi.x < .5 ? .62 + .5 * smoothstep(.7, 1.6, ax) : vKi.x < 1.5 ? .95 : vKi.x < 4.5 ? .2 : vKi.x < 5.5 ? .45 : .5;
    s *= smoothstep(.35, .75, up * .75 + (big - .5) * .9 + (wide - .5) * .7 + lie * .45 - .3 * (1. - smoothstep(.05, .16, rail)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .54, .585) * (.8 + .4 * big), s); kRough = mix(kRough, .85, s); kMetal *= 1. - s; kShine *= 1. - s; kTilt *= 1. - .75 * s;
  }
}`;

export const FRAG_NORMAL = /* glsl */`
// Камень: наполовину гранёный, наполовину окатанный.
if (vKi.x > 4.5 && vKi.x < 5.5) normal = normalize(normal * .6 + normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * .55 + normalMatrix * kTilt);
else normal = normalize(normal + (normalMatrix * kTilt));`;

/** После нормали: добавить к свечению то, что отражается в мокром. */
export const FRAG_WET = /* glsl */`
#include <emissivemap_fragment>
{
  vec3 V = normalize(vKS - cameraPosition), N = inverseTransformDirection(normal, viewMatrix), R = reflect(V, N); R.y = abs(R.y);
  float fr = pow(1. - max(0., dot(-V, N)), 5.); vec3 F = kF0 + (1. - kF0) * fr * mix(.55, 1., kGloss);
  totalEmissiveRadiance += kMirror(vKS, R, kGloss, 1. - smoothstep(0., 10., karpatyCave(vKS))) * F * kShine;
}`;
