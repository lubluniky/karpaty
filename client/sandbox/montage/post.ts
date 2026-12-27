/**
 * Обработка кадра в пределах договора: один половинный проход и один полный.
 * Половинный выделяет яркое и строит уровни уменьшения, полный складывает свечение, размытие дали, тон, цвет ночи и виньетку.
 */
import {
  DepthTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export type Tone = 'karpaty' | 'aces' | 'neutral' | 'agx';
const TONES: Record<Tone, number> = { karpaty: 0, aces: 1, neutral: 2, agx: 3 };
const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const half = /* glsl */ `
uniform sampler2D tC; uniform vec2 px; varying vec2 vUv;
void main(){
  // 4 пробы с весом по яркости: одинокая искра не мигает на полкадра
  vec4 s = vec4(0.0);
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0; vec3 c = min(texture2D(tC, vUv + o * px * 0.75).rgb, vec3(24.0)); s += vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b))); }
  gl_FragColor = vec4(s.rgb / s.w, 1.0);
}`;

const full = /* glsl */ `
uniform sampler2D tC, tH, tD; uniform vec2 hpx; uniform float exposure, bloom, dof, focus, near, far, time, vig; uniform int tone; varying vec2 vUv;
// мягкая выборка уровня: 4 пробы вместо квадратов билинейного увеличения
vec3 lod(float l, vec2 uv) { vec2 r = hpx * exp2(l) * 0.72; return 0.25 * (textureLod(tH, uv + vec2(r.x, r.y * 0.4), l).rgb + textureLod(tH, uv + vec2(-r.x * 0.4, r.y), l).rgb + textureLod(tH, uv + vec2(-r.x, -r.y * 0.4), l).rgb + textureLod(tH, uv + vec2(r.x * 0.4, -r.y), l).rgb); }
vec3 aces(vec3 v) { v = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777) * v / 0.6; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602) * (a / b); }
vec3 neutral(vec3 c) { float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c; float d = 0.24, n = 1.0 - d * d / (p + d - 0.76); c *= n / p; float g = 1.0 - 1.0 / (0.15 * (p - n) + 1.0); return mix(c, vec3(n), g); }
vec3 agx(vec3 c) { const mat3 a = mat3(0.842479062253094,0.0423282422610123,0.0423756549057051,0.0784335999999992,0.878468636469772,0.0784336,0.0792237451477643,0.0791661274605434,0.879142973793104); c = clamp((log2(max(a * c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232; c = mat3(1.19687900512017,-0.0528968517574562,-0.0529716355144438,-0.0980208811401368,1.15190312990417,-0.0980434501171241,-0.0990297440797205,-0.0989611768448433,1.15107367264116) * c; return pow(max(c, 0.0), vec3(2.2)); }
// своя кривая: половина держит оттенок, половина даёт огню уйти в кремовый; белого нет, потолок тёплый
vec3 curve(vec3 x) { return x * (1.0 + x * 0.045) / (0.86 + x) * 1.02; }
vec3 karpaty(vec3 c) { c *= 1.12; float p = max(c.r, max(c.g, max(c.b, 1e-4))); vec3 keep = c / p * curve(vec3(p)).r, chan = curve(c); vec3 r = mix(keep, chan, 0.62); float l = dot(r, vec3(0.2126, 0.7152, 0.0722)); return mix(vec3(l), r, 1.10); }
void main(){
  vec3 c = texture2D(tC, vUv).rgb; vec2 q = vUv - 0.5;
  if (dof > 0.0) {
    float z = texture2D(tD, vUv).r, vz = near * far / (far - z * (far - near));
    float coc = clamp(abs(vz - focus) / vz * dof - 0.10, 0.0, 1.0) * step(focus, vz + 0.6);
    c = mix(c, mix(lod(0.0, vUv), lod(1.35, vUv), smoothstep(0.35, 1.0, coc)), smoothstep(0.0, 0.35, coc));
  }
  vec3 b = lod(1.0, vUv) * 0.26 + lod(2.4, vUv) * 0.26 + lod(3.8, vUv) * 0.24 + lod(5.2, vUv) * 0.24;
  c = mix(c, b, bloom);
  c *= exposure * (1.0 - vig * smoothstep(0.12, 0.62, dot(q, q) * 1.55));
  c = tone == 0 ? karpaty(c) : tone == 1 ? aces(c) : tone == 2 ? neutral(c) : agx(c);
  // тени уходят в #102D2B
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, vec3(0.0052, 0.0262, 0.0242) * (0.35 + l * 9.0), 0.42 * (1.0 - smoothstep(0.0, 0.085, l)));
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + time * 17.0, vec2(0.06711056, 0.00583715)))); c += (n - 0.5) * 0.011;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  readonly rt: WebGLRenderTarget; private hf: WebGLRenderTarget; private q = new FullScreenQuad();
  readonly m: ShaderMaterial; private mh: ShaderMaterial;
  constructor(w: number, h: number, samples = 4) {
    this.rt = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples, minFilter: LinearFilter, magFilter: LinearFilter });
    this.rt.depthTexture = new DepthTexture(w, h, UnsignedIntType); this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = NearestFilter;
    const hw = w >> 1, hh = h >> 1; this.hf = new WebGLRenderTarget(hw, hh, { type: HalfFloatType, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
    const U = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
    this.mh = new ShaderMaterial({ vertexShader: vs, fragmentShader: half, uniforms: U({ tC: this.rt.texture, px: new Vector2(1 / w, 1 / h) }), depthTest: false, depthWrite: false });
    this.m = new ShaderMaterial({ vertexShader: vs, fragmentShader: full, depthTest: false, depthWrite: false, uniforms: U({ tC: this.rt.texture, tH: this.hf.texture, tD: this.rt.depthTexture, hpx: new Vector2(1 / hw, 1 / hh), exposure: 1, bloom: 0.17, dof: 0, focus: 4, near: 0.1, far: 100, time: 0, vig: 0.55, tone: 0 }) });
  }
  set(o: { exposure?: number; bloom?: number; dof?: number; focus?: number; tone?: Tone; vig?: number }): void { for (const [k, v] of Object.entries(o)) this.m.uniforms[k]!.value = k === 'tone' ? TONES[v as Tone] : v; }
  render(r: WebGLRenderer, s: Scene, c: PerspectiveCamera, t: number): void {
    this.m.uniforms.near!.value = c.near; this.m.uniforms.far!.value = c.far; this.m.uniforms.time!.value = t % 8;
    r.setRenderTarget(this.rt); r.render(s, c);
    this.q.material = this.mh; r.setRenderTarget(this.hf); this.q.render(r);
    this.q.material = this.m; r.setRenderTarget(null); this.q.render(r);
  }
}
