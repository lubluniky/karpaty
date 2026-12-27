/**
 * Песочница воздуха. Параметры:
 *   room=1 — мы в вагоне, snowy=1 — глава со снегом
 *   view=eave|cab|ahead|side|torch|woods|moon  w=clear|fog|rain|snow|storm|wind  power=0..1  night=0..1  dawn=0..1  q=low|mid|high
 *   cover=0..1  ash=0..1  bolt=1  t=секунд прогреть  still=1  v=скорость поезда м/с  noair=1  cost=1 — цена на процессоре, over=имена через запятую или пусто — сколько раз наши частицы красят пиксель, итог в karpaty.over
 */
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, HalfFloatType, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, Quaternion, ShaderMaterial, Vector3, WebGLRenderTarget } from 'three';
import { createEngine } from '../src/engine/index.ts';
import { drawFull, FULL_VERTEX } from '../src/engine/pass.ts';
import { shared } from '../src/engine/shared.ts';
import type { Post } from '../src/engine/types.ts';
import { Weather } from '../src/net/proto.gen.ts';
import { AIR_GLSL, createAir } from '../src/world/air/index.ts';
import { createSky } from '../src/world/sky/index.ts';
import { createWeather } from '../src/world/weather/index.ts';

const arg = new URLSearchParams(location.search), num = (k: string, d: number) => Number(arg.get(k) ?? d), view = arg.get('view') ?? 'cab';
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { scene, world, camera } = engine;
shared.uFogLow.value.set('#262d34'); shared.uFogHigh.value.set('#0e1216');
Object.assign(engine.mood, { fogLow: 0.028, fogAll: 0.012, fogHeight: 7, ambient: 0.3, moonPower: 0.35, exposure: 1.25, beams: arg.has('noair') ? 0.012 : 0 }); engine.mood.sky.set('#5b6a78'); engine.mood.ground.set('#15181a'); engine.mood.moon.set('#a9b8c8');
engine.night = num('night', 1);

// насыпь с рельсами вдоль +Z, по бокам ели
const hill = (x: number, z: number) => { const a = Math.abs(x), t = Math.min(1, Math.max(0, (a - 2.2) / 3)), b = Math.sin(x * 0.21 + 1) * Math.cos(z * 0.13) * 0.7 + Math.sin(x * 0.05 + z * 0.031) * 1.6; return (1 - t * t * (3 - 2 * t)) * 0.9 + t * (b * Math.min(1, (a - 2.2) / 14) + Math.max(0, a - 14) * 0.08); };
let seed = 3; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
{
  const W = 160, L = 260, p: number[] = [], c: number[] = [], ix: number[] = [], moss = new Color('#2d3425'), stone = new Color('#55524c'), col = new Color();
  for (let j = 0; j <= L; j++) for (let i = 0; i <= W; i++) { const x = (i - W / 2) * (Math.abs(i - W / 2) < 12 ? 0.5 : 1) + (Math.abs(i - W / 2) < 12 ? 0 : Math.sign(i - W / 2) * -6), z = j - 60; p.push(x, hill(x, z) + (rnd() - 0.5) * 0.07, z); col.copy(Math.abs(x) < 3 ? stone : moss).multiplyScalar(0.55 + rnd() * 0.7); c.push(col.r, col.g, col.b); }
  for (let j = 0; j < L; j++) for (let i = 0; i < W; i++) { const o = j * (W + 1) + i; ix.push(o, o + W + 1, o + 1, o + 1, o + W + 1, o + W + 2); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3)); g.setIndex(ix); g.computeVertexNormals();
  world.add(new Mesh(g, new MeshLambertMaterial({ vertexColors: true })));
  const rail = new MeshStandardMaterial({ color: '#8b8f94', roughness: 0.28, metalness: 0.9 }), wood = new MeshLambertMaterial({ color: '#3a3028' });
  for (const s of [-0.38, 0.38]) { const r = new Mesh(new BoxGeometry(0.07, 0.12, L), rail); r.position.set(s, 1.03, L / 2 - 60); world.add(r); }
  const ties = new InstancedMesh(new BoxGeometry(1.5, 0.12, 0.2), wood, 370); const m = new Matrix4(); for (let i = 0; i < 370; i++) ties.setMatrixAt(i, m.makeTranslation(0, 0.93, i * 0.7 - 60)); world.add(ties);
  const n = 620, trunk = new InstancedMesh(new CylinderGeometry(0.1, 0.24, 15, 7).translate(0, 7.5, 0), new MeshLambertMaterial({ color: '#4b423a' }), n), q = new Quaternion(), up = new Vector3(0, 1, 0), s = new Vector3(), at = new Vector3();
  const leaf = new MeshLambertMaterial({ color: '#26352c', flatShading: true }), tiers = [0, 1, 2, 3].map((k) => new InstancedMesh(new ConeGeometry(2.5 - k * 0.5, 4.6, 9, 1, true).translate(0, 5.2 + k * 2.9, 0), leaf, n));
  for (let i = 0; i < n; i++) { const side = rnd() < 0.5 ? -1 : 1, x = side * (5.2 + Math.pow(rnd(), 1.3) * 52), z = rnd() * 220 - 45; m.compose(at.set(x, hill(x, z) - 0.2, z), q.setFromAxisAngle(up, rnd() * 6), s.setScalar(0.7 + rnd() * 0.65)); trunk.setMatrixAt(i, m); for (const t of tiers) t.setMatrixAt(i, m); }
  world.add(trunk, ...tiers);
  if (view !== 'moon') { const man = new Mesh(new CylinderGeometry(0.16, 0.24, 1.75, 10), new MeshLambertMaterial({ color: '#14161a' })), head = new Mesh(new CylinderGeometry(0.11, 0.1, 0.26, 10), man.material); man.position.set(0.1, 1.85, 34); head.position.set(0.1, 2.88, 34); world.add(man, head); }
}
// паровоз: коробка и фара. Местная точка прожектора (0; 2.75; 3.6)
const train = new Group(), iron = new MeshStandardMaterial({ color: '#23272a', roughness: 0.55, metalness: 0.6 });
{ const b = new Mesh(new CylinderGeometry(0.62, 0.62, 3.9, 20).rotateX(Math.PI / 2), iron); b.position.set(0, 1.75, 1.5); const f = new Mesh(new CylinderGeometry(0.2, 0.2, 0.16, 20).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color(9, 7.6, 5.2) })); f.position.set(0, 2.75, 3.5); const p = new Mesh(new CylinderGeometry(0.2, 0.26, 1, 14), iron); p.position.set(0, 2.8, 2.6); train.add(b, f, p); train.position.y = 0.95; world.add(train); }

const torch = view === 'torch' || view === 'woods';
if (!torch && view !== 'moon') engine.light({ kind: 'spot', parent: train, pos: new Vector3(0, 2.75, 3.6), dir: new Vector3(0, -0.035, 1).normalize(), color: 0xffdca8, intensity: num('head', 900), range: 110, angle: 0.19, soft: 0.6, key: 2 });
if (torch) engine.light({ kind: 'spot', parent: camera, pos: new Vector3(0.22, -0.24, -0.35), dir: new Vector3(-0.012, 0.012, -1).normalize(), color: 0xf1f3ff, intensity: num('hand', 110), range: 40, angle: 0.33, soft: 0.6, key: 1 });
if (view !== 'moon') engine.light({ kind: 'point', pos: new Vector3(2.1, 2.9, 46), color: 0xff2414, intensity: 14, range: 12 });

if (view === 'car' || view === 'eave') { // стены вагона с проёмами окон: внутри не должно быть ни тумана, ни капель
  const car = new Group(), wall = new MeshStandardMaterial({ color: '#5b3a22', roughness: 0.6 }), add = (w: number, h: number, l: number, x: number, y: number, z: number) => { const m = new Mesh(new BoxGeometry(w, h, l), wall); m.position.set(x, y, z); car.add(m); };
  for (const x of [-1.2, 1.2]) { add(0.08, 0.85, 8.6, x, 1.47, 0); add(0.08, 0.7, 8.6, x, 3.05, 0); for (let i = 0; i < 7; i++) add(0.08, 0.8, 0.5, x, 2.3, -4.05 + i * 1.35); }
  add(2.4, 0.08, 8.6, 0, 1.05, 0); add(2.4, 0.08, 8.6, 0, 3.4, 0); add(2.4, 2.4, 0.08, 0, 2.2, -4.3); add(2.4, 2.4, 0.08, 0, 2.2, 4.3);
  car.position.set(0, 0, -9.4); train.add(car);
  engine.room({ object: car, min: new Vector3(-1.22, 1, -4.35), max: new Vector3(1.22, 3.45, 4.35), sky: new Color('#7a5230'), ground: new Color('#3a2416'), power: 0.35 });
  engine.light({ kind: 'point', parent: car, pos: new Vector3(0, 3.1, 1), color: 0xffb066, intensity: 5, range: 7 });
}

const sky = createSky(), weather = createWeather({ height: hill }), air = createAir();
engine.add(weather); engine.add(sky);
air.plumes.push({ parent: train, pos: new Vector3(0, 3.35, 2.6), up: new Vector3(0, 2.6, 0), power: num('smoke', view === 'side' ? 1 : 0.6), life: 5, radius: 0.22, grow: 0.42, white: 0.25 }, { parent: train, pos: new Vector3(-0.8, 0.5, 2.8), up: new Vector3(-2.2, 0.5, 0.4), power: num('steam', view === 'side' ? 0.9 : 0), life: 1.6, radius: 0.12, grow: 0.5, white: 1 });
weather.snowy = arg.has('snowy');
weather.set(Weather[(arg.get('w') ?? 'fog') as keyof typeof Weather] ?? 1, num('power', 1), 0);
weather.want.ash = weather.now.ash = num('ash', 0);
if (arg.has('cover')) weather.want.cover = weather.now.cover = num('cover', 0.5);
for (const k of ['mist', 'beam', 'halo', 'tall'] as const) if (arg.has(k)) air.look[k] = num(k, 1);
sky.dawn = num('dawn', 0); sky.setDawn(0.12); sky.setMoon(num('moon', -0.35), num('mh', view === 'moon' ? 0.42 : 0.5));

const V: Record<string, number[]> = { cab: [0.98, 3.72, -0.9, 0.15, 2.6, 30], ahead: [3.4, 1.9, 27, -0.6, 2.8, 0], torch: [-9, 1.62, 14, -16, 1.5, 34], woods: [14, 1.62, 6, 7, 1.7, 40], car: [0.5, 2.75, -9, 7, 2.2, 0], side: [-5.2, 2.0, 9.5, 0.2, 3.4, 1.5], eave: [4.6, 1.9, -13.5, 0.6, 2.7, -6.5], moon: [-3, 1.9, 0, -8, 8.5, 30] }, P = V[view] ?? V.cab!;
camera.fov = view === 'moon' ? 60 : 62; camera.near = 0.08; camera.updateProjectionMatrix();
const speed = num('v', 0), a = new Vector3(), b = new Vector3();
engine.add({
  update(_dt, e) {
    const z = speed * e.time, free = torch || view === 'moon'; train.position.z = z;
    camera.position.set(P[0]!, P[1]! + (free ? hill(P[0]!, P[2]!) : 0), P[2]! + z);
    b.set(P[3]!, P[4]! + (free ? hill(P[3]!, P[5]!) : 0), P[5]! + z); a.copy(b).sub(camera.position).normalize();
    camera.rotation.set(Math.asin(a.y), Math.atan2(-a.x, -a.z), 0, 'YXZ');
  },
});

const mix = new ShaderMaterial({ uniforms: { t: { value: null }, uE: { value: 1 }, uTime: shared.uTime, ...air.uniforms }, depthTest: false, depthWrite: false, vertexShader: FULL_VERTEX, fragmentShader: /* glsl */ `
  ${AIR_GLSL}
  uniform sampler2D t; uniform float uE, uTime; varying vec2 vUv;
  void main(){ vec3 c = airOver(texture2D(t, vUv).rgb, vUv) * uE; c *= 1. - .45 * smoothstep(.35, .95, length((vUv - .5) * vec2(1.15, 1.)) * 1.3);
    c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.); c = pow(c, vec3(1. / 2.2));
    float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91., vec2(12.9898, 78.233))) * 43758.5453) - .5; gl_FragColor = vec4(c + n * .022, 1.); }` });
engine.post = { depth: true, render(f, e) { if (!arg.has('noair')) air.render(f, e); else air.uniforms.uAirSize!.value.z = 0; mix.uniforms.t!.value = f.color; mix.uniforms.uE!.value = e.mood.exposure; drawFull(e.renderer, mix, null); } } satisfies Post;

world.traverse((o) => { if ((o as Mesh).isMesh && !['sky'].includes(o.name)) { o.castShadow = o.receiveShadow = true; } });
train.traverse((o) => { o.castShadow = false; });
await engine.start(); engine.stop();
for (let i = 0; i < num('t', 3) * 30; i++) for (const s of [weather, sky]) s.update(1 / 30, engine);
engine.time += num('t', 3);
if (arg.has('bolt')) weather.lightning(1);
for (let i = 0; i < num('n', 6); i++) engine.frame(0.09);
let over: { mean: number; max: number } | null = null;
if (arg.has('over')) { // наши частицы складываются по 1/64, мир только в глубину
  const names = new Set((arg.get('over') || 'rain,snow,motes,leaves,sky,stars').split(',')); scene.background = null;
  scene.traverse((o) => { const m = (o as Mesh).material as ShaderMaterial | undefined; if (!m) return; if (!names.has(o.name)) { m.colorWrite = false; return; } m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, 'gl_FragColor = vec4(1. / 64., 0., 0., 1.); }'); m.transparent = true; m.blending = AdditiveBlending; m.needsUpdate = true; });
  const r = engine.renderer, w = innerWidth, h = innerHeight, t = new WebGLRenderTarget(w, h, { type: HalfFloatType }), px = new Uint16Array(w * h * 4); r.setRenderTarget(t); r.setClearColor(0, 1); r.clear(); r.render(scene, camera); r.readRenderTargetPixels(t, 0, 0, w, h, px);
  let sum = 0, max = 0; for (let i = 0; i < px.length; i += 4) { const v = px[i]!, x = v >> 10 & 31, f = (x ? 2 ** (x - 15) * (1 + (v & 1023) / 1024) : (v & 1023) * 2 ** -24) * 64; sum += f; if (f > max) max = f; } over = { mean: +(sum / w / h).toFixed(3), max: Math.round(max) };
}
/** Сколько процессора стоит погода и небо на ходу, мкс на кадр: камера едет 14 м/с. */
const cost = () => { const z = camera.position.z, t = performance.now(); for (let i = 0; i < 2000; i++) { camera.position.z += 0.233; camera.updateMatrixWorld(); weather.update(1 / 60, engine); sky.update(1 / 60, engine); } const r = Math.round((performance.now() - t) / 2); camera.position.z = z; return r; };
Object.assign(globalThis, { karpaty: { engine, sky, weather, air, over: arg.has('cost') ? { us: cost(), origin: engine.origin.z } : over } });
if (!arg.has('still') && !arg.has('bolt') && !over) await engine.start();
document.documentElement.dataset.ready = '1';
