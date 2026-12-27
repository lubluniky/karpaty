/** Песочница земли от первого лица, с плёнкой и настроением главы, как в игре (&film=0 — без них). ?ch=1 (0 — заглушка) &at=точка | s:120 | x,z &off=м вбок &yaw= &pitch= (градусы) &eye=1.62 &up= &day=1 &torch=0 &head=1 &wire=1 &weather=rain &fog=0.01. WASD и мышь. */
import { type Mesh, type MeshStandardMaterial, Vector3 } from 'three';
import { createEngine, shared, type Light } from '../src/engine/index.ts';
import { setMood } from '../src/engine/mood/index.ts';
import { createPost } from '../src/engine/post/index.ts';
import { Weather } from '../src/net/proto.gen.ts';
import { fakeWorld, heightAt, railAt, type WorldData } from '../src/world/data.ts';
import { buildWorld, readWorld } from '../src/world/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), day = num('day', 0) > 0;
const canvas = document.getElementById('view') as HTMLCanvasElement, engine = createEngine(canvas, { quality: 'high' }), { camera } = engine;
const d: WorldData = num('ch', 1) ? await readWorld(num('ch', 1)) : fakeWorld(), at = q.get('at') ?? 'start', pose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
if (at.startsWith('s:')) railAt(d.rail, Number(at.slice(2)), pose); else if (at.includes(',')) { pose.x = Number(at.split(',')[0]); pose.z = Number(at.split(',')[1]); } else Object.assign(pose, d.points[at] ?? d.points.start);
const pos = new Vector3(pose.x + Math.cos(pose.yaw) * num('off', 0), 0, pose.z - Math.sin(pose.yaw) * num('off', 0));
let yaw = pose.yaw + num('yaw', 0) / 57.2958, pitch = num('pitch', -8) / 57.2958; const eye = num('eye', 1.62);
const t0 = performance.now(), world = buildWorld(d), built = performance.now() - t0;
const torch: Light = { kind: 'spot', pos: new Vector3(-0.22, -0.2, -0.1), dir: new Vector3(0.03, -0.01, -1), parent: camera, color: 0xffedd0, intensity: num('torch', day ? 0 : 1) * 45, range: 42, angle: 0.42, soft: 0.65, key: 1 };
const head: Light = { kind: 'spot', pos: new Vector3(0, 1, -1), dir: new Vector3(0, -0.04, -1), parent: camera, color: 0xffdca8, intensity: num('head', 0) * 700, range: 120, angle: 0.26, soft: 0.7, key: num('head', 0) ? 2 : 0 };
engine.light(torch); engine.light(head); camera.fov = num('fov', 70); camera.near = 0.08; camera.updateProjectionMatrix();
if (num('film', 1) && !day) { engine.post = createPost({ air: world.air }); setMood(engine, `ch${num('ch', 1) || 1}` as 'ch1', 1); }
if (day) { const m = engine.mood; m.sky.set('#cfd8de'); m.ground.set('#6d6a5c'); m.ambient = 2.2; m.moonPower = 2; m.fogLow = m.fogAll = 0.002; shared.uFogLow.value.set('#8b979c'); shared.uFogHigh.value.set('#aab6bd'); }
if (num('fog', -1) >= 0) engine.mood.fogLow = engine.mood.fogAll = num('fog', 0);
world.weather.set((Weather as unknown as Record<string, Weather>)[q.get('weather') ?? 'clear'] ?? Weather.clear, 1, 0);
const keys = new Set<string>(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => { if (e.buttons) { yaw -= e.movementX * 0.004; pitch -= e.movementY * 0.004; } });
let frames = 0;
/** yaw героя: 0 смотрит на +Z, камера three — на −Z. */
const aim = () => { camera.position.copy(pos); camera.rotation.set(pitch, yaw + Math.PI, 0, 'YXZ'); };
engine.add({ update(dt) {
  const v = (keys.has('ShiftLeft') ? 30 : 4) * dt, f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), s = Number(keys.has('KeyA')) - Number(keys.has('KeyD'));
  pos.x += (Math.sin(yaw) * f + Math.cos(yaw) * s) * v; pos.z += (Math.cos(yaw) * f - Math.sin(yaw) * s) * v; pos.y = heightAt(d, pos.x, pos.z) + eye + num('up', 0); aim();
  if (++frames === 8) document.documentElement.dataset.ready = '1';
} });
engine.add(world);
/** Цена кадра: полёт вдоль всего пути, мс на update всего мира. */
const bench = (n = 3000) => { const a: number[] = []; for (let i = 0; i < n; i++) { railAt(d.rail, i % world.length, pose); pos.set(pose.x, pose.y + 2, pose.z); yaw = pose.yaw; aim(); const t = performance.now(); world.update(0.016, engine); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { avg: a.reduce((x, y) => x + y, 0) / n, p99: a[(n * 0.99) | 0], max: a[n - 1], built }; };
(globalThis as { karpaty?: object }).karpaty = { engine, world, d, bench };
await engine.start();
if (q.has('wire')) engine.world.traverse((o) => { if ((o as Mesh).isMesh) ((o as Mesh).material as MeshStandardMaterial).wireframe = true; });
