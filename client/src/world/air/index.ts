/**
 * Воздух: клубы у земли, прожектор и фонарь в тумане, ореолы ламп.
 * Отдельный проход в четверть стороны кадра по глубине сцены: луч сам рвётся о стволы, прозрачных слоёв поверх кадра нет.
 * Итоговый проход складывает: c = airOver(c, uv) до свечения и тона.
 */
import { Color, HalfFloatType, LinearFilter, Matrix4, NearestFilter, PointLight, ShaderMaterial, SpotLight, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { DepthTexture, IUniform, Object3D, Texture } from 'three';
import { drawFull, FULL_VERTEX } from '../../engine/pass.ts';
import type { Engine, Frame } from '../../engine/types.ts';
import { shared } from '../../engine/shared.ts';
import { GLSL, sky, uniforms } from '../sky/common.ts';

/** Дым или пар: струя из точки, ветер и ход поезда кладут её вдоль состава. Поля можно менять на ходу. */
export interface Plume {
  /** pos в осях этого предмета; без него — настоящие координаты мира */
  parent?: Object3D; pos: Vector3;
  /** куда и как быстро бьёт относительно воздуха, м/с, в осях мира */
  up: Vector3;
  /** 0 нет, 1 густо */
  power: number;
  /** секунд до полного рассеивания, радиус у начала и прирост на корень метра, 0 чёрный дым … 1 белый пар */
  life: number; radius: number; grow: number; white: number;
}
export interface Air {
  /** Трём самым заметным хватит: труба, цилиндры, свисток. */
  readonly plumes: Plume[];
  /** Свет в тумане и прозрачность. Зовёт Post до тона; нужен Frame.depth. */
  render(f: Frame, e: Engine): Texture | null;
  /** Подмешать в униформы итогового прохода рядом с AIR_GLSL. */
  readonly uniforms: Record<string, IUniform>;
  readonly glsl: string;
  /** Ручки вида: клубы, яркость лучей, ореолы, высота слоя в метрах, тени стволов в луче. */
  readonly look: { mist: number; beam: number; halo: number; tall: number; shafts: boolean; /** ореол прожектора: во сколько раз шире по площади и какой силы */ aura: number; spill: number; /** прожектор из кабины: где свет в тумане начинается и где в полную силу, м; сила; ореол */ far: number[]; /** стоишь у луча прожектора: во сколько раз слабее светится туман у самых глаз и с какого метра снова в полную силу */ close: [number, number]; /** солнце: туман на улице, пыль в вагоне, общая сила */ sun: [number, number, number] };
  dispose(): void;
}

/** Для итогового прохода. Четыре соседа с весом по глубине: у края ствола туман не затекает на ствол. */
export const AIR_GLSL = /* glsl */ `
uniform sampler2D tAir, tAirDepth; uniform vec3 uAirSize; uniform vec2 uAirNear;
float airZ(vec2 u){ float d = textureLod(tAirDepth, u, 0.).r; return uAirNear.x * uAirNear.y / (uAirNear.y - d * (uAirNear.y - uAirNear.x)); }
vec4 airAt(vec2 uv){
  if (uAirSize.z < .5) return vec4(0., 0., 0., 1.);
  vec2 q = uv * uAirSize.xy - .5, b = floor(q), f = q - b; float z = airZ(uv), w = 0.; vec4 s = vec4(0.);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1), u = (b + o + .5) / uAirSize.xy, g = mix(1. - f, f, o); float r = (airZ(u) - z) / z, k = (g.x * g.y + .02) / (.003 + r * r);
    s += textureLod(tAir, u, 0.) * k; w += k;
  }
  return s / w;
}
vec3 airOver(vec3 c, vec2 uv){
  if (uAirSize.z < .5) return c;
  vec4 s = airAt(uv); return c * s.a + s.rgb;
}`;

/* сетка дизеринга 4×4 складывается в ровный тон, края держит глубина */
const SMOOTH = /* glsl */ `
uniform sampler2D tRaw, tDepth; uniform vec2 uNear, uTexel; varying vec2 vUv;
float zAt(vec2 u, float nm, float nd){ float d = textureLod(tDepth, u, 0.).r; return nm / (uNear.y - d * nd); }
void main(){
  float nm = uNear.x * uNear.y, nd = uNear.y - uNear.x;
  float z = zAt(vUv, nm, nd), w = 0.; vec4 s = vec4(0.);
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 u = vUv + vec2(x, y) * uTexel; float r = (zAt(u, nm, nd) - z) / z, k = 1. / (.004 + r * r); s += textureLod(tRaw, u, 0.) * k; w += k; }
  gl_FragColor = s / w;
}`;
const VERT = /* glsl */ `
uniform mat4 uProj, uEye;
varying vec3 vRay; varying vec2 vUv;
void main(){
  vec2 p = position.xy; vUv = p * .5 + .5;
  vRay = mat3(uEye) * vec3((p.x + uProj[2][0]) / uProj[0][0], (p.y + uProj[2][1]) / uProj[1][1], -1.);
  gl_Position = vec4(p, 0., 1.);
}`;
const FRAG = /* glsl */ `
${GLSL}
uniform sampler2D tDepth; uniform mat4 uEye; uniform vec2 uNear; uniform vec4 uAir; uniform vec2 uAura; uniform vec4 uFar; uniform float uClear; uniform int uSteps; uniform float uGrain, uVeil, uSunny; uniform vec3 uClose, uShaft;
uniform vec4 uPuffPos[3], uPuffVel[3]; uniform vec3 uPuffShape[3];
uniform vec4 uLamp[3]; uniform vec3 uLampColor[3];
uniform highp sampler2DShadow tShade; uniform mat4 uShade; uniform float uShaded;
varying vec3 vRay; varying vec2 vUv;
/* тень фонаря в тумане: стволы и люди режут луч на полосы */
float shadeAt(vec3 p){ vec4 q = uShade * vec4(p, 1.); vec3 u = q.xyz / q.w; u.z -= .0008; return q.w > 0. && u.z < 1. ? texture(tShade, u) : 1.; }
float ragged(vec3 p){
  p.xz += uOrigin.xz;
  float a = textureLod(tNoise, (p.xz - uDrift) * .021 + p.y * .012, 0.).r, b = textureLod(tNoise, (vec2(p.x + p.z * .55, p.y * 1.6 - p.z * .3) - uDrift) * .083, 0.).r;
  return a * .55 + b * .45;
}
/* x — плотность, y — близость к земле */
vec2 mistAt(vec3 p){
  float h = p.y - groundAt(p.xz).r; if (h > uAir.w * 1.3) return vec2(0.);
  float n = ragged(p), top = uAir.w * (.15 + 1.15 * n);
  /* клубы и тонкая ровная пелена у самой земли: на ней читаются ноги, корни и камни без фонаря */
  return vec2(smoothstep(-.4, .1, h) * (smoothstep(top, top * .08, h) * smoothstep(.22, .74, n + uRains.w * .12) + (.55 + .7 * n) * exp(-max(h, 0.) * 1.7)), exp(-max(h, 0.) * .9));
}
/* где луч взгляда идёт внутри конуса: конус выпуклый, отрезок один */
bool within(vec3 o, vec3 v, vec3 d, float c, float t){ vec3 q = o + v * t; return dot(q, d) > c * length(q); }
vec2 cone(vec3 o, vec3 v, vec3 d, float c, float end){
  float dv = dot(v, d), dc = dot(o, d), A = dv * dv - c * c, B = dv * dc - c * c * dot(v, o), C = dc * dc - c * c * dot(o, o), D = B * B - A * C;
  float a = 0., b = 0.;
  if (D > 0.) { if (abs(A) < 1e-7) A = A < 0. ? -1e-7 : 1e-7; D = B < 0. ? sqrt(D) - B : -sqrt(D) - B; a = D / A; b = C / D; if (a > b) { float t = a; a = b; b = t; } a = clamp(a, 0., end); b = clamp(b, 0., end); }
  if (a > .001 && within(o, v, d, c, a * .5)) return vec2(0., a);
  if (b > a + .001 && within(o, v, d, c, (a + b) * .5)) return vec2(a, b);
  if (end > b + .001 && within(o, v, d, c, (b + end) * .5)) return vec2(b, end);
  return vec2(0.);
}
/* под горой туман светит своим */
vec3 dimAt(vec3 p, vec3 dim){ return uCave.x > 0. ? mix(dim, uCaveHaze * 1.5, smoothstep(0., 9., caveAt(p))) : dim; }
float outsideT(float t, int n, vec3 o0, vec3 v0, vec3 o1, vec3 v1, vec3 o2, vec3 v2){
  float o = 1.;
  if (n > 0) { vec3 q = abs(o0 + v0 * t); o *= smoothstep(.99, 1.04, max(q.x, max(q.y, q.z))); }
  if (n > 1) { vec3 q = abs(o1 + v1 * t); o *= smoothstep(.99, 1.04, max(q.x, max(q.y, q.z))); }
  if (n > 2) { vec3 q = abs(o2 + v2 * t); o *= smoothstep(.99, 1.04, max(q.x, max(q.y, q.z))); }
  return o;
}
void main(){
  float z = texture2D(tDepth, vUv).r; z = uNear.x * uNear.y / (uNear.y - z * (uNear.y - uNear.x));
  vec3 eye = uEye[3].xyz, v = normalize(vRay); float len = min(z * length(vRay), 110.), far = min(len, 62.);
  int rCount = int(uRoomInfo.x + .5);
  vec3 rO0 = vec3(0.), rV0 = vec3(0.), rO1 = vec3(0.), rV1 = vec3(0.), rO2 = vec3(0.), rV2 = vec3(0.);
  if (rCount > 0) { rO0 = (uRoom[0] * vec4(eye, 1.)).xyz; rV0 = mat3(uRoom[0]) * v; }
  if (rCount > 1) { rO1 = (uRoom[1] * vec4(eye, 1.)).xyz; rV1 = mat3(uRoom[1]) * v; }
  if (rCount > 2) { rO2 = (uRoom[2] * vec4(eye, 1.)).xyz; rV2 = mat3(uRoom[2]) * v; }
  vec4 shO = vec4(0.), shV = vec4(0.);
  if (uShaded > .5) { shO = uShade * vec4(eye, 1.); shV = uShade * vec4(v, 0.); }
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715) ) + uGrain)), T = 1., room = outsideT(0., rCount, rO0, rV0, rO1, rV1, rO2, rV2);
  vec3 S = vec3(0.); float seen = mix(1. - uVeil, 1., room);
  float m = max(dot(v, uMoon.xyz), 0.);
  vec3 dim = hazeColor(v) * mix(1.5, 1.15, uNight) + uMoonColor * uMoon.w * (.004 + .03 * pow(m, 5.)) + vec3(.6, .75, .9) * uFlash * .12;
  if (uDawn.w > .001) dim += mix(uDawnHigh, uDawnLow, .45) * uDawn.w * .16 * pow(sat(dot(normalize(v.xz), uDawn.xz) * .5 + .5), 5.);
  float N = float(uSteps), last = 0.;
  if (uAir.x * uRains.w > .01) for (int i = 0; i < uSteps; i++) {
    float t = far * pow((float(i) + j) / N, 1.7), dt = far * pow(float(i + 1) / N, 1.7) - last; last += dt;
    float outP = outsideT(t, rCount, rO0, rV0, rO1, rV1, rO2, rV2);
    if (outP < .001) continue;
    vec3 p = eye + v * t; vec2 d = mistAt(p); if (d.x < .001) continue;
    float a = 1. - exp(-d.x * uRains.w * uAir.x * dt * outP * seen * smoothstep(62., 45., t));
    S += T * a * dimAt(p, dim) * (1. + .9 * d.y); T *= 1. - a;
  }
  /* дым и пар: восемь проб на струю */
  for (int i = 0; i < 3; i++) if (uPuffPos[i].w > .01) {
    vec3 o = eye - uPuffPos[i].xyz; float sp = length(uPuffVel[i].xyz), life = uPuffVel[i].w, L = sp * life; vec3 a = uPuffVel[i].xyz / sp;
    /* отрезок взгляда внутри струи: берём её самое широкое место и трижды сужаем по тому куску, который видно. Так верно и поперёк, и вдоль оси */
    float b = dot(v, a), e0 = dot(a, o), pv = dot(v, o) - b * e0, den = max(1. - b * b, 1e-4), pp = dot(o, o) - e0 * e0, t0 = 0., t1 = len, far1 = L;
    for (int k = 0; k < 3; k++) {
      float R = 1.25 * (uPuffShape[i].x + uPuffShape[i].y * sqrt(max(far1, 0.))), D = pv * pv - den * (pp - R * R); if (D < 0.) { t1 = -1.; break; }
      D = sqrt(D); t0 = max(t0, (-pv - D) / den); t1 = min(t1, (-pv + D) / den);
      if (abs(b) > 1e-3) { float x = -e0 / b, y = (L - e0) / b; t0 = max(t0, min(x, y)); t1 = min(t1, max(x, y)); }
      if (t1 <= t0) break;
      far1 = min(L, max(e0 + b * t0, e0 + b * t1));
    }
    float dt = (t1 - t0) / 8.; if (dt <= 0.) continue;
    for (int k = 0; k < 8; k++) {
      float x = t0 + (float(k) + j) * dt; float outP = outsideT(x, rCount, rO0, rV0, rO1, rV1, rO2, rV2); if (outP < .001) continue;
      vec3 wp = eye + v * x, q = o + v * x; float s = dot(q, a), age = s / L; if (s < 0. || age > 1.) continue;
      float r = uPuffShape[i].x + uPuffShape[i].y * sqrt(s); vec3 off = (q - a * s) / r; float n = ragged((wp - a * uTime * min(sp, 6.) * .5) * (3.4 / (1. + r * .7)));
      float d = smoothstep(1.05, .15, length(off) + (n - .5) * 2.1) * (1. - age) * (1. - age) * uPuffPos[i].w / (.3 + r * .55);
      if (uClose.z > 0.) d *= mix(1., mix(uClose.x * uClose.x, 1., smoothstep(1.5, uClose.y * .75, x)), uClose.z); // пар цилиндров стоящего поезда не встаёт стеной перед тем, кто пилит
      float al = 1. - exp(-d * dt * 2.4 * outP); if (al < .002) continue;
      /* бок к луне светлее, низ и нутро темнее */
      float lit = .62 + .3 * clamp(dot(off, uMoon.xyz), -1., 1.) + .3 * n;
      vec3 l = (dimAt(wp, dim) * 3.2 * lit + uMoonColor * uMoon.w * .045 * lit * lit * (1. - step(.001, caveAt(wp))) + beamAt(wp) * .012) * uPuffShape[i].z;
      for (int m = 0; m < 3; m++) if (uBeamPos[m].w > 0.) { vec3 h = wp - uBeamPos[m].xyz; l += uBeamColor[m].rgb * uPuffShape[i].z * .0018 / (1. + dot(h, h)); }
      S += T * al * l; T *= 1. - al;
    }
  }
  /* солнце сквозь деревья и окна: тень режет его на полосы, в вагоне видно пыль */
  if (uSunny > .5 && uShaded > .5) {
    vec3 D = uBeamDir[0].xyz; float e = min(len, 26.), m = max(dot(v, -D), 0.), L = 0.; m *= m;
    for (int k = 0; k < uSteps; k++) {
      float x = (float(k) + j) / N, t = e * x * x, w = 2. * x * e / N; vec3 wp = eye + v * t, p = wp - uBeamPos[0].xyz; float g = dot(p, D) / length(p); if (g < uBeamDir[0].w) continue;
      vec4 sq = shO + shV * t; vec3 su = sq.xyz / sq.w; su.z -= .0004; float s = texture(tShade, su); if (s < .01) continue;
      float o = outsideT(t, rCount, rO0, rV0, rO1, rV1, rO2, rV2), n = ragged(wp * 1.7 + vec3(0., uTime * .03, 0.));
      L += w * s * smoothstep(uBeamDir[0].w, uBeamColor[0].w, g) * mix(uShaft.y * (.35 + 1.3 * n * n), uShaft.x * (.2 + 1.6 * n * n), o);
    }
    S += uBeamColor[0].rgb * uShaft.z * L * (.2 + .35 * m + .9 * m * m * m);
  }
  /* лучи */
  for (int i = 0; i < 3; i++) if (uBeamPos[i].w > 0. && !(i == 0 && uSunny > .5)) {
    vec3 o = eye - uBeamPos[i].xyz, D = uBeamDir[i].xyz; float c = uBeamDir[i].w, R = uBeamPos[i].w;
    float q = dot(o, v), e = q * q - dot(o, o) + R * R; if (e < 0.) continue;
    /* прожектор в тумане светит шире своего конуса: без этого ореола из кабины виден круг, висящий над рельсами */
    bool big = R > 60.; float ca = big ? max(1. - (1. - c) * uAura.x, .05) : c;
    vec2 s = cone(o, v, D, ca, min(len, -q + sqrt(e)));
    float face = dot(D, -v), glow = .15 + .02 * max(-face, 0.) + .62 * pow(max(face, 0.), 5.), L = 0.;
    if (s.y > s.x + 1e-4) {
      float span = s.y - s.x;
      for (int k = 0; k < uSteps; k++) {
        float x = (float(k) + j) / N, t = s.x + span * x * x, w = 2. * x * span / N;
        float outP = outsideT(t, rCount, rO0, rV0, rO1, rV1, rO2, rV2);
        if (outP < .001) continue;
        vec3 p = o + v * t, wp = eye + v * t; float r = length(p), g = dot(p, D) / max(r, .01), fall = sat(1. - r / R);
        float shade = 1., dens = .16 + 2.1 * pow(smoothstep(.26, .76, ragged(wp * 1.9)), 1.4) * (.45 + uRains.w * .75);
        if (uCave.x > 0. && caveAt(wp) > 0.) dens *= uCave.w;
        if (i == 0 && uShaded > .5 && r > .5) { vec4 sq = shO + shV * t; vec3 su = sq.xyz / sq.w; su.z -= .0008; if (sq.w > 0. && su.z < 1.) shade = texture(tShade, su); }
        float sc = smoothstep(c, 1., g);
        float wide = big ? smoothstep(ca, 1., g) : 0.;
        L += w * dens * (shade * (big ? .62 * sc * sc : .3 * sc + 1.2 * pow(sc, 2.6)) + mix(uAura.y, uFar.w, uClear) * wide * wide) * fall * outP * smoothstep(.15, 1.4, r)
          * (uClose.z > 0. ? mix(1., mix(uClose.x, 1., smoothstep(1., uClose.y, t)), uClose.z) : 1.)
          * mix(fall / (1. + r * .22 + r * r * .012), big ? uFar.z * mix(.05, 1., smoothstep(uFar.x, uFar.y, r)) / (1. + r * .035) : 0., big ? uClear : 0.);
      }
    }
    /* из кабины туман у фары почти не светится, а сила набирается вдали: видно путь, и бока остаются чёрными */
    /* рассеянное вокруг самой фары */
    float bq = -dot(o, v), hq = sqrt(max(dot(o, o) - bq * bq, .02)), near = (atan((len - bq) / hq) + atan(bq / hq)) / hq * exp(-hq * .35);
    S += uBeamColor[i].rgb * uAir.y * (L * glow * (.35 + .65 * T) + near * .045 * (big ? 1. - uClear : 1.) * smoothstep(1.5, 3.5, length(o)) * (.35 + max(face, 0.)));
  }
  /* ореолы ламп: свет точки вдоль взгляда считается формулой. У самых глаз лампа светила бы в туман сразу во все стороны, и вместо леса стояла рыжая стена, поэтому на улице ближе 4,5 м ореол сходит */
  for (int i = 0; i < 3; i++) if (uLamp[i].w > 0.) {
    vec3 q = uLamp[i].xyz - eye; float b = dot(q, v), h = sqrt(max(dot(q, q) - b * b, .0036)), k = sat(1. - h / uLamp[i].w);
    S += uLampColor[i] * (atan((len - b) / h) + atan(b / h)) / h * k * k * uAir.z * mix(.12, max(.03, smoothstep(0., 4.5, length(q))), room) * (.4 + .6 * uRains.w);
  }
  gl_FragColor = vec4(S, T);
}`;

export function createAir(): Air {
  const look = { mist: 0.16, beam: 0.0008, halo: 0.0016, tall: 2.4, shafts: true, aura: 6, spill: 0.2, far: [18, 50, 0.46, 0.015], close: [0.08, 26] as [number, number], sun: [0.0025, 0.0042, 0.00117] as [number, number, number] };
  const own = {
    tDepth: { value: null as DepthTexture | null }, uProj: { value: new Matrix4() }, uEye: { value: new Matrix4() }, uNear: { value: new Vector2(0.1, 400) }, uAura: { value: new Vector2(3.6, 0.35) }, uShaft: { value: new Vector3() }, uFar: { value: new Vector4() }, uClear: { value: 0 }, uClose: { value: new Vector3() }, uAir: { value: new Vector4() }, uSteps: { value: 10 }, uGrain: { value: 0 }, tShade: { value: null as Texture | null }, uShade: { value: new Matrix4() }, uShaded: { value: 0 },
    uPuffPos: { value: [new Vector4(), new Vector4(), new Vector4()] }, uPuffVel: { value: [new Vector4(), new Vector4(), new Vector4()] }, uPuffShape: { value: [new Vector3(), new Vector3(), new Vector3()] },
    uLamp: { value: [new Vector4(), new Vector4(), new Vector4()] }, uLampColor: { value: [new Color(), new Color(), new Color()] },
  };
  const mat = new ShaderMaterial({ name: 'air', uniforms: uniforms(own), vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const buf = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const raw = buf.clone(), soft = new ShaderMaterial({ name: 'air-smooth', uniforms: { tRaw: { value: raw.texture }, tDepth: own.tDepth, uNear: own.uNear, uTexel: { value: new Vector2() } }, vertexShader: FULL_VERTEX, fragmentShader: SMOOTH, depthTest: false, depthWrite: false });
  const out = { tAir: { value: buf.texture as Texture }, tAirDepth: { value: null as DepthTexture | null }, uAirSize: { value: new Vector3(4, 4, 0) }, uAirNear: own.uNear };
  let lamps: PointLight[] | null = null, key: SpotLight | undefined;
  const plumes: Plume[] = [], was = [new Vector3(NaN), new Vector3(NaN), new Vector3(NaN)], ride = [new Vector3(), new Vector3(), new Vector3()], at = new Vector3(), v = new Vector3(); let then = 0;
  return {
    plumes, look, uniforms: out, glsl: AIR_GLSL,
    render(f, e) {
      out.uAirSize.value.z = f.depth ? 1 : 0;
      if (!f.depth) return null;
      const w = Math.ceil(f.width / 4), h = Math.ceil(f.height / 4), cam = e.camera;
      if (buf.width !== w || buf.height !== h) { buf.setSize(w, h); raw.setSize(w, h); soft.uniforms.uTexel!.value.set(1 / w, 1 / h); }
      f.depth.minFilter = f.depth.magFilter = NearestFilter;
      out.uAirSize.value.set(w, h, 1); out.tAirDepth.value = own.tDepth.value = f.depth;
      own.uProj.value.copy(cam.projectionMatrix); own.uEye.value.copy(cam.matrixWorld); own.uNear.value.set(cam.near, cam.far);
      own.uSteps.value = e.quality === 'low' ? 7 : e.quality === 'mid' ? 10 : 13;
      own.uGrain.value = (own.uGrain.value + 0.754877) % 1; // рисунок сетки каждый кадр другой, глаз его усредняет
      own.uAura.value.set(look.aura, look.spill); own.uShaft.value.fromArray(look.sun); own.uFar.value.fromArray(look.far); own.uClear.value = e.clear ?? 0;
      own.uAir.value.set(look.mist * (1 - 0.8 * (e.clear ?? 0)), look.beam, look.halo, look.tall * (1 + sky.uRains.value.z));
      // У ели игрок стоит в луче прожектора: светящийся туман в первых метрах закрывал ствол. Дальше девяти метров от луча всё прежнее.
      let by = 0; for (let i = 0; i < 3; i++) { const P = shared.uBeamPos.value[i]!, D = shared.uBeamDir.value[i]!; if (P.w <= 60) continue; v.setFromMatrixPosition(cam.matrixWorld).sub(at.set(P.x, P.y, P.z)); const a = Math.min(45, Math.max(0, v.x * D.x + v.y * D.y + v.z * D.z)), d = Math.hypot(v.x - D.x * a, v.y - D.y * a, v.z - D.z * a), k = Math.min(1, Math.max(0, (9 - d) / 4)); by = Math.max(by, k * k * (3 - 2 * k)); }
      own.uClose.value.set(look.close[0], look.close[1], by * Math.max(0, 1 - 2 * (e.clear ?? 0)));
      key ??= e.scene.children.find((o): o is SpotLight => (o as SpotLight).isSpotLight && o.castShadow);
      const map = key?.shadow.map; own.uShaded.value = look.shafts && map?.depthTexture ? 1 : 0; own.tShade.value = map?.depthTexture ?? null; if (key) own.uShade.value.copy(key.shadow.matrix);
      const dt = Math.min(0.1, Math.max(0.001, e.time - then)), wind = shared.uWind.value; then = e.time;
      for (let i = 0; i < 3; i++) {
        const p = plumes[i], u = own.uPuffPos.value[i]!; if (!p || p.power <= 0.01) { u.w = 0; continue; }
        at.copy(p.pos); if (p.parent) at.applyMatrix4(p.parent.matrixWorld).add(e.origin);
        // скорость источника по его же следу: на ходу дым остаётся позади
        v.subVectors(at, was[i]!).divideScalar(dt); if (v.lengthSq() < 900) ride[i]!.lerp(v, Math.min(1, dt * 2)); was[i]!.copy(at);
        u.set(at.x - e.origin.x, at.y, at.z - e.origin.z, p.power * (1 - 0.88 * (e.clear ?? 0))); // из кабины столб дыма стоит прямо перед глазами и закрыл бы просеку
        const blow = 0.25 + 2 * wind.z; own.uPuffVel.value[i]!.set(p.up.x + wind.x * blow - ride[i]!.x, p.up.y - ride[i]!.y * 0.5, p.up.z + wind.y * blow - ride[i]!.z, p.life);
        own.uPuffShape.value[i]!.set(p.radius, p.grow, 0.12 + p.white * 1.1);
      }
      lamps ??= e.scene.children.filter((o): o is PointLight => (o as PointLight).isPointLight).slice(0, 3);
      for (let i = 0; i < 3; i++) { const l = lamps[i], u = own.uLamp.value[i]!; if (l && l.intensity > 0) { u.set(l.position.x, l.position.y, l.position.z, l.distance || 20); own.uLampColor.value[i]!.copy(l.color).multiplyScalar(l.intensity); } else u.w = 0; }
      drawFull(e.renderer, mat, raw); drawFull(e.renderer, soft, buf);
      return buf.texture;
    },
    dispose() { mat.dispose(); soft.dispose(); buf.dispose(); raw.dispose(); },
  };
}
