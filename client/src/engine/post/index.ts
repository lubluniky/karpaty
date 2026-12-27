/** Итоговая обработка: свечение в половину размера (одна отрисовка, дальше уменьшенные копии) и один полный проход «плёнка».
 *  Стекло кабины считается здесь же: капли преломляют уже готовый кадр, лишнего прохода нет. */
import { BufferAttribute, BufferGeometry, Camera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, RGBFormat, Scene, ShaderMaterial, UnsignedInt101111Type, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type Material, type Texture, type WebGLRenderer } from 'three';
import type { Engine } from '../types.ts';

export interface PostFrame { color: Texture; depth: Texture | null; width: number; height: number; outWidth: number; outHeight: number }
/** Воздух делает forge-sky: свой буфер в четверть кадра, rgb — свет в тумане, a — сколько видно сквозь него. */
export interface Air { render(f: PostFrame, e: Engine): void; readonly uniforms: Record<string, IUniform>; readonly glsl: string; readonly look?: { mist: number } }
/** Мокрое стекло: плоскость и до двух окон в системе кабины, метры. inverse — из мира в кабину. */
export interface Glass { inverse: Matrix4; z: number; panes: [Vector4, Vector4]; rain: number; /** протёртое место: центр и полуоси */ wipe?: Vector4 }
export interface Look { /** 0–1 */ grain: number; vignette: number; glow: number; halation: number; /** холод теней */ shadow: Vector3; light: Vector3; saturation: number; contrast: number }
export interface FilmPost { readonly depth: true; readonly look: Look; /** 0–1, по умолчанию 0,5: поднимает только тени, света и туман не трогает */ setBrightness(v: number): void; glass: Glass | null; render(f: PostFrame, e: Engine, dt: number): void; resize(f: PostFrame): void; dispose(): void }

const scene = new Scene(), cam = new Camera(), geo = new BufferGeometry();
geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const mesh = new Mesh(geo); mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;
export function full(r: WebGLRenderer, m: Material, t: WebGLRenderTarget | null): void { mesh.material = m; const c = r.autoClear; r.autoClear = false; r.setRenderTarget(t); r.render(scene, cam); r.autoClear = c; }
export const FULL_V = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';

const GLASS = /* glsl */`
uniform mat4 uInvView, uCab; uniform vec4 uPane0, uPane1, uProj; uniform vec4 uWipe; uniform float uGlassZ, uRain, uTime;
vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
/** Капли на сетке: xy — наклон, z — сама капля. */
vec3 drops(vec2 p, float s, float dens, float seed){
  vec2 g = p * s, id = floor(g), f = fract(g) - .5; vec3 h = h3(id + seed); if (h.z > dens) return vec3(0.);
  float r = .12 + .3 * h.x * h.x; vec2 c = (h.xy - .5) * (.95 - 2. * r); vec2 q = f - c; q.y *= .82 + .1 * h.z; q.x += sin(q.y * 9. + h.x * 20.) * .03; float d = length(q) / r;
  return d > 1. ? vec3(0.) : vec3(q / r * (.35 + d * d * .75), smoothstep(1., .82, d));
}
/** Потёки: капля ползёт вниз и оставляет дорожку. */
vec3 runs(vec2 p, float s, float dens, float seed){
  vec2 g = p * vec2(s, s * .16); float col = floor(g.x), h0 = h3(vec2(col, seed)).x; g.y += uTime * (.012 + .03 * h0) + h0 * 7.; vec2 id = vec2(col, floor(g.y)), f = vec2(fract(g.x) - .5, fract(g.y)); vec3 h = h3(id + seed); if (h.z > dens) return vec3(0.);
  float wob = sin(p.y * 46. + h.x * 30.) * .1 + sin(p.y * 110. + h.y * 12.) * .035, x = f.x - (h.x - .5) * .5 - wob, y = (f.y - .14) * 6.2;
  float r = .17, d = length(vec2(x, y)) / r; vec3 o = d < 1. ? vec3(vec2(x, y) / r * (.35 + d * d * .75), smoothstep(1., .8, d)) : vec3(0.);
  float w = .085 * (1. - f.y) + .02, tr = smoothstep(w, w * .55, abs(x)) * step(.14, f.y) * smoothstep(1., .55, f.y); if (o.z < .01) o = vec3(x / w * .55 * tr, 0., tr * .6); return o;
}`;

export function createPost(o: { air?: Air } = {}): FilmPost {
  if (o.air?.look) o.air.look.mist = 0.04; // пелена у земли тоньше: землю под ногами должно быть видно
  const air = o.air, look: Look = { grain: 0.5, vignette: 0.34, glow: 0.5, halation: 0.35, shadow: new Vector3(0.93, 1.0, 1.09), light: new Vector3(1.03, 1.0, 0.94), saturation: 0.9, contrast: 1.0 };
  // Свечению альфа не нужна: если основной кадр в R11G11B10F, держим half в том же формате (вдвое меньше памяти).
  const makeHalf = (packed: boolean) => new WebGLRenderTarget(4, 4, { ...(packed ? { format: RGBFormat, type: UnsignedInt101111Type } : { type: HalfFloatType }), depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true });
  let half = makeHalf(false);
  // Туман гладкий, поэтому на точку его читаем один раз (airAt), а сдвинутые пробы берём только из кадра. Кто дал лишь airOver, работает как раньше.
  const airGl = air ? air.glsl : 'vec4 airAt(vec2 uv){ return vec4(0., 0., 0., 1.); } vec3 airOver(vec3 c, vec2 uv){ return c; }', once = airGl.includes('vec4 airAt(');
  const u = {
    tMap: { value: null as Texture | null }, tDepth: { value: null as Texture | null }, tGlow: { value: half.texture }, uTime: { value: 0 }, uExp: { value: 1 }, uToe: { value: 0.5 }, uPx: { value: new Vector2() }, uHalf: { value: new Vector2() },
    uLook: { value: new Vector4() }, uSh: { value: look.shadow }, uLi: { value: look.light }, uTone: { value: new Vector2() }, uInvView: { value: new Matrix4() }, uCab: { value: new Matrix4() }, uPane0: { value: new Vector4() }, uPane1: { value: new Vector4() }, uProj: { value: new Vector4() }, uGlassZ: { value: 0 }, uWipe: { value: new Vector4(0, 0, 0.001, 0.001) }, uRain: { value: 0 },
    ...air?.uniforms,
  };
  const glow = new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: FULL_V, fragmentShader: /* glsl */`
    uniform sampler2D tMap; uniform vec2 uPx; varying vec2 vUv; ${airGl}
    void main(){ vec3 c = vec3(0.); ${once ? 'vec4 av = airAt(vUv);' : ''} for (int i = 0; i < 4; i++) { vec2 p = vUv + (vec2(i & 1, i >> 1) - .5) * uPx; vec3 s = ${once ? 'texture2D(tMap, p).rgb * av.a + av.rgb' : 'airOver(texture2D(tMap, p).rgb, p)'}; c += s / (1. + max(s.r, max(s.g, s.b)) * .12); } gl_FragColor = vec4(min(c * .25, vec3(60.)), 1.); }` });
  const make = (withGlass: boolean, cheap: boolean) => new ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: u, vertexShader: FULL_V, fragmentShader: /* glsl */`
    uniform sampler2D tMap, tGlow, tDepth; uniform vec2 uPx, uHalf, uTone; uniform vec4 uLook; uniform vec3 uSh, uLi; uniform float uExp, uToe; varying vec2 vUv; ${withGlass ? GLASS : 'uniform float uTime;'}
    ${airGl}
    vec3 lod(vec2 uv, float l){ vec2 t = uHalf * exp2(l) * .5; return .25 * (textureLod(tGlow, uv + t * vec2(1., .6), l).rgb + textureLod(tGlow, uv + t * vec2(-.6, 1.), l).rgb + textureLod(tGlow, uv + t * vec2(-1., -.6), l).rgb + textureLod(tGlow, uv + t * vec2(.6, -1.), l).rgb); }
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){
      vec2 uv = vUv, q = uv - .5; vec3 add = vec3(0.);
      ${withGlass ? /* glsl */`
      vec3 rd = vec3((uv * 2. - 1. + uProj.zw) / uProj.xy, -1.); vec3 ro = (uCab * uInvView * vec4(0., 0., 0., 1.)).xyz, d = (uCab * uInvView * vec4(rd, 0.)).xyz; float t = (uGlassZ - ro.z) / d.z; vec3 gp = ro + d * t;
      vec2 a0 = min(gp.xy - uPane0.xy, uPane0.zw - gp.xy), a1 = min(gp.xy - uPane1.xy, uPane1.zw - gp.xy); float ed = max(min(a0.x, a0.y), min(a1.x, a1.y));
      float z = texture2D(tDepth, uv).r; float vz = NEAR_FAR;
      if (t > 0. && ed > 0. && vz > t) {
        vec2 p = gp.xy, w = (p - uWipe.xy) / uWipe.zw; float wl = length(w) + .1 * sin(w.x * 7. + w.y * 3.), k = uRain * smoothstep(.3, .6, wl) * (.16 + .84 * smoothstep(.75, 1.15, wl)); // протёрто рукавом
        vec3 n = drops(p, 31., .16 * k, 1.); if (n.z < .01) n = drops(p + .013, 67., .3 * k, 7.); if (n.z < .01) n = runs(p, 15., .42 * k, 3.); if (n.z < .01) n = drops(p, 190., .34 * k, 11.) * vec3(.3, .3, .8);
        uv -= n.xy * n.z * vec2(.05, .07); add += (n.z * .01 + lod(vUv, 3.) * n.z * (.16 + .55 * smoothstep(.25, 1., -n.y) + .3 * smoothstep(.75, 1.05, length(n.xy)))) * vec3(.85, .93, 1.); // свет собирается у нижнего края капли
        // грязь и запотевание у рамы подсвечены тем, что за стеклом
        float mist = smoothstep(.085, 0., ed) * .35 + .012 + .035 * smoothstep(.8, 1.2, wl) + .03 * smoothstep(.45, .8, hash(floor(p * 900.)) * .3 + .5 * (.5 + .5 * sin(p.x * 21. + sin(p.y * 13.) * 2.)));
        add += lod(vUv, 4.5) * mist * (1. - n.z * .8); add *= 1.;
      }` : ''}
      ${once ? 'vec4 av = airAt(uv); vec3 c = texture2D(tMap, uv).rgb * av.a + av.rgb;' : 'vec3 c = airOver(texture2D(tMap, uv).rgb, uv);'}
      { // туман берёт одну глубину на пиксель, и край на ярком фоне рвётся: на границе сводим пять готовых проб
        float z0 = LIN(texture2D(tDepth, uv).r), z1 = LIN(texture2D(tDepth, uv + vec2(uPx.x, 0.)).r), z2 = LIN(texture2D(tDepth, uv - vec2(uPx.x, 0.)).r), z3 = LIN(texture2D(tDepth, uv + vec2(0., uPx.y)).r), z4 = LIN(texture2D(tDepth, uv - vec2(0., uPx.y)).r);
        if (max(max(z1, z2), max(z3, z4)) > z0 * 1.12 || min(min(z1, z2), min(z3, z4)) < z0 * .88) { vec3 s = c * 1.4; for (int i = 0; i < 4; i++) { vec2 o = uv + vec2(i < 2 ? .4 : -.4, (i == 0 || i == 3) ? .85 : -.85) * (i == 1 || i == 3 ? uPx.yx * vec2(uPx.x / uPx.y, uPx.y / uPx.x) : uPx); s += airOver(texture2D(tMap, o).rgb, o); } c = s / 5.4; } }
      ${cheap ? '' : /* glsl */`vec2 ca = q * dot(q, q) * .0075; ${once ? 'c.r = mix(c.r, texture2D(tMap, uv + ca).r * av.a + av.r, .8); c.b = mix(c.b, texture2D(tMap, uv - ca).b * av.a + av.b, .8);' : 'c.r = mix(c.r, airOver(texture2D(tMap, uv + ca).rgb, uv + ca).r, .8); c.b = mix(c.b, airOver(texture2D(tMap, uv - ca).rgb, uv - ca).b, .8);'}
      vec3 g1 = lod(vUv, 1.), g2 = lod(vUv, 2.4), g3 = lod(vUv, 3.8), g4 = lod(vUv, 5.2);
      c = mix(c, g1 * .2 + g2 * .27 + g3 * .3 + g4 * .23, uLook.z * .42);
      c += max(g2 * .5 + g3 * .6 - .35, 0.) * vec3(1., .32, .14) * uLook.w * .3;`}
      c += add;
      float v = 1. - uLook.y * smoothstep(.12, .62, dot(q * vec2(.92, 1.), q * vec2(.92, 1.)) * 1.55); c *= v * uExp;
      c = pow(max(c, 0.), vec3(uTone.y)); c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
      float l = dot(c, vec3(.2126, .7152, .0722)); c *= 1. + uToe / (1. + l * l * 1600.); c += max(uToe, 0.) * vec3(.0009, .00125, .0016); l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, uTone.x); c *= mix(uSh, uLi, smoothstep(.02, .55, l)); c = max(c, 0.) + vec3(.0016, .0021, .0026);
      c = clamp(c, 0., 1.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      vec2 gp2 = gl_FragCoord.xy / max(1., uPx.x > 0. ? GRAIN : 1.); float fr = floor(uTime * 24.); float g = hash(gp2 + fr * 17.3) + hash(gp2 * .53 + fr * 9.1 + 40.) - 1.;
      l = dot(c, vec3(.33)); c += g * uLook.x * .085 * (.22 + .78 * sqrt(l) * (1. - l * .6)); gl_FragColor = vec4(c + (hash(gl_FragCoord.xy + 7.) - .5) / 255., 1.);
    }`.replace(/LIN\((texture2D\(tDepth, [^;]*?\)\.r)\)/g, '(uNF.x * uNF.y / (uNF.y - $1 * (uNF.y - uNF.x)))').replace('NEAR_FAR', 'uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x))').replace('GRAIN', 'uGrainPx').replace('uniform float uExp, uToe;', 'uniform float uExp, uToe, uGrainPx; uniform vec2 uNF;') });
  Object.assign(u, { uGrainPx: { value: 1 }, uNF: { value: new Vector2() } });
  const mats = new Map<string, ShaderMaterial>(), U = u as typeof u & { uGrainPx: { value: number }; uNF: { value: Vector2 } };
  const self: FilmPost = {
    depth: true, look, glass: null,
    setBrightness(v) { v = Math.min(1, Math.max(0, v)); u.uToe.value = 1.5 * 2 ** ((v - 0.5) * 2.4) - 1; } /* та же кривая, что у образца в настройках */,
    resize(f) {
      const packed = f.color?.type === UnsignedInt101111Type;
      if ((half.texture.type === UnsignedInt101111Type) !== packed) { half.dispose(); half = makeHalf(packed); u.tGlow.value = half.texture; }
      half.setSize(Math.max(2, f.width >> 1), Math.max(2, f.height >> 1));
    },
    render(f, e) {
      const r = e.renderer, c = e.camera, low = e.quality === 'low', g = self.glass, key = `${g ? 1 : 0}${low ? 1 : 0}`; if (air) { e.mood.beams = 0; air.render(f, e); } // лучи рисует воздух, туман движка их не повторяет
      U.tMap.value = f.color; U.tDepth.value = f.depth; U.uTime.value = e.time; U.uExp.value = ((e as Engine & { mood?: { exposure: number } }).mood?.exposure ?? 1); U.uPx.value.set(1 / f.width, 1 / f.height); U.uHalf.value.set(2 / f.width, 2 / f.height); U.uLook.value.set(look.grain, look.vignette, look.glow, look.halation); U.uTone.value.set(look.saturation, look.contrast); U.uGrainPx.value = Math.max(1, f.outHeight / 900); U.uNF.value.set(c.near, c.far);
      if (g) { const p = c.projectionMatrix.elements; U.uInvView.value.copy(c.matrixWorld); U.uCab.value.copy(g.inverse); U.uPane0.value.copy(g.panes[0]); U.uPane1.value.copy(g.panes[1]); U.uGlassZ.value = g.z; U.uRain.value = g.rain; if (g.wipe) U.uWipe.value.copy(g.wipe); U.uProj.value.set(p[0]!, p[5]!, p[8]!, p[9]!); }
      if (!low) full(r, glow, half);
      let m = mats.get(key); if (!m) mats.set(key, m = make(!!g, low)); full(r, m, null);
    },
    dispose() { half.dispose(); glow.dispose(); mats.forEach((m) => m.dispose()); },
  };
  return self;
}
