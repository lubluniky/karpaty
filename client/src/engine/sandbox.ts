/**
 * Песочница движка: насыпь, рельсы, ели, вагон с лампами, фонарь с тенью, прожектор, руки, кто-то на путях. Всё — заглушки.
 * ?load=1 — ручки нагрузки для регулятора: karpaty.load = { gpu: витков на точку, cpu: мс скрипта, hitch: мс, every: с }.
 * ?view=forest|car|cab|far — где стоим; far — то же, что forest, но за 2900 м от нуля. ?q=low|mid|high, ?dpr=1, ?still=1 — без надписи, ?ride=1 — едем.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, Group, InstancedMesh, LinearFilter, Matrix4, Mesh, BackSide, ShaderMaterial, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { createEngine, fogUniforms, shared, type Light, type Room } from './index.ts';

const ask = new URLSearchParams(location.search), view = ask.get('view') ?? 'forest', Z = view === 'far' ? 2900 : 0, ride = ask.has('ride');
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine;
let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

function noise(a: string, b: string, n = 128, rep = 1, stripes = 0): DataTexture {
  const d = new Uint8Array(n * n * 4), A = new Color(a), B = new Color(b), c = new Color(), g = Array.from({ length: 64 * 64 }, rnd);
  const v = (x: number, y: number, s: number) => { const i = Math.floor(x * s), j = Math.floor(y * s), u = x * s - i, w = y * s - j, h = (p: number, q: number) => g[((q % s + s) % s) * 64 + ((p % s + s) % s)]!; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / n, y = j / n, k = v(x, y, 4) * 0.35 + v(x, y, 16) * 0.35 + v(x, y, 64) * 0.3, s = stripes ? 0.6 + 0.4 * Math.min(1, Math.abs(((x * stripes) % 1) - 0.02) * 30) : 1; c.copy(A).lerp(B, k).convertLinearToSRGB(); d.set([c.r * 255 * s, c.g * 255 * s, c.b * 255 * s, 255], (j * n + i) * 4); }
  const t = new DataTexture(d, n, n); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rep, rep); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t;
}
const hill = (x: number, z: number) => Math.min(1, Math.max(0, (Math.abs(x) - 3) / 3)) ** 1.5 * -1.1 + Math.max(0, Math.abs(x) - 9) * 0.1 + Math.sin(x * 0.35 + z * 0.11) * 0.25 * Math.min(1, Math.abs(x) / 8) + Math.sin(z * 0.23 - x * 0.2) * 0.2 * Math.min(1, Math.abs(x) / 8);

const grass = new MeshStandardMaterial({ map: noise('#23291c', '#5a5138', 128, 1), roughness: 0.95 });
for (let c = -1; c < 4; c++) {
  const g = new PlaneGeometry(120, 64, 80, 40).rotateX(-Math.PI / 2), p = g.attributes.position!, uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) { p.setY(i, hill(p.getX(i), p.getZ(i) - c * 64)); uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3); }
  g.computeVertexNormals(); const m = new Mesh(g, grass); m.position.set(0, 0, Z - c * 64); m.receiveShadow = true; world.add(m);
}
const put = new Matrix4(), rot = new Quaternion(), up = new Vector3(0, 1, 0);
function many(geo: BufferGeometry, mat: MeshStandardMaterial | MeshLambertMaterial, list: [number, number, number, number, number][]): InstancedMesh {
  const m = new InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, yaw, s], i) => m.setMatrixAt(i, put.compose(new Vector3(x, y, z), rot.setFromAxisAngle(up, yaw), new Vector3(s, s, s)))); m.position.z = Z; m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); world.add(m); return m;
}
const rust = new MeshStandardMaterial({ color: '#8b8f92', metalness: 0.9, roughness: 0.28 }), tie = new MeshStandardMaterial({ map: noise('#2a211a', '#5c4a38'), roughness: 0.8 }), gravel = new MeshStandardMaterial({ map: noise('#33363a', '#7b7a74', 128, 1), roughness: 0.9 });
{ const g = new BoxGeometry(2.6, 0.24, 320); const uv = g.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 160); const b = new Mesh(g, gravel); b.position.set(0, 0, Z - 90); b.receiveShadow = true; world.add(b); }
many(new BoxGeometry(1.5, 0.14, 0.2), tie, Array.from({ length: 400 }, (_, i) => [rnd() * 0.06, 0.15, 60 - i * 0.7, (rnd() - 0.5) * 0.05, 1]));
for (const s of [-1, 1]) { const r = new Mesh(new BoxGeometry(0.06, 0.12, 320), rust); r.position.set(s * 0.38, 0.28, Z - 90); r.castShadow = r.receiveShadow = true; world.add(r); }
engine.reflects(world);

// ели по кускам, чтобы работало отсечение
const bark = new MeshStandardMaterial({ map: noise('#1f1a16', '#5b4a3c', 128, 2), roughness: 0.95 }), fir = new MeshLambertMaterial({ color: '#25382c', flatShading: true });
const trunk = new CylinderGeometry(0.09, 0.27, 11, 9, 4).translate(0, 5.2, 0), crown = merge([0, 1, 2, 3].map((i) => new ConeGeometry(2.3 - i * 0.45, 3, 9, 1, true).translate(0, 4.6 + i * 1.9, 0)));
for (let c = 0; c < 3; c++) { const list: [number, number, number, number, number][] = []; for (let i = 0; i < 130; i++) { const x = (rnd() - 0.5) * 100, z = 32 - c * 64 - rnd() * 64; if (Math.abs(x) < 4.6) continue; list.push([x, hill(x, z), z, rnd() * 6, 0.8 + rnd() * 0.6]); } many(trunk, bark, list); many(crown, fir, list); }
function merge(gs: BufferGeometry[]): BufferGeometry { const p: number[] = [], n: number[] = []; for (const g of gs) { const q = g.toNonIndexed(); p.push(...q.attributes.position!.array); n.push(...q.attributes.normal!.array); } const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); o.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); return o; }

// вагон: стены с окнами, запечённый свет подделан вершинами карты 1×N
const car = new Group(); car.position.set(0, 0.34, Z + (view === 'car' ? 0 : 14)); world.add(car);
const wood = new MeshStandardMaterial({ map: noise('#4a2614', '#8a5430', 128, 1, 6), roughness: 0.42, lightMap: bake(), lightMapIntensity: 1 }), leather = new MeshStandardMaterial({ color: '#4b1f1a', roughness: 0.55 }), glass = new MeshStandardMaterial({ color: '#050708', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.32 });
wood.lightMap!.channel = 1;
const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new BoxGeometry(w, h, d); g.setAttribute('uv1', g.attributes.uv!.clone()); const m = new Mesh(g, wood); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; car.add(m); };
wall(2.4, 0.1, 8.6, 0, 1, 0); wall(2.4, 0.1, 8.6, 0, 3.45, 0);
for (const s of [-1, 1]) { wall(0.07, 0.9, 8.6, s * 1.18, 1.45, 0); wall(0.07, 0.75, 8.6, s * 1.18, 3.08, 0); for (let i = 0; i < 7; i++) wall(0.07, 0.85, 0.5, s * 1.18, 2.3, -4.05 + i * 1.35); const g = new Mesh(new PlaneGeometry(8.5, 0.85), glass); g.rotation.y = -s * Math.PI / 2; g.position.set(s * 1.17, 2.3, 0); car.add(g); wall(0.8, 2.4, 0.07, s * 0.8, 2.25, -4.28); wall(0.8, 2.4, 0.07, s * 0.8, 2.25, 4.28); }
for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const a = new Mesh(new BoxGeometry(0.72, 0.16, 0.5), leather), b = new Mesh(new BoxGeometry(0.72, 0.75, 0.12), leather); a.position.set(s * 0.74, 1.5, -3 + i * 1.9); b.position.set(s * 0.74, 1.85, -3.28 + i * 1.9); for (const m of [a, b]) { m.castShadow = m.receiveShadow = true; car.add(m); } }
const glow = engine.glow('car1'), bulb = new MeshStandardMaterial({ color: '#000', emissive: '#ffb765', emissiveIntensity: 7 });
for (const z of [-2.6, 0, 2.6]) { const b = new Mesh(new SphereGeometry(0.07, 14, 10), bulb); b.position.set(0, 3.2, z); car.add(b); engine.light({ kind: 'point', pos: new Vector3(0, 3.1, z), parent: car, color: 0xffb46a, intensity: 3.2, range: 6, flicker: 0.08, glow, baked: true }); }
glow.add(car);
const cabin: Room = { object: car, min: new Vector3(-1.22, 0.95, -4.32), max: new Vector3(1.22, 3.5, 4.32), sky: new Color('#7a5230'), ground: new Color('#3a2416'), power: 1.1, glow }; engine.room(cabin);
engine.reflects(car);
function bake(): DataTexture { const n = 32, d = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / (n - 1), y = j / (n - 1), e = Math.min(1, 6 * Math.min(x, 1 - x, y, 1 - y) + 0.45), l = (0.5 + 0.3 * Math.cos(x * Math.PI * 6)) * e; d.set([Math.sqrt(l * 0.9 / 4) * 255, Math.sqrt(0.03 / 4) * 255, 0, e * 255], (j * n + i) * 4); } const t = new DataTexture(d, n, n); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t; }

// тот, кто стоит
const cloth = new MeshStandardMaterial({ color: '#4c4f52', roughness: 0.9 }), man = new Group();
{ const b = new Mesh(new CapsuleGeometry(0.21, 0.95, 6, 14), cloth), h = new Mesh(new SphereGeometry(0.12, 16, 12), new MeshStandardMaterial({ color: '#b9b2a8', roughness: 0.7 })); b.position.y = 0.95; b.scale.z = 0.7; h.position.y = 1.72; h.scale.y = 1.25; man.add(b, h); for (const s of [-1, 1]) { const a = new Mesh(new CapsuleGeometry(0.05, 0.75, 4, 8), cloth); a.position.set(s * 0.26, 1.02, 0); man.add(a); } man.traverse((o) => { o.castShadow = o.receiveShadow = true; }); }
man.position.set(view === 'car' ? 0 : -0.3, view === 'car' ? 1.05 + 0.34 : 0.3, Z + (view === 'car' ? -3.4 : view === 'cab' ? -24 : -9)); world.add(man);

// рука с топором
const hand = new Group(), skin = new MeshStandardMaterial({ color: '#c08a6c', roughness: 0.6 }), haft = new MeshStandardMaterial({ map: noise('#6b4a2c', '#a87b4e'), roughness: 0.6 }), steel = new MeshStandardMaterial({ color: '#a9b0b5', metalness: 0.95, roughness: 0.32 });
{ const f = new Mesh(new CapsuleGeometry(0.045, 0.3, 6, 14), skin), h = new Mesh(new CylinderGeometry(0.016, 0.02, 0.55, 10), haft), b = new Mesh(new BoxGeometry(0.03, 0.11, 0.2), steel); f.position.set(0.05, -0.2, 0.1); f.rotation.x = 1.1; h.position.set(0, -0.02, -0.06); h.rotation.x = -0.35; b.position.set(0, 0.2, -0.17); hand.add(f, h, b); }
hand.position.set(0.24, -0.16, -0.52); hand.rotation.set(0.1, 0.25, -0.12); engine.reflects(hand); engine.hold(hand);

// купол-заглушка: тот же цвет дали и те же лучи, что у тумана
const dome = new Mesh(new SphereGeometry(200, 24, 12), new ShaderMaterial({ side: BackSide, fog: true, depthWrite: false, uniforms: fogUniforms(),
  vertexShader: '#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = projectionMatrix * mvPosition; gl_Position.z = gl_Position.w * 0.99999;\n#include <fog_vertex>\n}',
  fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nvoid main() { vec3 dir = normalize( vFogWorld - cameraPosition ); gl_FragColor = vec4( karpatyHaze( dir ) + karpatyBeams( dir, 90.0 ), 1.0 ); }' })); dome.frustumCulled = false; engine.scene.add(dome);

// свои огни: фонарь у плеча, прожектор паровоза, фонарь напарника
const torch: Light = { kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.03, -0.02, -1), parent: camera, color: 0xfff0d2, intensity: 70, range: 42, angle: 0.44, soft: 0.6, key: 1 };
const head: Light = { kind: 'spot', pos: new Vector3(0, 2.4, Z + (view === 'cab' ? -1 : 26)), dir: new Vector3(0, -0.05, -1), color: 0xffe2b0, intensity: view === 'cab' ? 500 : 0, range: 110, angle: 0.24, soft: 0.7, key: 2 };
const mate: Light = { kind: 'spot', pos: new Vector3(7, 1.5, Z - 12), dir: new Vector3(-0.8, -0.05, -0.5), color: 0xe8efff, intensity: view === 'car' ? 0 : 45, range: 30, angle: 0.36, soft: 0.6 };
if (view === 'cab') torch.intensity = 0;
if (view === 'car') torch.intensity = 12;
for (const l of [torch, head, mate]) engine.light(l);
engine.light({ kind: 'point', pos: new Vector3(2.2, 3.4, Z - 34), color: 0xff2a18, intensity: 14, range: 14 });

const AT: Record<string, number[]> = { forest: [0.9, 1.95, 2, -0.12, -0.08], far: [0.9, 1.95, 2, -0.12, -0.08], car: [0.12, 3.0, 3.3, 0.06, -0.1], cab: [0.5, 2.9, 1.5, 0.03, -0.07] }, a = AT[view]!;
engine.add({ update(_dt, e) {
  const t = e.time; camera.rotation.set(a[4]! + Math.sin(t * 1.1) * 0.004, a[3]! + Math.sin(t * 0.7) * 0.006, 0, 'YXZ'); camera.position.set(a[0]!, a[1]!, Z + a[2]! - (ride ? t * 14 : 0));
  if (ask.has('blink')) glow.level = Math.sin(t * 17) > 0.4 ? 0.15 : 1;
} });

const load = { gpu: 0, cpu: 0, hitch: 0, every: 10 };
if (ask.has('load')) {
  // Плёнка поверх кадра ничего не красит, но считает: цена растёт с числом точек, как у настоящей сцены.
  const u = { uN: { value: 0 } }, burn = new Mesh(new SphereGeometry(1, 8, 6), new ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: BackSide,
    vertexShader: 'void main() { gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); }',
    fragmentShader: 'uniform int uN; void main() { float a = gl_FragCoord.x; for ( int i = 0; i < uN; i ++ ) a = sin( a * 1.7 + gl_FragCoord.y ); gl_FragColor = vec4( 0.0, 0.0, 0.0, a > 2.0 ? 1.0 : 0.0 ); }' }));
  burn.frustumCulled = false; burn.renderOrder = 1e4; world.add(burn); let next = 0;
  const spin = (ms: number) => { for (const t = performance.now(); performance.now() - t < ms;); };
  engine.add({ update(_dt, e) { u.uN.value = load.gpu; burn.visible = load.gpu > 0; if (load.cpu) spin(load.cpu); if (load.hitch && e.time > next) { next = e.time + load.every; spin(load.hitch); } } });
}
(globalThis as Record<string, unknown>).karpaty = { engine, load };
await engine.start();
if (!ask.has('noenv')) { cabin.env = engine.capture(new Vector3(0, 2.6, car.position.z)); await engine.warm(); }
const say = document.getElementById('say')!, s = engine.stats;
if (!ask.has('still')) setInterval(() => { say.textContent = `${engine.quality}  ${s.dpr.toFixed(2)}x  ${s.frame.toFixed(1)} мс, скрипт ${s.js.toFixed(1)}, движок ${s.own.toFixed(2)}\nвызовов ${s.calls}, ${(s.tris / 1000).toFixed(0)} тыс. треугольников, шейдеров ${s.programs}`; }, 500);
if (ask.has('proof')) (globalThis as { karpaty?: Record<string, unknown> }).karpaty!.proof = await proof();
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 300);

/** Самопроверка: после прогрева шейдеров не прибавляется, что бы ни случилось; контекст возвращается; сдвиг начала не меняет картинку. */
async function proof(): Promise<Record<string, unknown>> {
  engine.stop();
  const r = engine.renderer, count = () => { engine.frame(1 / 60); return r.info.programs!.length; }, out: Record<string, unknown> = {}, start = count(), seen: Record<string, number> = {};
  const settle = () => { for (let i = 0; i < 9; i++) engine.frame(0.1); };
  for (const q of ['low', 'mid', 'high'] as const) { engine.quality = q; seen[q] = count(); }
  const keep = torch.intensity;
  torch.intensity = 0; settle(); seen['фонарь погас'] = count();
  torch.intensity = keep; head.intensity = 500; head.key = 3; settle(); seen['прожектор с тенью'] = count();
  glow.level = 0.1; settle(); seen['лампы мигнули'] = count();
  engine.unlight(mate); engine.fog = 1; shared.uFlash.value = 1; settle(); seen['туман, молния, без напарника'] = count();
  camera.position.z -= 5; settle(); seen['вышли'] = count();
  out['шейдеров после прогрева'] = start; out['потом'] = seen; out['выросло'] = Math.max(...Object.values(seen)) - start;
  shared.uFlash.value = 0; const px = () => { const gl = r.getContext(), b = new Uint8Array(4 * 64 * 64); engine.frame(0); gl.readPixels(gl.drawingBufferWidth / 2 - 32, gl.drawingBufferHeight / 2 - 32, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, b); let sum = 0; for (const v of b) sum += v; return sum / b.length; };
  const before = px(), lost = new Promise((f) => r.domElement.addEventListener('webglcontextlost', f, { once: true })), ext = r.getContext().getExtension('WEBGL_lose_context')!;
  ext.loseContext(); await lost; engine.frame(1 / 60); out['потеря замечена, кадр не упал'] = engine.lost;
  const back = new Promise((f) => r.domElement.addEventListener('webglcontextrestored', f, { once: true })); await new Promise((f) => setTimeout(f, 50)); ext.restoreContext(); await back;
  await engine.warm(); settle(); out['яркость до потери'] = +before.toFixed(2); out['после'] = +px().toFixed(2); out['шейдеров после возврата'] = r.info.programs!.length;
  out['видеопамять, МБ'] = +engine.stats.mb.toFixed(1); out['ошибка GL'] = r.getContext().getError();
  const t = performance.now(); for (let i = 0; i < 20000; i++) (engine as unknown as { place(dt: number): void }).place(1 / 60);
  out['движок на кадр, мс'] = +((performance.now() - t) / 20000).toFixed(4);
  void engine.start();
  return out;
}
