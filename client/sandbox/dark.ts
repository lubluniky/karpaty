/** Образец для экрана яркости: настоящий безбилетник стоит в нашем лесу, снято той же плёнкой, что и игра. Кадр уходит в assets/ui/dark.webp.
 *  ?s=метр пути &off=м вбок &yaw= &far=до фигуры, м &side=м &turn= &lean=наклон &back=сила света за спиной &fog= &anim=20 &t=секунда позы */
import { Vector3 } from 'three';
import { createEngine, type Light } from '../src/engine/index.ts';
import { setMood } from '../src/engine/mood/index.ts';
import { createPost } from '../src/engine/post/index.ts';
import { createMonster, initArt, preloadArt } from '../src/art/index.ts';
import { Anim } from '../src/net/proto.gen.ts';
import { heightAt, railAt } from '../src/world/data.ts';
import { buildWorld, readWorld } from '../src/world/index.ts';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d), engine = createEngine(document.getElementById('view') as HTMLCanvasElement, { quality: 'high' }), { camera } = engine;
initArt({ renderer: engine.renderer, scene: engine.scene, base: '../assets/', quality: 'high' }); await preloadArt(['faceless']);
const d = await readWorld(1), world = buildWorld(d), p = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; railAt(d.rail, num('s', 60), p);
const x = p.x + Math.cos(p.yaw) * num('off', 9), z = p.z - Math.sin(p.yaw) * num('off', 9), yaw = p.yaw + num('yaw', 90) / 57.2958, far = num('far', 11), fx = x + Math.sin(yaw) * far + Math.cos(yaw) * num('side', 0), fz = z + Math.cos(yaw) * far - Math.sin(yaw) * num('side', 0);
engine.post = createPost({ air: world.air }); setMood(engine, 'ch1', 1); if (q.has('fog')) engine.mood.fogLow = engine.mood.fogAll = num('fog', 0.03);
const man = createMonster('faceless'); man.root.position.set(fx, heightAt(d, fx, fz) - 0.02, fz); man.root.rotation.y = yaw + Math.PI + num('turn', 0) / 57.2958; man.root.rotation.z = num('lean', 0) / 57.2958; engine.scene.add(man.root); man.setState(num('anim', Anim.stare), 0);
const bx = fx + Math.sin(yaw) * 7, bz = fz + Math.cos(yaw) * 7, back: Light = { kind: 'spot', pos: new Vector3(bx, heightAt(d, bx, bz) + 3.2, bz), dir: new Vector3(-Math.sin(yaw), -0.22, -Math.cos(yaw)), color: 0x9fb8cc, intensity: num('back', 60), range: 26, angle: 0.9, soft: 1, key: 1 }; engine.light(back);
camera.fov = num('fov', 38); camera.near = 0.08; camera.position.set(x, heightAt(d, x, z) + 1.5, z); camera.rotation.set(num('pitch', 0) / 57.2958, yaw + Math.PI, 0, 'YXZ'); camera.updateProjectionMatrix();
let n = 0; const t = num('t', 3); engine.add({ update() { man.update(n > 10 && n <= 50 ? t / 40 : 0, 0); if (++n === 60) document.documentElement.dataset.ready = '1'; } }); engine.add(world);
(globalThis as { karpaty?: object }).karpaty = { engine, man }; await engine.start();
