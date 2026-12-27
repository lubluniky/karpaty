/**
 * Воздух: клубы у земли, прожектор и фонарь в тумане, ореолы ламп.
 * Отдельный проход в четверть стороны кадра по глубине сцены: луч сам рвётся о стволы, прозрачных слоёв поверх кадра нет.
 * Итоговый проход складывает: c = airOver(c, uv) до свечения и тона.
 */
import { Color, HalfFloatType, LinearFilter, Matrix4, NearestFilter, PointLight, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { DepthTexture, IUniform, Texture } from 'three';
import { drawFull } from '../../engine/pass.ts';
import type { Engine, Frame } from '../../engine/types.ts';
import { GLSL, sky, uniforms } from '../sky/common.ts';

export interface Air {
  /** Свет в тумане и прозрачность. Зовёт Post до тона; нужен Frame.depth. */
  render(f: Frame, e: Engine): Texture | null;
  /** Подмешать в униформы итогового прохода рядом с AIR_GLSL. */
  readonly uniforms: Record<string, IUniform>;
  /** Ручки вида: клубы, яркость лучей, ореолы, высота слоя в метрах. */
  readonly look: { mist: number; beam: number; halo: number; tall: number };
  dispose(): void;
}

/** Для итогового прохода. Четыре соседа с весом по глубине: у края ствола туман не затекает на ствол. */
export const AIR_GLSL = /* glsl */ `
uniform sampler2D tAir, tAirDepth; uniform vec3 uAirSize; uniform vec2 uAirNear;
float airZ(vec2 u){ float d = textureLod(tAirDepth, u, 0.).r; return uAirNear.x * uAirNear.y / (uAirNear.y - d * (uAirNear.y - uAirNear.x)); }
vec3 airOver(vec3 c, vec2 uv){
  if (uAirSize.z < .5) return c;
  vec2 q = uv * uAirSize.xy - .5, b = floor(q), f = q - b; float z = airZ(uv), w = 0.; vec4 s = vec4(0.);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1), u = (b + o + .5) / uAirSize.xy, g = mix(1. - f, f, o); float r = (airZ(u) - z) / z, k = (g.x * g.y + .01) / (.002 + r * r);
    s += textureLod(tAir, u, 0.) * k; w += k;
  }
  s /= w; return c * s.a + s.rgb;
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
uniform sampler2D tDepth; uniform mat4 uEye; uniform vec2 uNear; uniform vec4 uAir; uniform int uSteps;
uniform vec4 uLamp[4]; uniform vec3 uLampColor[4];
varying vec3 vRay; varying vec2 vUv;
float ragged(vec3 p){
  p.xz += uOrigin.xz;
  float a = textureLod(tNoise, (p.xz - uDrift) * .021 + p.y * .012, 0.).r, b = textureLod(tNoise, (vec2(p.x + p.z * .55, p.y * 1.6 - p.z * .3) - uDrift) * .083, 0.).r;
  return a * .55 + b * .45;
}
float mistAt(vec3 p){
  float h = p.y - groundAt(p.xz).r; if (h > uAir.w * 1.3) return 0.;
  float n = ragged(p), top = uAir.w * (.15 + 1.15 * n);
  return smoothstep(-.4, .1, h) * smoothstep(top, top * .08, h) * smoothstep(.22, .74, n + uRains.w * .12);
}
/* где луч взгляда идёт внутри конуса: конус выпуклый, отрезок один */
bool within(vec3 o, vec3 v, vec3 d, float c, float t){ vec3 q = o + v * t; return dot(q, d) > c * length(q); }
vec2 cone(vec3 o, vec3 v, vec3 d, float c, float end){
  float dv = dot(v, d), dc = dot(o, d), A = dv * dv - c * c, B = dv * dc - c * c * dot(v, o), C = dc * dc - c * c * dot(o, o), D = B * B - A * C;
  float a = 0., b = 0.;
  if (D > 0. && abs(A) > 1e-6) { D = sqrt(D); a = (-B - D) / A; b = (-B + D) / A; if (a > b) { float t = a; a = b; b = t; } a = clamp(a, 0., end); b = clamp(b, 0., end); }
  if (a > .001 && within(o, v, d, c, a * .5)) return vec2(0., a);
  if (b > a + .001 && within(o, v, d, c, (a + b) * .5)) return vec2(a, b);
  if (end > b + .001 && within(o, v, d, c, (b + end) * .5)) return vec2(b, end);
  return vec2(0.);
}
void main(){
  float z = texture2D(tDepth, vUv).r; z = uNear.x * uNear.y / (uNear.y - z * (uNear.y - uNear.x));
  vec3 eye = uEye[3].xyz, v = normalize(vRay); float len = min(z * length(vRay), 110.), far = min(len, 62.);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), T = 1., room = outside(eye);
  vec3 S = vec3(0.);
  float m = max(dot(v, uMoon.xyz), 0.);
  vec3 dim = hazeColor(v) * mix(1.5, 1.15, uNight) + uMoonColor * uMoon.w * (.004 + .03 * pow(m, 5.)) + vec3(.6, .75, .9) * uFlash * .12;
  if (uDawn.w > .001) dim += uDawnHigh * uDawn.w * .25 * pow(dot(normalize(v.xz), uDawn.xz) * .5 + .5, 5.);
  float N = float(uSteps), last = 0.;
  if (uAir.x * uRains.w > .01) for (int i = 0; i < uSteps; i++) {
    float t = far * pow((float(i) + j) / N, 1.7), dt = far * pow(float(i + 1) / N, 1.7) - last; last += dt;
    vec3 p = eye + v * t; float d = mistAt(p); if (d < .001) continue;
    float a = 1. - exp(-d * uRains.w * uAir.x * dt * outside(p) * smoothstep(62., 45., t));
    S += T * a * dim; T *= 1. - a;
  }
  /* лучи */
  for (int i = 0; i < 3; i++) if (uBeamPos[i].w > 0.) {
    vec3 o = eye - uBeamPos[i].xyz, D = uBeamDir[i].xyz; float c = uBeamDir[i].w, R = uBeamPos[i].w;
    float q = dot(o, v), e = q * q - dot(o, o) + R * R; if (e < 0.) continue;
    vec2 s = cone(o, v, D, c, min(len, -q + sqrt(e))); if (s.y - s.x < .01) continue;
    float face = dot(D, -v), glow = .16 + .10 * max(-face, 0.) + 1.1 * pow(max(face, 0.), 6.), L = 0.;
    for (int k = 0; k < uSteps; k++) {
      float x = (float(k) + j) / N, t = mix(s.x, s.y, x * x), w = 2. * x * (s.y - s.x) / N;
      vec3 p = o + v * t, wp = eye + v * t; float r = length(p), g = dot(p, D) / max(r, .01), fall = sat(1. - r / R);
      float dens = .3 + 1.5 * smoothstep(.3, .72, ragged(wp * 1.4)) * (.5 + uRains.w);
      L += w * dens * smoothstep(c, mix(c, 1., .75), g) * fall * fall / (1. + r * r * .02) * outside(wp) * smoothstep(.15, 1.4, r);
    }
    S += uBeamColor[i] * L * glow * uAir.y * (.35 + .65 * T);
  }
  /* ореолы ламп: свет точки вдоль взгляда считается формулой */
  for (int i = 0; i < 4; i++) if (uLamp[i].w > 0.) {
    vec3 q = uLamp[i].xyz - eye; float b = dot(q, v), h = sqrt(max(dot(q, q) - b * b, .0036)), k = sat(1. - h / uLamp[i].w);
    S += uLampColor[i] * (atan((len - b) / h) + atan(b / h)) / h * k * k * uAir.z * mix(.12, 1., room) * (.4 + .6 * uRains.w);
  }
  gl_FragColor = vec4(S, T);
}`;

export function createAir(): Air {
  const look = { mist: 0.16, beam: 0.02, halo: 0.0016, tall: 2.4 };
  const own = {
    tDepth: { value: null as DepthTexture | null }, uProj: { value: new Matrix4() }, uEye: { value: new Matrix4() }, uNear: { value: new Vector2(0.1, 400) }, uAir: { value: new Vector4() }, uSteps: { value: 10 },
    uLamp: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] }, uLampColor: { value: [new Color(), new Color(), new Color(), new Color()] },
  };
  const mat = new ShaderMaterial({ name: 'air', uniforms: uniforms(own), vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false });
  const buf = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const out = { tAir: { value: buf.texture as Texture }, tAirDepth: { value: null as DepthTexture | null }, uAirSize: { value: new Vector3(4, 4, 0) }, uAirNear: own.uNear };
  let lamps: PointLight[] | null = null;
  return {
    look, uniforms: out,
    render(f, e) {
      out.uAirSize.value.z = f.depth ? 1 : 0;
      if (!f.depth) return null;
      const w = Math.ceil(f.width / 4), h = Math.ceil(f.height / 4), cam = e.camera;
      if (buf.width !== w || buf.height !== h) buf.setSize(w, h);
      f.depth.minFilter = f.depth.magFilter = NearestFilter;
      out.uAirSize.value.set(w, h, 1); out.tAirDepth.value = own.tDepth.value = f.depth;
      own.uProj.value.copy(cam.projectionMatrix); own.uEye.value.copy(cam.matrixWorld); own.uNear.value.set(cam.near, cam.far);
      own.uSteps.value = e.quality === 'low' ? 6 : e.quality === 'mid' ? 8 : 10;
      own.uAir.value.set(look.mist, look.beam, look.halo, look.tall * (1 + sky.uRains.value.z));
      lamps ??= e.scene.children.filter((o): o is PointLight => (o as PointLight).isPointLight).slice(0, 4);
      for (let i = 0; i < 4; i++) { const l = lamps[i], u = own.uLamp.value[i]!; if (l && l.intensity > 0) { u.set(l.position.x, l.position.y, l.position.z, l.distance || 20); own.uLampColor.value[i]!.copy(l.color).multiplyScalar(l.intensity); } else u.w = 0; }
      drawFull(e.renderer, mat, buf);
      return buf.texture;
    },
    dispose() { mat.dispose(); buf.dispose(); },
  };
}
