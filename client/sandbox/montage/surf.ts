/** Слои набора на стене и полу: sandbox/surf.html?set=deep&l=tunnel&light=torch|moon|lamp&eye=x,y,z&at=x,y,z. Без l — все слои набора в ряд. wet=0…1 — намочить. */
import { BufferAttribute, Group, Mesh, PlaneGeometry, Vector3, type BufferGeometry } from 'three';
import { createEngine } from '../../src/engine/index.ts';
import { setMood, type MoodName } from '../../src/engine/mood/index.ts';
import { initAssets, surfaces } from '../../src/art/assets.ts';
import { surfaceMaterial } from '../../src/art/surface.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), vec = (k: string, d: string) => new Vector3(...(ask.get(k) ?? d).split(',').map(Number) as [number, number, number]);
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, base = new URL('../assets/', location.href).href, name = ask.get('set') ?? 'deep', light = ask.get('light') ?? 'torch';
initAssets(engine.renderer, base);
const set = await surfaces(name), meta = await (await fetch(`${base}textures/surf-${name}.json`)).json() as { metres: number[] }, mat = surfaceMaterial(set, { wet: num('wet', 0) });
const show = ask.get('l') ? ask.get('l')!.split(',') : set.layers, W = num('w', show.length > 1 ? 2.4 : 6), H = num('h', 3.2), D = num('d', 4), all = new Group(); world.add(all);
/** Плоскость w × h: слой и метры плитки пишутся в вершины так же, как это делает bl.export. */
function sheet(w: number, h: number, layer: number): Mesh<BufferGeometry> {
  const g = new PlaneGeometry(w, h, 24, 24), n = g.attributes['position']!.count, c = new Float32Array(n * 4), uv = g.attributes['uv']!, m = meta.metres[layer] ?? 1;
  for (let i = 0; i < n; i++) { c.set([1, 1, 1, set.slots.indexOf(layer) / 255], i * 4); uv.setXY(i, uv.getX(i) * w / m, (1 - uv.getY(i)) * h / m); }
  g.setAttribute('color', new BufferAttribute(c, 4)); const o = new Mesh(g, mat); o.castShadow = o.receiveShadow = true; all.add(o); return o;
}
show.forEach((l, i) => {
  const k = set.layers.indexOf(l); if (k < 0) throw new Error(`нет слоя ${l}, есть: ${set.layers.join(', ')}`);
  const x = (i - (show.length - 1) / 2) * W, wall = sheet(W, H, k), floor = sheet(W, D, k); wall.position.set(x, H / 2, 0); floor.position.set(x, 0, D / 2); floor.rotation.x = -Math.PI / 2;
});
setMood(engine, (ask.get('mood') ?? (light === 'moon' ? 'snow' : 'tunnel')) as MoodName);
camera.position.copy(vec('eye', '-0.7,1.62,3.0')); camera.fov = num('fov', 62); camera.near = 0.03; camera.updateProjectionMatrix(); camera.lookAt(vec('at', '0.25,0.62,0'));
if (light === 'torch') engine.light({ kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.03, -0.02, -1), parent: camera, color: 0xf6ecd4, intensity: num('power', 60), range: 25, angle: 0.4, soft: 0.7, key: 1 });
if (light === 'lamp') engine.light({ kind: 'point', pos: vec('lamp', '1.2,2.4,1.1'), color: 0xffb066, intensity: num('power', 7), range: 8 });
engine.add({ update() {} }); (globalThis as Record<string, unknown>)['karpaty'] = { engine }; await engine.start();
if (ask.has('exp')) engine.mood.exposure = num('exp', 1);
document.getElementById('say')!.textContent = ask.get('say') ?? `${show.join(' ')} · ${{ torch: 'фонарь', moon: 'луна', lamp: 'лампа' }[light] ?? light}`;
setTimeout(() => { document.documentElement.dataset['ready'] = '1'; }, 900);
