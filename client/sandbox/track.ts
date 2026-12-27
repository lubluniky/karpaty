/**
 * Песочница пути. ?view=stand|cab|side|rail|joint|water, ?s= место, ?x= ?up= ?yaw= ?pitch= (градусы) правят взгляд,
 * ?torch= ?head= ?moon= ?red= сила света, ?ride=14 — едем, м/с, ?ch=1 — настоящий мир, иначе заглушка, ?day=1.
 */
import { BackSide, ConeGeometry, CylinderGeometry, InstancedMesh, type InstancedBufferGeometry, Matrix4, Mesh, MeshLambertMaterial, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { createEngine, fogUniforms, type Light } from '../src/engine/index.ts';
import { fakeWorld, heightAt, parseWorld, railAt, type WorldData } from '../src/world/data.ts';
import { createTerrain } from '../src/world/terrain.ts';
import { createTrack } from '../src/world/track/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), view = q.get('view') ?? 'stand', day = q.has('day');
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { camera, world } = engine;
async function real(ch: number): Promise<WorldData> { const [j, b] = await Promise.all([fetch(`/assets/world/ch${ch}.json`).then((r) => r.json()), fetch(`/assets/world/ch${ch}.bin`).then((r) => r.arrayBuffer())]); return parseWorld(j, b); }
const d = q.has('ch') ? await real(num('ch', 1)) : fakeWorld(), S0 = num('s', 60);
// ?add=switch:12,semaphore:30 — поставить устройство в стольких метрах впереди, ?set=1 — перевести все
for (const a of (q.get('add') ?? '').split(',').filter(Boolean)) { const [k, u] = a.split(':') as [string, string], p = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, s = S0 + Number(u); railAt(d.rail, s, p); d.points[`${k}9`] = { x: p.x + Math.cos(p.yaw) * num('side', -1), z: p.z - Math.sin(p.yaw) * num('side', -1), yaw: p.yaw, r: num('r', 6), s }; }
const track = createTrack(d); if (q.has('set')) for (const k of Object.keys(d.points)) { track.setSwitch(k, num('set', 1) || 1); track.setSignal(k, true); }
if (day) { engine.mood.ambient = 1.6; engine.mood.moonPower = 2.4; engine.mood.fogAll = engine.mood.fogLow = 0.002; }
engine.add(createTerrain(d)); engine.add(track);

// стволы-заглушки: без них не видно глубины
{
  const ids: number[] = []; for (let i = 0; i < d.count; i++) if (/spruce/.test(d.types[d.type[i]!]!) && Math.abs(d.x[i]!) < 45) ids.push(i);
  const m = new Matrix4(), bark = new MeshLambertMaterial({ color: '#4a4038' }), leaf = new MeshLambertMaterial({ color: '#26352b' }), trunk = new CylinderGeometry(0.1, 0.3, 20, 9, 1, true).translate(0, 10, 0), crown = new ConeGeometry(2.4, 13, 9, 1, true).translate(0, 15, 0);
  for (const [g, mt] of [[trunk, bark], [crown, leaf]] as const) { const t = new InstancedMesh(g, mt, ids.length); ids.forEach((i, k) => t.setMatrixAt(k, m.makeScale(d.scale[i]!, d.scale[i]!, d.scale[i]!).setPosition(d.x[i]!, d.y[i]!, d.z[i]!))); t.castShadow = t.receiveShadow = true; t.computeBoundingSphere(); world.add(t); }
}
const dome = new Mesh(new SphereGeometry(200, 24, 12), new ShaderMaterial({ side: BackSide, fog: true, depthWrite: false, uniforms: fogUniforms(),
  vertexShader: '#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = projectionMatrix * mvPosition; gl_Position.z = gl_Position.w * 0.99999;\n#include <fog_vertex>\n}',
  fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nvoid main() { vec3 dir = normalize( vFogWorld - cameraPosition ); gl_FragColor = vec4( karpatyHaze( dir ) + karpatyBeams( dir, 90.0 ), 1.0 ); }' })); dome.frustumCulled = false; engine.scene.add(dome);

/** вбок, над рельсом, поворот от хода, наклон, фонарь, прожектор */
const V: Record<string, [number, number, number, number, number, number]> = {
  stand: [0.1, 1.73, 0, -13, 70, 0], cab: [-0.62, 2.67, 0, -8, 0, 900], side: [4.2, 0.9, -62, -5, 55, 0], rail: [0.72, 0.32, -28, -24, 40, 0], joint: [0.85, 0.3, -75, -28, 30, 0], moon: [0.3, 1.73, 0, -10, 0, 0], switch: [0.2, 1.73, 0, -22, 90, 0], sign: [0.6, 1.73, 8, 12, 60, 0],
};
const v = V[view] ?? V.stand!, pose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, at = pose, lamp = { ...pose }, dir = new Vector3();
const torch: Light = { kind: 'spot', pos: new Vector3(0.24, -0.2, -0.1), dir: new Vector3(-0.02, -0.03, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', v[4]), range: 42, angle: 0.44, soft: 0.6, key: 1 };
const head: Light = { kind: 'spot', pos: new Vector3(), dir: new Vector3(0, -0.055, 1), color: 0xffe2b0, intensity: num('head', v[5]), range: 120, angle: 0.26, soft: 0.7, key: 2 };
const red: Light = { kind: 'point', pos: new Vector3(), color: 0xff2a18, intensity: num('red', 0), range: 26 };
for (const l of [torch, head, red]) if (l.intensity > 0) engine.light(l);
if (q.has('moon')) engine.mood.moonPower = num('moon', 0.3);
let s = S0;
engine.add({ update(dt) {
  s += num('ride', 0) * dt; railAt(d.rail, s, at);
  const x = num('x', v[0]), yaw = at.yaw + num('yaw', v[2]) / 57.2958, pitch = (num('pitch', v[3])) / 57.2958;
  camera.position.set(at.x + Math.cos(at.yaw) * x, at.y + num('up', v[1]), at.z - Math.sin(at.yaw) * x);
  camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw + Math.PI, 0);
  railAt(d.rail, s + 5.6, lamp); head.pos.set(lamp.x, lamp.y + 2.75, lamp.z); head.dir!.copy(dir.set(Math.sin(at.yaw), -0.055, Math.cos(at.yaw)).normalize());
  railAt(d.rail, S0 + num('redat', 46), lamp); red.pos.set(lamp.x + 0.3, lamp.y + 1.1, lamp.z);
} });
Object.assign(globalThis, { karpaty: { engine, d, track, heightAt, get parts() { return `${track.stats.calls}/${track.stats.tris} ` + track.root.children.filter((m) => m.visible).map((m) => { const q = m as InstancedMesh, g = q.geometry as InstancedBufferGeometry, n = q.isInstancedMesh ? q.count : g.instanceCount; return `${m.name.slice(6)} ${n}×${g.index!.count / 3}`; }).join(', '); } } });
await engine.start();
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 400);
