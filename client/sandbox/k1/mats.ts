/** Материалы из сканов CC0 (assets/LICENSES.md) и окружение для отражений. */
import { BackSide, Color, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, PlaneGeometry, PMREMGenerator, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, ShaderMaterial, TextureLoader, Vector2, type Texture, type WebGLRenderer } from 'three';
const L = new TextureLoader(), wait: Promise<unknown>[] = [];
export function tex(n: string, srgb: boolean): Texture { let o!: Texture; wait.push(new Promise((ok, no) => { o = L.load(`${import.meta.env.DEV ? '/' : '../'}assets/textures/k1/${n}.webp`, ok, undefined, no); })); o.wrapS = o.wrapT = RepeatWrapping; o.anisotropy = 8; o.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; return o; }
export const loaded = () => Promise.all(wait);
export interface Opt { scale: number; color?: string; normal?: number; rough?: number; metal?: number; env?: Texture; envPower?: number; tri?: boolean; /** зерно кожи поверх скана */ grain?: number; /** доля блика: замша и шерсть почти не блестят */ matte?: number; wet?: number; vertex?: boolean }
/** wet: вода стекла в поры: темнее и глаже там, где шум говорит «лужа». tri: развёртки нет, проецируем с трёх сторон. */
export function scan(n: string, o: Opt): MeshStandardMaterial {
  const map = tex(`${n}_diff`, true), nor = tex(`${n}_nor`, false), arm = tex(`${n}_arm`, false);
  const m = new MeshStandardMaterial({ map, normalMap: nor, roughnessMap: arm, metalnessMap: arm, color: new Color(o.color ?? '#fff'), roughness: o.rough ?? 1, metalness: o.metal ?? 1, normalScale: new Vector2(o.normal ?? 1, o.normal ?? 1), vertexColors: o.vertex ?? true, envMap: o.env ?? null, envMapIntensity: o.envPower ?? 1 });
  for (const t of [map, nor, arm]) t.repeat.set(o.scale, o.scale);
  if (o.tri || o.wet) m.onBeforeCompile = (s) => {
    s.uniforms.uTri = { value: o.scale }; s.uniforms.uWet = { value: o.wet ?? 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp, vOn, vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal; vWp = (modelMatrix * vec4(position, 1.)).xyz;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp, vOn, vWp; uniform float uTri, uWet;
      vec4 tri(sampler2D t){ vec3 w = pow(abs(normalize(vOn)), vec3(5.)); w /= w.x + w.y + w.z; vec3 p = vOp * uTri; return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }
      float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); } float pud;`);
    if (o.tri) f = f.replace('#include <map_fragment>', 'diffuseColor *= tri(map);').replace('#include <roughnessmap_fragment>', 'vec4 zA = tri(roughnessMap); float roughnessFactor = roughness * zA.g;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * zA.b;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n material.specularColor *= ${(o.matte ?? 1).toFixed(2)};`)
      .replace('#include <normal_fragment_maps>', `{ vec3 w = pow(abs(normalize(vOn)), vec3(5.)); w /= w.x + w.y + w.z; vec3 p = vOp * uTri; vec2 a = texture2D(normalMap, p.zy).xy * 2. - 1., b = texture2D(normalMap, p.xz).xy * 2. - 1., c = texture2D(normalMap, p.xy).xy * 2. - 1.; vec3 q = vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z; normal = normalize(normal + normalize(vNormal) * 0. + (mat3(viewMatrix) * mat3(zM) * q) * normalScale.x); ${o.grain ? `vec3 gp = vOp * 620.; float g0 = wn(gp.xz + gp.y), gx = wn(gp.xz + gp.y + vec2(.5, 0.)), gz = wn(gp.xz + gp.y + vec2(0., .5)); normal = normalize(normal + mat3(viewMatrix) * mat3(zM) * vec3(gx - g0, 0., gz - g0) * ${(0.8 * o.grain).toFixed(2)}); diffuseColor.rgb *= .72 + .5 * wn(vOp.xz * 55. + vOp.y * 40.) ;` : ''} }`).replace('uniform float uTri', 'uniform mat4 zM; uniform float uTri');
    if (o.wet) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n pud = smoothstep(.52, .7, wn(vWp.xz * .9) * .6 + wn(vWp.xz * 2.7) * .4) * smoothstep(.5, .9, normalize(vOn).y); diffuseColor.rgb *= mix(1., .42, uWet * (.6 + .4 * pud)); roughnessFactor = mix(roughnessFactor * mix(1., .55, uWet), .06, pud * uWet);`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, normalize(vNormal), pud * uWet * .93));');
    s.fragmentShader = f; s.uniforms.zM = zM;
  };
  const zM = { value: null as unknown }; m.userData.matrix = zM; m.customProgramCacheKey = () => `scan-${!!o.tri}-${!!o.wet}-${o.grain ?? 0}-${o.matte ?? 1}`; return m;
}
/** Что отражает металл: в кабине — холодные окна и жар топки, снаружи — светящийся туман впереди. */
export function environments(r: WebGLRenderer): { cab: Texture; out: Texture } {
  const g = new PMREMGenerator(r), a = new Scene(), b = new Scene();
  const room = new Mesh(new SphereGeometry(8, 24, 16), new MeshBasicMaterial({ color: new Color(0.006, 0.007, 0.009), side: BackSide })); a.add(room);
  const card = (w: number, h: number, x: number, y: number, z: number, c: Color) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: c, side: DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); a.add(m); };
  card(2.6, 1.8, -1.6, 0.7, -3, new Color(0.5, 0.56, 0.62)); card(2.6, 1.8, 1.7, 0.7, -3, new Color(0.24, 0.28, 0.33)); card(1.6, 1.6, -4, 0.6, 0, new Color(0.03, 0.04, 0.055)); card(1.7, 0.9, 0.2, -3.2, -1.4, new Color(3.4, 0.95, 0.16)); card(0.5, 0.5, 2.4, 2.4, 2.2, new Color(0.16, 0.1, 0.05));
  b.add(new Mesh(new SphereGeometry(8, 48, 32), new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 v; void main(){ vec3 d = normalize(v); float f = pow(max(-d.z, 0.), 9.) * exp(-abs(d.y) * 4.5); float s = smoothstep(-.05, .5, d.y); gl_FragColor = vec4(vec3(1., .95, .84) * f * 2.6 + vec3(.028, .036, .05) * s + vec3(.05, .065, .085) * pow(max(dot(d, normalize(vec3(-.55, .5, -.8))), 0.), 12.), 1.); }' })));
  return { cab: g.fromScene(a, 0.02).texture, out: g.fromScene(b, 0.01).texture };
}
