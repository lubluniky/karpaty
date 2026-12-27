/**
 * Loner: клипы и жест по секундам. Время идёт шагами по 1/60 с, кадр всегда один и тот же.
 * ?do=1w2,1s0.5,3s2,0s3&t=2.8 — что ставит сервер: State, w идёт или s стоит, сколько секунд; t — секунда, на которой остановиться;
 * from=30&dist=2.6 — откуда смотрим: градусы от лица и метры, eye=1.62, at=1.1, fov=50, aim=x,z — вокруг какой точки; night=0.3, torch=1 — небо и фонарь; mate=1 — рядом безликий главы 1 (облик 0); things=half,ticket_left — вещи рядом перед ним; turn=90,1 — на секунде 1 угол сразу меняется на 90°.
 */
import { Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type Object3D } from 'three';
import { createEngine, type Light } from '../../src/engine/index.ts';
import { createMonster, createProp, initArt, preloadArt, updateArt, type MonsterView } from '../../src/art/index.ts';
import { AnimNames } from '../../src/net/proto.gen.ts';

let seed = 7, ask = new URLSearchParams(location.search); Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const num = (k: string, d: number) => Number(ask.get(k) ?? d), rad = Math.PI / 180, names = AnimNames as readonly string[];
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, say = document.getElementById('say')!;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
const missing = await preloadArt(['loner']), sky = { ambient: engine.mood.ambient, moon: engine.mood.moonPower }, live: MonsterView[] = [], lights: Light[] = [], shown: Object3D[] = [];
const g = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0x3a352c, roughness: 0.95 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; world.add(g);
const settle = () => new Promise((r) => setTimeout(r, 60));
async function stage(q: string): Promise<void> {
  ask = new URLSearchParams(q); seed = 7; for (const a of live.splice(0)) { a.root.removeFromParent(); a.dispose(); } for (const l of lights.splice(0)) engine.unlight(l);
  const a = num('from', 25) * rad, d = num('dist', 2.6); camera.position.set(Math.sin(a) * d, num('eye', 1.62), Math.cos(a) * d); camera.fov = num('fov', 50); camera.near = 0.03; camera.updateProjectionMatrix(); { const [x = 0, z = 0] = (ask.get('aim') ?? '').split(',').filter(Boolean).map(Number); camera.position.x += x; camera.position.z += z; camera.lookAt(x, num('at', 1), z); }
  engine.mood.ambient = sky.ambient * num('night', 1); engine.mood.moonPower = sky.moon * num('night', 1);
  if (ask.has('torch')) { const l: Light = { kind: 'spot', pos: new Vector3(0.2, -0.22, -0.1), dir: new Vector3(-0.03, 0.02, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', 1) * 40, range: 30, angle: 0.44, soft: 0.6, key: 1 }; engine.light(l); lights.push(l); }
  const him = createMonster('loner'), all = [him]; for (const o of shown.splice(0)) o.removeFromParent(); for (const [i, k] of (ask.get('things') ?? '').split(',').filter(Boolean).entries()) { const o = createProp(k).root; o.position.set((i - 0.5) * 0.12, 1.2, 0.7); if (k === 'half') o.rotation.x = Math.PI / 2; world.add(o); shown.push(o); } if (ask.has('mate')) { const m = createMonster('passenger'); m.setLook?.(0); m.root.position.set(num('mate', 1), 0, 0); all.push(m); } for (const m of all) { world.add(m.root); live.push(m); } await settle();
  const acts = (ask.get('do') ?? '0s60').split(',').map((s) => /^(\d+)([ws])([\d.]+)$/.exec(s)!).map((m) => ({ state: Number(m[1]), walks: m[2] === 'w', long: Number(m[3]) })), [deg = 0, when = 1e9] = (ask.get('turn') ?? '').split(',').filter(Boolean).map(Number);
  for (let t = 0, i = 0, s = 0; t <= num('t', 1); t += 1 / 60) {
    while (i < acts.length - 1 && t - s >= acts[i]!.long) s += acts[i++]!.long; const c = acts[i]!; him.root.rotation.y = t >= when ? deg * rad : 0;
    for (const m of all) { if (m === him) m.mark?.(c.state, 0); m.setState(names.indexOf(m === him && c.walks ? 'walk' : m === him ? 'stare' : 'idle'), m === him && c.walks ? 1.05 : 0); m.update(1 / 60, num('lod', 0) as 0); }
  }
  camera.updateMatrixWorld(true); const e = engine as unknown as { lighting: { update(dt: number, c: typeof camera, o: Vector3, t: number, m: typeof engine.mood): void }; origin: Vector3 }; for (let i = 0; i < 60; i++) e.lighting.update(0.05, camera, e.origin, 1, engine.mood);
}
await stage(location.search); engine.add({ update(dt) { updateArt(dt, camera); } });
(globalThis as Record<string, unknown>).karpaty = { engine, stage }; await engine.start();
setTimeout(() => { if (missing.length) say.textContent = `нет файлов: ${missing.join(', ')}`; document.documentElement.dataset.ready = '1'; }, 900);
