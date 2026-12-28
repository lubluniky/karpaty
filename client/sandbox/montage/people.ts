/**
 * Люди и их двойники рядом: облик, клипы, свет игры.
 * ?who=ranger,m,mavka-ranger — кто стоит, слева направо (m и f — прежние напарники), gap=1 — метры между ними;
 * from=0&dist=3&eye=1.5&at=0.95&fov=40 — откуда смотрим: градусы от лица, метры, высота глаз, куда, угол;
 * anim=walk&v=1.4&t=0.6 — клип и секунда; item=axe — вещь в руке; mark=0 — цвет нашивки: 0 горчичная, 1 синяя;
 * torch=1 — фонарь смотрящего; lamp=40,3,2.1 — лампа: градусы, метры, высота; night=0.3 — небо; ground=0 — без пола;
 * chapter=2&here=lure3&cam=glimpse4 — на земле главы, с её туманом. lod=1 — ступень вдали.
 */
import { AnimationClip, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type VectorKeyframeTrack } from 'three';
import { Actor } from '../../src/art/actor.ts';
import { model } from '../../src/art/assets.ts';
import { Mavka } from '../../src/art/mavka.ts';
import { createPartner, initArt, preloadArt, updateArt } from '../../src/art/index.ts';
import { createEngine, type Light } from '../../src/engine/index.ts';
import { setMood } from '../../src/engine/mood/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { AnimNames } from '../../src/net/proto.gen.ts';
import { loadWorld } from '../../src/world/index.ts';
import type { World } from '../../src/world/types.ts';

let seed = 7, ask = new URLSearchParams(location.search); Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const num = (k: string, d: number): number => Number(ask.get(k) ?? d), rad = Math.PI / 180, MARK = [0xd9a21b, 0x3f6fb5];
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, say = document.getElementById('say')!;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
let land: World | null = null; if (ask.has('chapter')) { const n = num('chapter', 2); land = await loadWorld(n); engine.post = createPost({ air: (land as unknown as { air?: never }).air }); setMood(engine, `ch${n}` as 'ch2', 1); engine.add(land); }
const spot = (k: string): Vector3 => { const s = ask.get(k) ?? '0,0', p = land?.point(s), [x = 0, z = 0] = p ? [p.x, p.z] : s.split(',').map(Number); return new Vector3(x, land?.height(x, z) ?? 0, z); };
const missing = await preloadArt(['partner', 'flashlight', 'axe']), names = AnimNames as readonly string[], sky = { ambient: engine.mood.ambient, moon: engine.mood.moonPower, exp: engine.mood.exposure }, props: Mesh[] = [], lights: Light[] = [], live: Actor[] = []; let left = 0;
/** Пока загрузчик игры не знает clips_from, клипы общего файла подставляет страница: таз по росту. */
const clips = async (id: string): Promise<void> => {
  const m = await model(id); if (!m) { missing.push(id); return; } const from = m.info.clips_from as string | undefined, src = from && await model(from); if (!src || m.clips.length > 1) return;
  const k = (m.info.height as number) / (src.info.height as number), own = new Set(m.clips.map((c) => c.name));
  for (const c of src.clips) if (!own.has(c.name)) m.clips.push(new AnimationClip(c.name, c.duration, c.tracks.map((t) => { if (!t.name.endsWith('.position')) return t; const q = t.clone() as VectorKeyframeTrack; q.values = q.values.map((x) => x * k); return q; })));
};
/** Поставить кадр заново на той же странице: модели и шейдеры уже на карте. */
async function stage(q: string): Promise<void> {
  ask = new URLSearchParams(q); seed = 7; for (const o of props.splice(0)) o.removeFromParent(); for (const l of lights.splice(0)) engine.unlight(l); for (const a of live.splice(0)) { a.root.removeFromParent(); a.dispose(); }
  const who = (ask.get('who') ?? 'ranger').split(','), from = num('from', 0) * rad, dir = new Vector3(Math.sin(from), 0, Math.cos(from)), here = land ? spot('here') : new Vector3(), eye = land && ask.has('cam') ? spot('cam') : here.clone().addScaledVector(dir, num('dist', 3));
  eye.y = (land && ask.has('cam') ? eye.y : here.y) + num('eye', 1.5); camera.position.copy(eye); camera.fov = num('fov', 40); camera.near = 0.03; camera.updateProjectionMatrix(); camera.lookAt(here.x, here.y + num('at', 0.95), here.z);
  engine.mood.ambient = sky.ambient * num('night', 1); engine.mood.moonPower = sky.moon * num('night', 1); engine.mood.exposure = num('exp', sky.exp); const lit = (l: Light): void => { engine.light(l); lights.push(l); };
  if (!land && num('ground', 1)) { const g = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0x3a352c, roughness: 0.95 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; world.add(g); props.push(g); }
  const anim = Math.max(0, names.indexOf(ask.get('anim') ?? 'idle')), right = new Vector3(Math.cos(from), 0, -Math.sin(from));
  for (const [i, k] of who.entries()) {
    const old = k === 'm' || k === 'f', id = old ? `partner-${k}` : k.startsWith('mavka-') ? k : `who-${k}`; if (!old) { await clips(k.startsWith('mavka-') ? `who-${k.slice(6)}` : id); if (id !== `who-${k}`) await model(id); }
    const a = old ? createPartner(k === 'm' ? 'navy' : 'mustard', k as 'm') as Actor : id.startsWith('mavka-') ? new Mavka(id, undefined, { badge: MARK[num('mark', 0)]! }) : new Actor(id, undefined, { badge: MARK[num('mark', 0)]! });
    const x = (i - (who.length - 1) / 2) * num('gap', 1); a.root.position.copy(here).addScaledVector(right, x); if (land) a.root.position.y = land.height(a.root.position.x, a.root.position.z); if (land && ask.has('cam')) a.root.rotation.y = Math.atan2(eye.x - here.x, eye.z - here.z) - from; world.add(a.root); engine.reflects(a.root); live.push(a);
    if (ask.has('item')) { a.setItem(ask.get('item') as 'axe'); a.setLight(ask.get('item') === 'flashlight'); } a.setState(anim, num('v', { walk: 1.4, run: 4.2 }[ask.get('anim') ?? ''] ?? 0));
  }
  if (ask.has('torch')) lit({ kind: 'spot', pos: new Vector3(0.2, -0.22, -0.1), dir: new Vector3(-0.03, 0.02, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', 1) * 40, range: 30, angle: 0.44, soft: 0.6, key: 1 });
  if (ask.has('lamp')) { const [a = 0, d = 3, h = 2.1] = ask.get('lamp')!.split(',').map(Number), p = here.clone().add(new Vector3(Math.sin(a * rad) * d, h, Math.cos(a * rad) * d)); lit({ kind: 'spot', pos: p, dir: here.clone().setY(here.y + 1).sub(p).normalize(), color: 0xffd9a0, intensity: num('watt', 26), range: 30, angle: 0.8, soft: 0.8, key: 2 }); }
  left = num('t', 1); camera.updateMatrixWorld(true);
  const e = engine as unknown as { lighting: { update(dt: number, c: typeof camera, o: Vector3, t: number, m: typeof engine.mood): void }; origin: Vector3 }; for (let i = 0; i < 60; i++) e.lighting.update(0.05, camera, e.origin, 1, engine.mood);
}
await stage(location.search); engine.add({ update(dt) { let d = ask.has('live') ? dt : left; if (!ask.has('live')) left = 0; do { const s = Math.min(d, 1 / 30); for (const a of live) a.update(s, num('lod', 0) as 0); d -= s; } while (d > 1e-6); updateArt(dt, camera); } });
(globalThis as Record<string, unknown>).karpaty = { engine, stage }; await engine.start();
const s = engine.stats; setTimeout(() => { if (missing.length || !ask.has('still')) say.textContent = `${missing.length ? `нет файлов: ${missing.join(', ')}\n` : ''}вызовов ${s.calls}, ${(s.tris / 1000).toFixed(1)} тыс., ${s.mb.toFixed(1)} МБ`; document.documentElement.dataset.ready = '1'; }, 900);
