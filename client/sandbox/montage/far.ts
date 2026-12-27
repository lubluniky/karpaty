/** Живой далеко на путях, в лице мира: ?who=strilochnyk&s=140&d=34 (метров впереди) &anim=0&t=1&ch=1&off=0 (вбок от оси) &eye=2.67&fov=54&head=1 (прожектор) &red=1. */
import { Color, Vector3 } from 'three';
import { createEngine, type Light } from '../../src/engine/index.ts';
import { createMonster, initArt, model, preloadArt, updateArt } from '../../src/art/index.ts';
import { createBeacon } from '../../src/art/beacon.ts';
import { setMood } from '../../src/engine/mood/index.ts';
import { Weather } from '../../src/net/proto.gen.ts';
import { heightAt, railAt } from '../../src/world/data.ts';
import { buildWorld, readWorld } from '../../src/world/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), who = q.get('who') ?? 'strilochnyk';
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement, { quality: 'high' }), { camera } = engine, d = await readWorld(num('ch', 1));
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../../assets/', location.href).href, quality: engine.quality });
const here = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, there = { ...here }; railAt(d.rail, num('s', 140), here); railAt(d.rail, num('s', 140) + num('d', 34), there);
const world = buildWorld(d); engine.add(world); setMood(engine, `ch${num('ch', 1)}` as 'ch1', 1); if (num('ch', 1) === 4) { world.weather.snowy = true; world.weather.set(Weather.snow, num('snow', 0.5), 0); }
camera.fov = num('fov', 54); camera.near = 0.08; camera.updateProjectionMatrix(); camera.position.set(here.x, here.y + num('eye', 2.67), here.z); camera.lookAt(there.x, there.y + 1.5, there.z);
const head: Light = { kind: 'spot', pos: new Vector3(0, 0.1, -0.5), dir: new Vector3(0, -0.02, -1), parent: camera, color: 0xffdca8, intensity: num('head', 1) * 700, range: 120, angle: 0.26, soft: 0.7, key: 2 }; if (num('head', 1)) engine.light(head);
await preloadArt([who]); const m = await model(who), a = createMonster(who); a.root.position.set(there.x + Math.cos(there.yaw) * num('off', 0), num('off', 0) ? heightAt(d, there.x + Math.cos(there.yaw) * num('off', 0), there.z - Math.sin(there.yaw) * num('off', 0)) : there.y - 0.12, there.z - Math.sin(there.yaw) * num('off', 0)); a.root.rotation.y = there.yaw + Math.PI + num('yaw', 0); engine.world.add(a.root); await new Promise((r) => setTimeout(r, 60)); a.setState(num('anim', 0), 0);
const L = m?.info.light as { bone: string; offset: [number, number, number]; color: string } | undefined, bone = L && a.root.getObjectByName(L.bone);
if (L && bone && num('red', 1)) engine.light({ kind: 'point', pos: new Vector3(...L.offset), parent: bone, color: new Color(L.color).getHex(), intensity: 14 * num('red', 1), range: 12 });
if (L && bone && num('beacon', 1)) createBeacon(bone, L.offset, L.color, num('beacon', 3));
let left = num('t', 1), n = 0; engine.add({ update(dt) { const s = q.has('live') ? dt : Math.min(left, 1 / 30); left -= s; a.update(s, 0); updateArt(dt, camera); if (++n === 40) document.documentElement.dataset.ready = '1'; } });
await engine.start();
