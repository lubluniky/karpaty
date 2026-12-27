/**
 * Песочница построек. ?id=platform &eye=x,y,z &look=x,y,z (местные метры) &torch=0 &lamp=0 &day=1 &fly=0. WASD и мышь.
 * Место стоит там же, где в главе 1; нет его в ch1.json — у точки с тем же именем.
 */
import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from 'three';
import { createEngine } from '../src/engine/index.ts';
import { shared } from '../src/engine/shared.ts';
import type { Light } from '../src/engine/types.ts';
import type { PlaceRef, RailPose } from '../src/world/data.ts';
import { loadWorld } from '../src/world/index.ts';
import { createPlaces } from '../src/world/places/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), vec = (k: string, d: number[]) => new Vector3(...((q.get(k)?.split(',').map(Number) ?? d) as [number, number, number]));
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { camera, world } = engine, day = num('day', 0) > 0, id = q.get('id') ?? 'platform';
// Настроение «лес» из engine/mood.
Object.assign(engine.mood, { ambient: day ? 2.2 : 0.62, moonPower: day ? 2 : 0.55, fogLow: day ? 0.002 : 0.03, fogAll: day ? 0.001 : 0.006, fogHeight: 2.2, beams: 0.0022, exposure: day ? 1.6 : 1.15 });
engine.mood.sky.set('#8296ad'); engine.mood.ground.set('#3a4149'); engine.mood.moon.set('#9fb6d6'); shared.uFogLow.value.set(day ? '#8a959c' : '#1d2731'); shared.uFogHigh.value.set(day ? '#a4b0b8' : '#0b1016');
shared.uBake.value.set(num('lamp', 1), 1, 1);

const land = await loadWorld(1), refs: PlaceRef[] = [...((land.data as { places?: PlaceRef[] }).places ?? [])], pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
if (!refs.some((r) => r.id === id)) { const p = land.point(id) ?? land.point('forest')!; if (id === 'platform') { land.railAt(155, pose); refs.push({ id, ...pose }); } else refs.push({ id, x: p.x, y: land.height(p.x, p.z), z: p.z, yaw: p.yaw }); }
const at = refs.find((r) => r.id === id)!, turn = new Matrix4().makeRotationY(at.yaw).setPosition(at.x, at.y, at.z);
const eye = vec('eye', [-1.6, 1.9, 6.6]).applyMatrix4(turn), look = vec('look', [3.4, 1.6, -0.6]).applyMatrix4(turn);
camera.position.copy(eye); camera.rotation.order = 'YXZ'; camera.lookAt(look);
// Стволы вместо леса: пока только для масштаба.
{ const d = land.data, m = new Matrix4(), n: number[] = []; for (let i = 0; i < d.count; i++) if (/spruce|dead/.test(d.types[d.type[i]!]!) && Math.hypot(d.x[i]! - at.x, d.z[i]! - at.z) < 70) n.push(i); const t = new InstancedMesh(new CylinderGeometry(0.1, 0.24, 18, 7).translate(0, 9, 0), new MeshLambertMaterial({ color: new Color('#3d362f') }), n.length); n.forEach((i, k) => t.setMatrixAt(k, m.makeTranslation(d.x[i]!, d.y[i]! - 0.2, d.z[i]!))); world.add(t); }

engine.add(land); const places = createPlaces(refs, '/assets/'); engine.add(places);
const torch: Light = { kind: 'spot', pos: new Vector3(0.22, -0.25, 0), dir: new Vector3(-0.02, 0.02, -1).normalize(), parent: camera, color: 0xffe2b8, intensity: num('torch', 1) * 45, range: 32, angle: 0.46, soft: 0.7, key: 1 };
if (num('torch', 1)) engine.light(torch);
const keys = new Set<string>(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => { if (e.buttons) { camera.rotation.y -= e.movementX * 0.004; camera.rotation.x = Math.max(-1.4, Math.min(1.4, camera.rotation.x - e.movementY * 0.004)); } });
engine.add({ update(dt) {
  const f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), s = Number(keys.has('KeyD')) - Number(keys.has('KeyA')), a = camera.rotation.y, v = 3.2 * dt;
  camera.position.x += (-Math.sin(a) * f + Math.cos(a) * s) * v; camera.position.z += (-Math.cos(a) * f - Math.sin(a) * s) * v;
} });
(globalThis as Record<string, unknown>).karpaty = { engine, places, land };
await engine.start(); await places.near;
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 400);
