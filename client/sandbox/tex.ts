/**
 * Песочница текстур: слои набора полосами на земле, ночь, фонарь почти вдоль пола — так блоки и ступени видны лучше всего.
 *   ?from=ktx2|webp   новый путь или прежний (полосы WebP в RGBA8)      ?fmt=astc|bc7|etc2|rgba  во что распаковать
 *   ?close=1  в упор    ?churn=40  столько раз отпустить и взять снова на ходу    ?slow=1  не ждать загрузки: видна замена    ?still=1 без надписи
 * Итог лежит в globalThis.karpatyTex: формат, секунды, самая долгая порция, отчёт о памяти.
 */
import { Color, FogExp2, GLSL3, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderer, type Texture } from 'three';
import { textures, type Tex } from '../src/engine/textures.ts';
import { ground, LAYERS } from '../src/world/ground.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), old = q.get('from') === 'webp', close = num('close', 0) > 0;
const canvas = document.getElementById('view') as HTMLCanvasElement, say = document.getElementById('say')!, renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(num('dpr', devicePixelRatio)); renderer.setSize(innerWidth, innerHeight, false);
const tx = textures(renderer), memory = tx.memory, scene = new Scene(), camera = new PerspectiveCamera(close ? 32 : 62, innerWidth / innerHeight, 0.02, 60); scene.fog = new FogExp2(0x05080a, 0.05); scene.background = new Color(0x05080a);
const N = LAYERS.length, u = { tColor: { value: null as Texture | null }, tNormal: { value: null as Texture | null }, uEye: { value: new Vector3() }, uDir: { value: new Vector3() } };
const open = (): Tex[] => [tx.load('ground/color', { owner: 'земля', priority: 10, layers: N, flat: ['#34382a', '#3a2c20', '#463c30', '#545454', '#36322e', '#462a1c', '#423e3a'], anisotropy: 8 }), tx.load('ground/normal', { owner: 'земля', priority: 5, layers: N, flat: [[128, 128, 128, 128]], anisotropy: 8 })];
const t0 = performance.now(); let set: Tex[] = [], loaded = 0;
if (old) { const g = ground(); u.tColor = g.color as never; u.tNormal = g.normal as never; void g.load(8).then(() => { loaded = performance.now() - t0; }); } else { set = open(); void Promise.all(set.map((t) => t.ready)).then((r) => { loaded = performance.now() - t0; if (r.includes(false)) console.error('скан не приехал'); }); }

const material = new ShaderMaterial({
  glslVersion: GLSL3, uniforms: { ...u, uN: { value: N } },
  vertexShader: 'out vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */`
precision highp float; precision highp sampler2DArray; in vec3 vP; out vec4 o; uniform sampler2DArray tColor, tNormal; uniform vec3 uEye, uDir; uniform float uN;
void main(){
  float w = 1.1, k = floor(vP.x / w + 3.5), l = clamp(k, 0., uN - 1.); vec2 q = vP.xz * .72; vec4 c = texture(tColor, vec3(q, l)); vec2 t = texture(tNormal, vec3(q, l)).${old ? 'xy' : 'xw'} * 2. - 1.004;
  vec3 n = normalize(vec3(t.x, sqrt(max(.05, 1. - dot(t, t))), t.y)), d = uEye - vP; float r = length(d); d /= r; vec3 v = normalize(cameraPosition - vP), h = normalize(d + v);
  float spot = smoothstep(.86, .97, dot(-d, uDir)), lit = spot * 5.5 / (1. + r * r * .7), wet = mix(60., 8., c.a), s = pow(max(0., dot(n, h)), wet) * (wet + 8.) * .012;
  vec3 x = c.rgb * (vec3(.012, .017, .022) * (.4 + n.y) + vec3(1., .86, .66) * lit * max(0., dot(n, d))) + vec3(1., .86, .66) * lit * s * .5;
  float g = fract(vP.x / w + .5); x *= smoothstep(0., .012, g) * smoothstep(1., .988, g); x = mix(vec3(.0012, .002, .0026), x, exp(-length(cameraPosition - vP) * .09));
  x = x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14); o = vec4(mix(x * 12.92, 1.055 * pow(x, vec3(1. / 2.4)) - .055, step(.0031308, x)), 1.);
}`,
});
if (!old) { material.uniforms.tColor = set[0]!; material.uniforms.tNormal = set[1]!; }
const floor = new Mesh(new PlaneGeometry(40, 40, 1, 1).rotateX(-Math.PI / 2), material); floor.name = 'пол'; scene.add(floor);
if (close) { const x = -3.3 + num('layer', 2) * 1.1; camera.position.set(x, 0.34, 0.55); camera.lookAt(x, 0, 0); u.uEye.value.set(x - 0.75, 0.3, 0.5); u.uDir.value.set(0.75, -0.28, -0.5).normalize(); }
else { camera.position.set(0, 1.62, 3); camera.lookAt(0, 0.1, -1.6); u.uEye.value.set(0.25, 1.35, 3); u.uDir.value.set(-0.06, -0.38, -1).normalize(); }

let churn = num('churn', 0), frames = 0, worst = 0, last = performance.now(); const slow = num('slow', 0) > 0;
function frame(now: number): void {
  const gap = now - last; last = now; if (loaded && frames > 6) worst = Math.max(worst, gap);
  if (churn > 0 && loaded && frames % 3 === 0) { churn--; const was = set; set = open(); material.uniforms.tColor = set[0]!; material.uniforms.tNormal = set[1]!; for (const x of was) x.release(); if (churn % 4 === 1) { const y = tx.load('ground/normal?' + churn, { owner: 'проба', layers: N }); y.release(); } }
  renderer.render(scene, camera); frames++;
  const settled = !churn && tx.pending === 0; if ((loaded && settled) || (slow && frames > 2)) {
    if (document.documentElement.dataset.ready !== '1' && frames > 5) {
      const r = memory.report(scene); (globalThis as { karpatyTex?: object }).karpatyTex = { from: old ? 'webp' : 'ktx2', format: old ? 'RGBA8' : tx.format, secure: isSecureContext, loadedMs: Math.round(loaded), worstGapMs: +worst.toFixed(1), ...tx.stats, exts: renderer.getContext().getSupportedExtensions()!.filter((x) => /compress/.test(x)), report: r };
      if (!q.has('still')) say.textContent = `${old ? 'WebP → RGBA8' : `KTX2 → ${tx.format}`}   готово за ${loaded.toFixed(0)} мс, порция до ${tx.stats.worst.toFixed(1)} мс\nвидеопамять ${r.mb.toFixed(1)} МБ: ${Object.entries(r.kinds).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}\n${r.owners.map((o) => `${o.owner} ${o.mb.toFixed(1)}`).join('\n')}`;
      document.documentElement.dataset.ready = '1';
    }
  }
  requestAnimationFrame(frame);
}
(globalThis as { karpaty?: object }).karpaty = { engine: { renderer, stats: { get mb() { return memory.mb; }, calls: 1, tris: 2 } }, tx }; requestAnimationFrame(frame);
