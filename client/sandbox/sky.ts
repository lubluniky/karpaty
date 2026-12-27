/**
 * Песочница неба, воды и погоды. Параметры:
 *   view=shore|fire|woods|camp|swamp|top  w=clear|fog|rain|snow|storm|wind  night=0..1  dawn=0..1  q=low|mid|high  ch=1..5
 *   cover=0..1 bolt=1  t=секунд прогреть  over=1 — перекрытие: сколько раз наши слои красят пиксель, итог в karpaty.over
 */
import {
  BufferAttribute, BufferGeometry, CylinderGeometry, Color, ConeGeometry, DirectionalLight, FogExp2, HalfFloatType, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, ShaderChunk, ShaderMaterial, Vector3, WebGLRenderer, WebGLRenderTarget, AdditiveBlending,
} from 'three';
import type { Engine, Quality, System } from '../src/engine/types.ts';
import { shared } from '../src/engine/shared.ts';
import { Weather, WeatherNames } from '../src/net/proto.gen.ts';
import { fakeWorld, heightAt } from '../src/world/data.ts';
import { createSky } from '../src/world/sky/index.ts';
import { createWater } from '../src/world/water/index.ts';
import { createWeather } from '../src/world/weather/index.ts';

const arg = new URLSearchParams(location.search), num = (k: string, d: number) => Number(arg.get(k) ?? d);
const view = arg.get('view') ?? 'shore', over = arg.has('over');

// Заглушка тумана: та же формула цвета вдали, что у неба. С движком её место займёт настоящая.
ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogP;\n#endif';
ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogP = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogP;\n#ifndef SKYLIB\nuniform vec3 uFogLow, uFogHigh;\n#endif\n#endif';
ShaderChunk.fog_fragment = `#ifdef USE_FOG
{ vec3 q = vFogP - cameraPosition; float l = length(q); float k = 1. - exp(-pow(l * .0125 * (1. + .8 * exp(-max(vFogP.y, 0.) * .35)), 1.4));
gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uFogLow, uFogHigh, smoothstep(0., .35, q.y / l)), k); }
#endif`;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); renderer.info.autoReset = false;
const scene = new Scene(); scene.fog = new FogExp2(0x102d2b, 0.01);
const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);
const d = fakeWorld(num('seed', 1)); d.chapter = num('ch', 1);
const haze = <T extends MeshLambertMaterial>(m: T): T => { m.onBeforeCompile = (s) => { s.uniforms.uFogLow = shared.uFogLow; s.uniforms.uFogHigh = shared.uFogHigh; }; return m; };

{ // земля
  const n = d.size + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = new Uint32Array(d.size * d.size * 6), pal = ['#2c4a2a', '#4a3a24', '#5a4a38', '#7d7258'].map((c) => new Color(c));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, k = Math.min(j, d.size - 1) * d.size + Math.min(i, d.size - 1); pos.set([i - d.size / 2, d.heights[o]!, j - d.size / 2], o * 3);
    const wet = d.heights[o]! < 0.12 ? 0.45 : 1, v = 0.8 + 0.4 * Math.abs(Math.sin(i * 12.9 + j * 78.2));
    for (let c = 0; c < 4; c++) { const w = d.splat[k * 4 + c]! / 255 * wet * v; col[o * 3]! += pal[c]!.r * w; col[o * 3 + 1]! += pal[c]!.g * w; col[o * 3 + 2]! += pal[c]!.b * w; }
  }
  for (let j = 0, t = 0; j < d.size; j++) for (let i = 0; i < d.size; i++, t += 6) { const o = j * n + i; idx.set([o, o + n, o + 1, o + 1, o + n, o + n + 1], t); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setIndex(new BufferAttribute(idx, 1)); g.computeVertexNormals();
  scene.add(new Mesh(g, haze(new MeshLambertMaterial({ vertexColors: true }))));
}
{ // деревья попроще
  const trunk = new InstancedMesh(new CylinderGeometry(0.09, 0.17, 9, 7).translate(0, 4.5, 0), haze(new MeshLambertMaterial({ color: '#b9b8ab' })), d.count);
  const crown = new InstancedMesh(new IcosahedronGeometry(1.5, 1).scale(1, 1.7, 1).translate(0, 8, 0), haze(new MeshLambertMaterial({ color: '#3c5a2c', flatShading: true })), d.count);
  const pine = new InstancedMesh(new ConeGeometry(1.9, 9, 9).translate(0, 5.6, 0), haze(new MeshLambertMaterial({ color: '#1d3a2c' })), d.count);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), s = new Vector3(), zero = new Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < d.count; i++) {
    const t = d.types[d.type[i]!]; m.compose(p.set(d.x[i]!, d.y[i]!, d.z[i]!), q.setFromAxisAngle(up, d.yaw[i]!), s.setScalar(d.scale[i]!));
    trunk.setMatrixAt(i, t === 'birch' || t === 'pine' ? m : zero); crown.setMatrixAt(i, t === 'birch' ? m : zero); pine.setMatrixAt(i, t === 'pine' ? m : zero);
  }
  scene.add(trunk, crown, pine);
}
const shoreAt = (x: number) => { let z = 20; while (heightAt(d, x, z) > 0 && z < 90) z += 0.25; return z; };
const spot = view === 'fire' ? new Vector3(2, 0, shoreAt(2) - 3.2) : view === 'shore' ? new Vector3(-9, 0, shoreAt(-9) - 2.5) : new Vector3(0, 0, 0);
spot.y = heightAt(d, spot.x, spot.z);
const flame = new Mesh(new ConeGeometry(0.34, 1.1, 8).translate(0, 0.6, 0), new MeshBasicMaterial({ color: new Color(6, 1.9, 0.35), fog: false })); flame.position.copy(spot); scene.add(flame);
shared.uFire.value.set(spot.x, spot.y + 0.4, spot.z, 13);
const hemi = new HemisphereLight('#3f7a7c', '#0c1a18', 0.55), moon = new DirectionalLight('#bfe3dc', 0.9), fire = new PointLight('#ff8a3c', 60, 24, 1.8);
fire.position.copy(spot).y += 1.1; scene.add(hemi, moon, fire);

const place = (x: number, z: number, h: number, tx: number, tz: number, ty: number) => { camera.position.set(x, Math.max(0, heightAt(d, x, z)) + h, z); camera.lookAt(tx, ty, tz); };
if (view === 'shore') place(1, shoreAt(1) - 3, 1.9, -16, 100, 7);
else if (view === 'fire') place(-3, shoreAt(-3) + 11, 1.5, 2.6, shoreAt(2) - 6, 2.2);
else if (view === 'woods') place(9, -17, 2.2, -12, -44, 2.6);
else if (view === 'top') place(6, shoreAt(6) - 13, 9, -4, shoreAt(-4) + 9, 0);
else if (view === 'swamp') place(-6, shoreAt(-6) - 2, 2.4, 10, shoreAt(10) + 14, 0.2);
else place(5.5, 8.5, 3.1, -1.5, -4, 1.7);

const systems: System[] = [], stats = { frame: 0, js: 0, calls: 0, tris: 0, dpr: renderer.getPixelRatio(), own: { calls: 0, tris: 0, js: 0 } };
const engine: Engine = {
  renderer, scene, camera, quality: (arg.get('q') ?? 'high') as Quality, time: 0, night: num('night', 1), fog: 0, focus: spot, stats,
  add(s) { systems.push(s); void s.init?.(engine); }, remove(s) { systems.splice(systems.indexOf(s), 1); s.dispose?.(); }, light() {}, unlight() {},
};
const before = new Set(scene.children), sky = createSky(), water = createWater(d), weather = createWeather(d);
engine.add(weather); engine.add(sky); engine.add(water);
sky.dawn = num('dawn', 0); if (sky.dawn > 0) sky.setDawn(num('dy', -0.1));
if (arg.has('moon')) sky.setMoon(num('moon', 0), num('mh', 0.42)); else if (view === 'woods') sky.setMoon(2.65, 0.4);
weather.set(Weather[(arg.get('w') ?? 'clear') as keyof typeof Weather] ?? 0, num('power', 1), 0);
if (arg.has('cover')) weather.want.cover = weather.now.cover = num('cover', 0.3);
if (arg.has('swell')) water.swell = num('swell', 1);

const buf = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, samples: over ? 0 : 4 });
const size = () => { renderer.setSize(innerWidth, innerHeight, false); buf.setSize(canvas.width, canvas.height); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
const post = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
  uniforms: { t: { value: buf.texture } }, depthTest: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 u; uniform sampler2D t; void main(){ vec3 c = texture2D(t, u).rgb * 1.55; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; c *= 1. - .3 * pow(length(u - .5) * 1.3, 2.5); gl_FragColor = vec4(c, 1.); }`,
})), flat = new Scene(), eye = new OrthographicCamera(); post.frustumCulled = false; flat.add(post);

if (over) for (const o of scene.children) { // счёт перекрытия: мир только в глубину, наши слои складываются по 1/64
  const m = (o as Mesh).material as ShaderMaterial | undefined; if (!m) continue;
  if (before.has(o)) { m.colorWrite = false; continue; }
  m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, 'gl_FragColor = vec4(1. / 64., gl_FragColor.a > .01 ? 1. / 64. : 0., 0., 1.); }');
  m.fog = false; m.transparent = true; m.blending = AdditiveBlending; m.premultipliedAlpha = false;
}
let last = performance.now(), warm = Math.max(1, Math.round(num('t', 4) * 30)), frames = 0;
function tick(dt: number) {
  engine.time += dt; shared.uTime.value = engine.time; shared.uNight.value = engine.night;
  const t = performance.now(); for (const s of systems) s.update(dt, engine); stats.own.js = stats.own.js * 0.95 + (performance.now() - t) * 0.05;
  const m = shared.uMoon.value; moon.position.set(m.x, m.y, m.z).multiplyScalar(80); moon.intensity = 1.1 * m.w; hemi.intensity = 0.55 + (1 - engine.night) * 0.9 + shared.uFlash.value * 4;
  fire.intensity = 60 * (1 + 0.12 * Math.sin(engine.time * 9) * Math.sin(engine.time * 13.7));
}
function draw() {
  renderer.info.reset(); renderer.setRenderTarget(buf); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
  stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles; renderer.setRenderTarget(null); renderer.render(flat, eye);
}
/** Наша доля вызовов и треугольников: кадр с нами минус кадр без нас. */
function own() {
  draw(); const c = stats.calls, t = stats.tris, mine = scene.children.filter((o) => !before.has(o) && o.visible); for (const o of mine) o.visible = false; draw();
  stats.own.calls = c - stats.calls; stats.own.tris = t - stats.tris; for (const o of mine) o.visible = true; draw();
}
function measure() {
  draw(); const w = buf.width, h = buf.height, px = new Uint16Array(w * h * 4); renderer.readRenderTargetPixels(buf, 0, 0, w, h, px);
  const f = (v: number) => { const e = v >> 10 & 31, m = v & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24; }; let a = 0, b = 0, max = 0;
  for (let i = 0; i < px.length; i += 4) { const v = f(px[i]!) * 64; a += v; b += f(px[i + 1]!) * 64; if (v > max) max = v; }
  return { mean: +(a / w / h).toFixed(2), visible: +(b / w / h).toFixed(2), max: Math.round(max) };
}
while (warm--) tick(1 / 30);
if (arg.has('bolt')) { weather.lightning(1); tick(0.02); }
const still = arg.has('bolt') || arg.has('still');
own();
Object.assign(globalThis, { karpaty: { engine, sky, water, weather, names: WeatherNames, over: over ? measure() : null } });
function loop(now: number) {
  requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; stats.frame = dt * 1000; if (!still) tick(dt); draw();
  if (++frames === 2) document.documentElement.dataset.ready = '1';
}
requestAnimationFrame(loop);
