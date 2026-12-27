/**
 * Песочница мест: настоящий мир и data/biomes, рубка с принятого кадра K1. ?ch=90 (проба: лес, тоннель, перевал) &view=cab|track|air &s= место, м &off= вбок &up= над рельсом &yaw= &pitch= градусы
 * &ride=14 едем, м/с &torch=0 &head=0 &weather=rain|snow|storm|clear &day=1 &fov=. karpaty.go(s) переставляет, karpaty.ride(с, по, v) проезжает и меряет.
 */
import { Color, DataTexture, Group, Vector3, Vector4, Matrix4 } from 'three';
import { createEngine, shared, type Light } from '../src/engine/index.ts';
import { createPost } from '../src/engine/post/index.ts';
import { Weather } from '../src/net/proto.gen.ts';
import { railAt } from '../src/world/data.ts';
import { loadWorld } from '../src/world/index.ts';
import { FRONT, PANES, createCab } from './k1/cab.ts';
import { loaded } from './k1/mats.ts';
import { createNose } from './k1/world.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), view = q.get('view') ?? 'track', inCab = view === 'cab', phone = innerWidth / innerHeight > 1.8;
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement, { quality: 'high' }), { camera } = engine, world = await loadWorld(num('ch', 90)), RAD = Math.PI / 180;
const post = createPost({ air: world.air }); engine.post = post; camera.fov = num('fov', phone ? 54 : 70); camera.near = 0.06; camera.updateProjectionMatrix();
world.weather.set((Weather as unknown as Record<string, Weather>)[q.get('weather') ?? 'rain'] ?? Weather.rain, num('power', 0.6), 0);
engine.add(world);

// Рубка из кадра K1 смотрит на −Z, поэтому стоит спиной к ходу yaw + π, как камера.
const loco = new Group(), grey = new DataTexture(new Uint8Array([28, 32, 36, 255]), 1, 1); grey.needsUpdate = true; loco.name = 'loco'; engine.world.add(loco);
let tick: ((t: number) => void) | null = null;
if (view !== 'air' && num('loco', 1)) { const cab = createCab(grey), nose = createNose(grey); await loaded(); loco.add(cab.root, nose); tick = (t) => cab.tick(t); }
engine.room({ object: loco, min: new Vector3(-1.08, 1.02, FRONT), max: new Vector3(1.08, 3.42, 1.4), sky: new Color('#1c1712'), ground: new Color('#2a150a'), power: 0.5 });
if (inCab) post.glass = { inverse: new Matrix4(), z: FRONT, panes: PANES, rain: 1, wipe: new Vector4(-0.56, 2.62, 0.3, 0.17) };

const pose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, eye = { ...pose }, dir = new Vector3(), NOSE = 4.4;
const head: Light = { kind: 'spot', pos: new Vector3(0, 1.95, -NOSE), dir: new Vector3(-0.004, -0.045, -1), parent: loco, color: 0xffe0b0, intensity: num('head', 1) * 780, range: 120, angle: 0.4, soft: 0.75, key: 2 };
const torch: Light = { kind: 'spot', pos: new Vector3(0.22, -0.2, -0.1), dir: new Vector3(-0.02, -0.03, -1), parent: camera, color: 0xffedd0, intensity: num('torch', inCab ? 0 : 1) * 60, range: 42, angle: 0.42, soft: 0.65, key: 1 };
const fire: Light = { kind: 'point', pos: new Vector3(-0.4, 1.5, -0.2), parent: loco, color: 0xff6a24, intensity: 5, range: 4.6, flicker: 0.3 };
if (head.intensity > 0 && view !== 'air') engine.light(head); if (torch.intensity > 0) engine.light(torch); if (view !== 'air') engine.light(fire);

let s = num('s', 120), v = num('ride', 0), frames = 0, lead = num('lead', inCab ? 0 : 24);
const put = () => {
  railAt(world.data.rail, s + lead, pose); loco.position.set(pose.x, pose.y, pose.z); loco.rotation.set(Math.atan(pose.grade), pose.yaw + Math.PI, 0, 'YXZ');
  if (inCab) { camera.position.set(num('x', -0.62), num('up', 2.67), num('z', 0)); camera.rotation.set(num('pitch', phone ? -6.9 : -5.4) * RAD, num('yaw', -4.9) * RAD, 0, 'YXZ'); if (camera.parent !== loco) loco.add(camera); return; }
  railAt(world.data.rail, s, eye); const o = num('off', 1.5); dir.set(eye.x + Math.cos(eye.yaw) * o, 0, eye.z - Math.sin(eye.yaw) * o); const y = Math.max(world.floor(dir.x, dir.z, eye.y - 0.5), eye.y - 0.95);
  camera.position.set(dir.x, y + num('up', 1.65), dir.z); camera.rotation.set(num('pitch', -4) * RAD, eye.yaw + Math.PI + num('yaw', 0) * RAD, 0, 'YXZ');
};
engine.add({ update(dt) { s += v * dt; put(); tick?.(engine.time); if (++frames === 90) document.documentElement.dataset.ready = '1'; } });
if (num('day', 0)) { const e = engine.mood; setInterval(() => { e.ambient = 3; e.moonPower = 3; e.fogLow = e.fogAll = 0.001; shared.uFogLow.value.set('#8b979c'); }, 0); }

/** Проехать: сколько стоил update мира, сколько шейдеров стало, какой был скачок света. */
const ride = (from: number, to: number, step = 0.25) => { const t: number[] = [], p0 = engine.stats.programs; let jump = 0, last = -1; for (s = from; s < to; s += step) { put(); const a = performance.now(); engine.frame(0.016); t.push(performance.now() - a); const e = engine.mood.exposure * engine.mood.ambient; if (last >= 0) jump = Math.max(jump, Math.abs(e - last) / last); last = e; } t.sort((a, b) => a - b); return { from, to, frames: t.length, avg: +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2), p99: +t[(t.length * 0.99) | 0]!.toFixed(2), programs: [p0, engine.stats.programs], jump: +jump.toFixed(4), calls: engine.stats.calls, tris: engine.stats.tris }; };
Object.assign(globalThis, { karpaty: { engine, world, shared, ride, go: (x: number) => { s = x; }, tunnel: () => ({ meshes: world.biome?.meshes.length, tris: world.biome?.meshes.reduce((n, m) => n + m.geometry.index!.count / 3, 0), shelter: world.biome?.shelter, sound: world.biome?.sound }) } });
await engine.start();
