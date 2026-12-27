/** Воздух кадра K1: четверть кадра, марш по глубине сквозь карту тени прожектора. Форма стыка — как у forge-sky, его проход встанет на это место. */
import { DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, NearestFilter, RGBAFormat, RepeatWrapping, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type SpotLight, type Texture } from 'three';
import { FULL_V, full, type Air } from '../../src/engine/post/index.ts';
import { fbm3 } from './geo.ts';

function noiseTex(): DataTexture { // бесшовный: края смешаны
  const S = 128, d = new Uint8Array(S * S * 4), f = (x: number, y: number, c: number) => fbm3(x * 5 + c * 9, y * 5, c * 3.7, 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) for (let c = 0; c < 4; c++) { const x = i / S, y = j / S, v = (f(x, y, c) * (1 - x) + f(x - 1, y, c) * x) * (1 - y) + (f(x, y - 1, c) * (1 - x) + f(x - 1, y - 1, c) * x) * y; d[(j * S + i) * 4 + c] = Math.max(0, Math.min(255, 128 + (v - 0.5) * 620)); }
  const t = new DataTexture(d, S, S, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export interface Lamp { pos: Vector3; color: Vector3; soft: number }
export function createAir(beam: SpotLight, red: Lamp, o: { density: number; ground: number; moonDir: Vector3; moon: Vector3; ambient: Vector3; beamPower: number }): Air {
  const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }), noise = noiseTex();
  const uniforms = { tAir: { value: rt.texture as Texture }, tAirZ: { value: null as Texture | null }, uAirPx: { value: new Vector2(1, 1) }, uAirNF: { value: new Vector2(0.05, 400) } };
  const m = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...uniforms, tNoise: { value: noise }, tSh: { value: null as Texture | null }, uSh: { value: beam.shadow.matrix }, uIP: { value: new Matrix4() }, uIV: { value: new Matrix4() }, uL: { value: beam.position }, uA: { value: new Vector3() }, uCone: { value: new Vector2(Math.cos(beam.angle), Math.cos(beam.angle * (1 - beam.penumbra))) }, uPow: { value: new Vector3(1, 0.93, 0.8).multiplyScalar(o.beamPower) }, uD: { value: new Vector2(o.density, o.ground) }, uMoonD: { value: o.moonDir }, uMoonC: { value: o.moon }, uAmb: { value: o.ambient }, uRed: { value: red.pos }, uRedC: { value: red.color }, uRedS: { value: red.soft }, uT: { value: 0 } },
    vertexShader: FULL_V, fragmentShader: /* glsl */`
    precision highp sampler2DShadow; varying vec2 vUv; uniform sampler2D tAirZ, tNoise; uniform sampler2DShadow tSh; uniform mat4 uSh, uIP, uIV; uniform vec3 uL, uA, uPow, uMoonD, uMoonC, uAmb, uRed, uRedC; uniform vec2 uCone, uD; uniform float uT, uRedS;
    float dens(vec3 p){ vec3 q = p * .16 + vec3(uT * .05, 0., uT * .02); float n = texture2D(tNoise, q.xz * .42 + q.y * vec2(.21, .13)).r * .6 + texture2D(tNoise, q.xy * vec2(.9, 1.3) + q.z * vec2(.31, .17)).g * .4; n = smoothstep(.18, .85, n); return uD.x * (.45 + n * 1.1) + uD.y * exp(-max(p.y + .3, 0.) * .85) * (.2 + n * 1.6); }
    void main(){
      float z = texture2D(tAirZ, vUv).r; vec4 v = uIP * vec4(vUv * 2. - 1., z * 2. - 1., 1.); v /= v.w; float L = length(v.xyz); vec3 ro = (uIV * vec4(0., 0., 0., 1.)).xyz, rd = normalize((uIV * vec4(v.xyz, 0.)).xyz); const float s0 = 1.15; const int N = 44;
      if (L < s0 + .05) { gl_FragColor = vec4(0., 0., 0., 1.); return; } L = min(L, 130.);
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), T = 1., md = max(dot(rd, uMoonD), 0.), prev = s0; vec3 S = vec3(0.);
      vec3 amb = uAmb * (.75 + .5 * smoothstep(-.1, .6, rd.y)) + uMoonC * (pow(md, 6.) * .22 + pow(md, 40.) * .5 + pow(md, 420.) * 1.6);
      for (int i = 0; i < N; i++) { float a = (float(i) + 1.) / float(N), t = s0 + (L - s0) * a * a, ds = t - prev, c = prev + ds * j; prev = t; vec3 p = ro + rd * c; float d = dens(p), e = exp(-d * ds);
        vec3 l = p - uL; float r2 = dot(l, l), r = sqrt(r2), q = dot(l / r, uA), I = smoothstep(uCone.x, uCone.y, q); I = I * I * .97 + .012 * smoothstep(-.2, .9, q); vec4 sp = uSh * vec4(p, 1.); sp.xyz /= sp.w; float sh = q > uCone.x && sp.z < 1. ? texture(tSh, vec3(sp.xy, sp.z - .0006)) : 1.;
        vec3 li = amb + uPow * I * sh * mix(.1, 1., smoothstep(8., 30., r)) / (1. + r * .035) * .03; vec3 k = p - uRed; float kd = dot(k, k); li += uRedC * exp(-sqrt(kd) * .75) / (kd + uRedS);
        S += T * (1. - e) * li; T *= e; if (T < .004) break; }
      gl_FragColor = vec4(S, T); }` });
  return { uniforms, glsl: /* glsl */`
    uniform sampler2D tAir, tAirZ; uniform vec2 uAirPx, uAirNF; float aZ(vec2 u){ float z = texture2D(tAirZ, u).r; return uAirNF.x * uAirNF.y / (uAirNF.y - z * (uAirNF.y - uAirNF.x)); }
    vec4 airAt(vec2 uv){ float z0 = aZ(uv); vec2 g = uv / uAirPx - .5, b = floor(g), f = g - b; vec4 s = vec4(0.); float w = 1e-5;
      for (int j = -1; j < 3; j++) for (int i = -1; i < 3; i++) { vec2 u = (b + vec2(i, j) + .5) * uAirPx; vec2 d = vec2(i, j) - f; float k = exp(-dot(d, d) * .75) / (1e-3 + abs(aZ(u) - z0) / z0); k = min(k, 60.); s += texture2D(tAir, u) * k; w += k; } return s / w; }
    vec3 airOver(vec3 c, vec2 uv){ vec4 s = airAt(uv); return c * s.a + s.rgb; }`,
    render(f, e) {
      const w = Math.max(2, Math.ceil(f.width / 4)), h = Math.max(2, Math.ceil(f.height / 4)), u = m.uniforms; if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      uniforms.tAirZ.value = f.depth; uniforms.uAirPx.value.set(1 / w, 1 / h); uniforms.uAirNF.value.set(e.camera.near, e.camera.far); u.tSh!.value = beam.shadow.map!.depthTexture; u.uIP!.value.copy(e.camera.projectionMatrixInverse); u.uIV!.value.copy(e.camera.matrixWorld); u.uA!.value.copy(beam.target.position).sub(beam.position).normalize(); u.uT!.value = e.time; full(e.renderer, m, rt);
    } };
}
