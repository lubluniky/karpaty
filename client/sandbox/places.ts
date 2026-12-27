/**
 * Песочница построек. ?id=platform &eye=x,y,z &look=x,y,z (местные метры) &torch=0 &lamp=0 &day=1 &fly=0. WASD и мышь.
 * &ch=5 — другая глава. &street=2.5 — улица в карте света как в игре (в песочнице по умолчанию 1).
 * Место стоит там же, где в главе 1; нет его в ch1.json — на метре &s=1503 или у точки с тем же именем.
 */
import { Matrix4, Vector3 } from 'three';
import { createEngine } from '../src/engine/index.ts';
import { setMood } from '../src/engine/mood/index.ts';
import { shared } from '../src/engine/shared.ts';
import type { Light } from '../src/engine/types.ts';
import type { PlaceRef, RailPose } from '../src/world/data.ts';
import { loadWorld } from '../src/world/index.ts';
import { createPlaces } from '../src/world/places/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), vec = (k: string, d: number[]) => new Vector3(...((q.get(k)?.split(',').map(Number) ?? d) as [number, number, number]));
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { camera, world } = engine, day = num('day', 0) > 0, id = q.get('id') ?? 'platform';
const ch = num('ch', 1); setMood(engine, `ch${ch as 1 | 2 | 3 | 4 | 5}`);
if (day) { Object.assign(engine.mood, { ambient: 2.2, moonPower: 2, fogLow: 0.002, fogAll: 0.001, exposure: 1.6 }); engine.mood.sky.set('#8296ad'); engine.mood.ground.set('#3a4149'); shared.uFogLow.value.set('#8a959c'); shared.uFogHigh.value.set('#a4b0b8'); }
shared.uBake.value.set(num('lamp', 1), num('street', 1), 1);

const land = await loadWorld(ch), extra: PlaceRef[] = [], pose: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
let at = land.data.places.find((r) => r.id === id);
if (!at) { const p = land.point(id) ?? land.point('forest') ?? land.point('terminal')!, along = num('s', p.s ?? 0); if (along) { land.railAt(along, pose); at = { id, ...pose }; } else at = { id, x: p.x, y: land.height(p.x, p.z), z: p.z, yaw: p.yaw }; extra.push(at); }
const turn = new Matrix4().makeRotationY(at.yaw).setPosition(at.x, at.y, at.z);
const eye = vec('eye', [-1.6, 1.9, 6.6]).applyMatrix4(turn), look = vec('look', [3.4, 1.6, -0.6]).applyMatrix4(turn);
camera.position.copy(eye); camera.rotation.order = 'YXZ'; camera.lookAt(look);
engine.add(land); if (extra.length) engine.add(createPlaces(extra, '/assets/'));
const torch: Light = { kind: 'spot', pos: new Vector3(0.22, -0.25, 0), dir: new Vector3(-0.02, 0.02, -1).normalize(), parent: camera, color: 0xffe2b8, intensity: num('torch', 1) * 45, range: 32, angle: 0.46, soft: 0.7, key: 1 };
if (num('torch', 1)) engine.light(torch);
const keys = new Set<string>(); addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => { if (e.buttons) { camera.rotation.y -= e.movementX * 0.004; camera.rotation.x = Math.max(-1.4, Math.min(1.4, camera.rotation.x - e.movementY * 0.004)); } });
engine.add({ update(dt) {
  const f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), s = Number(keys.has('KeyD')) - Number(keys.has('KeyA')), a = camera.rotation.y, v = 3.2 * dt;
  camera.position.x += (-Math.sin(a) * f + Math.cos(a) * s) * v; camera.position.z += (-Math.cos(a) * f - Math.sin(a) * s) * v;
} });
(globalThis as Record<string, unknown>).karpaty = { engine, land };
await engine.start();
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 400);
