/** Песочница земли от первого лица. ?ch=1 (0 — заглушка) &at=точка | s:120 | x,z &off=м вбок &yaw= &pitch= (градусы) &eye=1.62 &up= &day=1 &torch=0 &head=1 &trees=0 &wire=1. WASD и мышь. */
import { BoxGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, FogExp2, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Quaternion, Scene, SpotLight, Vector3, WebGLRenderer } from 'three';
import type { Engine } from '../src/engine/types.ts';
import { shared } from '../src/engine/shared.ts';
import { fakeWorld, heightAt, railAt, type WorldData } from '../src/world/data.ts';
import { createTerrain } from '../src/world/terrain.ts';
import { createTrack } from '../src/world/track.ts';
import { readWorld } from '../src/world/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), day = num('day', 0) > 0;
const canvas = document.getElementById('view') as HTMLCanvasElement, renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.15; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight, false);
const scene = new Scene(), camera = new PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 900), sky = day ? '#9aa8ad' : '#0d1318';
scene.background = new Color(sky); scene.fog = new FogExp2(sky, day ? 0.003 : num('fog', 0.022));
scene.add(new HemisphereLight(day ? '#dfe6ea' : '#6d8496', day ? '#5a5046' : '#16181a', day ? 1.6 : 0.28));
const moon = new DirectionalLight(day ? '#fff0d8' : '#9db4c8', day ? 2.4 : 0.32); moon.position.set(-0.5, 0.7, 0.4); scene.add(moon);

const d: WorldData = num('ch', 1) ? await readWorld(num('ch', 1)) : fakeWorld(), at = q.get('at') ?? 'start', pose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
if (at.startsWith('s:')) railAt(d.rail, Number(at.slice(2)), pose); else if (at.includes(',')) { pose.x = Number(at.split(',')[0]); pose.z = Number(at.split(',')[1]); } else Object.assign(pose, d.points[at] ?? d.points.start);
const pos = new Vector3(pose.x + Math.cos(pose.yaw) * num('off', 0), 0, pose.z - Math.sin(pose.yaw) * num('off', 0)), look = new Vector3();
let yaw = pose.yaw + num('yaw', 0) / 57.2958, pitch = num('pitch', -8) / 57.2958; const eye = num('eye', 1.62);
const torch = new SpotLight('#ffe9c8', num('torch', 1) * 90, 45, 0.42, 0.75, 1.6); torch.castShadow = true; torch.shadow.mapSize.set(1024, 1024); torch.shadow.camera.near = 0.3; torch.shadow.bias = -0.002; scene.add(torch, torch.target);
const head = new SpotLight('#ffdca8', num('head', 0) * 900, 160, 0.3, 0.6, 1.5); scene.add(head, head.target);
const engine = { renderer, scene, camera, quality: 'high', time: 0, night: 1, fog: 0, focus: pos, add() {}, remove() {}, light() {}, unlight() {}, stats: { frame: 0, js: 0, calls: 0, tris: 0, dpr: devicePixelRatio } } as unknown as Engine;
const t0 = performance.now(), land = createTerrain(d), t1 = performance.now(), track = createTrack(d); await Promise.all([land.init!(engine), track.init!(engine)]);
if (q.has('wire')) land.material.wireframe = track.material.wireframe = true;
if (num('trees', 1)) blocks(d);
function blocks(d: WorldData) {
  const m4 = new Matrix4(), rot = new Quaternion(), Y = new Vector3(0, 1, 0), p = new Vector3(), sc = new Vector3(), trunk = (r: number, h: number) => new CylinderGeometry(r * 0.35, r, h, 8, 1, true).translate(0, h / 2, 0);
  const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z).translate(0, y / 2, 0), pick: Record<string, [object, string]> = {
    spruce: [trunk(0.26, 22), '#4a4038'], deadwood: [trunk(0.14, 7), '#6a6056'], stump: [trunk(0.3, 0.5), '#5b4a3a'], fallen: [new CylinderGeometry(0.14, 0.3, 16, 8).rotateX(Math.PI / 2).translate(0, 0.3, 0), '#4a4038'], log: [new CylinderGeometry(0.2, 0.24, 5, 8).rotateX(Math.PI / 2).translate(0, 0.2, 0), '#5b4a3a'],
    rock: [new IcosahedronGeometry(0.9, 1).scale(1, 0.7, 1), '#5a5f60'], crate: [box(0.8, 0.6, 0.6), '#6a563c'], suitcase: [box(0.6, 0.35, 0.2), '#5a3524'], logpile: [box(2.4, 1, 1.2), '#5b4630'], fern: [new ConeGeometry(0.5, 0.5, 7).translate(0, 0.25, 0), '#33422c'], pole: [trunk(0.13, 8), '#4a4038'] };
  d.types.forEach((name, t) => {
    let n = 0; for (let i = 0; i < d.count; i++) if (d.type[i] === t) n++; if (!n) return; const [g, c] = pick[name] ?? [box(0.6, 0.6, 0.6), '#7a3030'];
    const m = new InstancedMesh(g as BoxGeometry, new MeshLambertMaterial({ color: c as string }), n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    for (let i = 0, k = 0; i < d.count; i++) if (d.type[i] === t) m.setMatrixAt(k++, m4.compose(p.set(d.x[i]!, d.y[i]!, d.z[i]!), rot.setFromAxisAngle(Y, d.yaw[i]!), sc.setScalar(d.scale[i]!))); scene.add(m);
  });
}
const keys = new Set<string>(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => { if (e.buttons) { yaw -= e.movementX * 0.004; pitch -= e.movementY * 0.004; } });
let last = performance.now(), frames = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; engine.time += dt; shared.uTime.value = engine.time;
  const v = (keys.has('ShiftLeft') ? 30 : 4) * dt, f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), s = Number(keys.has('KeyA')) - Number(keys.has('KeyD'));
  pos.x += (Math.sin(yaw) * f + Math.cos(yaw) * s) * v; pos.z += (Math.cos(yaw) * f - Math.sin(yaw) * s) * v; pos.y = heightAt(d, pos.x, pos.z) + eye + num('up', 0);
  camera.position.copy(pos); look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); camera.lookAt(look.add(pos));
  torch.position.set(pos.x - Math.cos(yaw) * 0.25, pos.y - 0.25, pos.z + Math.sin(yaw) * 0.25); torch.target.position.copy(look); head.position.set(pos.x, pos.y + 1, pos.z); head.target.position.copy(pos).lerp(look, 40); head.target.position.y = pos.y - 1.5;
  const t = performance.now(); land.update(dt, engine); track.update(dt, engine); const js = performance.now() - t; renderer.render(scene, camera);
  Object.assign(engine.stats, { js, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, land: land.tris });
  if (++frames === 3) document.documentElement.dataset.ready = '1'; requestAnimationFrame(frame);
}
/** Цена кадра: полёт вдоль всего пути, мс на update земли и рельсов. */
const bench = (n = 3000) => { const a: number[] = []; for (let i = 0; i < n; i++) { railAt(d.rail, i, pose); camera.position.set(pose.x, pose.y + 2, pose.z); camera.lookAt(pose.x + Math.sin(pose.yaw), pose.y + 2, pose.z + Math.cos(pose.yaw)); const t = performance.now(); land.update(0.016, engine); track.update(0.016, engine); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { avg: a.reduce((x, y) => x + y, 0) / n, p99: a[(n * 0.99) | 0], max: a[n - 1], terrainBuild: t1 - t0, maxTris: land.tris }; };
(globalThis as { karpaty?: object }).karpaty = { engine, d, bench }; requestAnimationFrame(frame);
