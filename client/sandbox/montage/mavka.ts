/**
 * Мавка рядом с напарником, снимается с любой стороны.
 * ?who=m&jacket=navy — фигура и куртка; real=1 — на её месте настоящий напарник; pair=1 — справа от неё настоящий напарник, метры между ними;
 * from=180&dist=4.5 — откуда смотрим: градусы от её лица и метры, eye=1.62 — высота глаз, at=1.2 — куда, fov=66;
 * board=8 — доска с белым номером 40 см на луче взгляда в стольких метрах от глаз (num=17); torch=1 — фонарь смотрящего; lamp=40,3 — чужой фонарь: градусы от лица и метры;
 * chapter=2&here=lure3&cam=glimpse4 — на настоящей земле главы, с её плёнкой и туманом: точки главы или x,z (страница грузится заново);
 * anim=walk&v=1.4&t=0.6 — клип и секунда; melt=0.5 — рассыпание; held=1 — фонарь в руке; night=0.3 — сколько света от неба; live=1 — идёт время.
 */
import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, BoxGeometry } from 'three';
import { createEngine, type Light } from '../../src/engine/index.ts';
import { createMavka, createPartner, initArt, preloadArt, updateArt, type Body, type Jacket, type MavkaView, type PartnerView } from '../../src/art/index.ts';
import { setMood } from '../../src/engine/mood/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { loadWorld } from '../../src/world/index.ts';
import type { World } from '../../src/world/types.ts';
import { AnimNames } from '../../src/net/proto.gen.ts';

// Моргание и взгляд случайны; для сравнения кадров случай один и тот же.
let seed = 7, ask = new URLSearchParams(location.search); Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const num = (k: string, d: number) => Number(ask.get(k) ?? d), rad = Math.PI / 180;
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, say = document.getElementById('say')!;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
let land: World | null = null; if (ask.has('chapter')) { const n = num('chapter', 2); land = await loadWorld(n); engine.post = createPost({ air: (land as unknown as { air?: never }).air }); setMood(engine, `ch${n}` as 'ch2', 1); engine.add(land); }
const spot = (k: string): Vector3 => { const s = ask.get(k) ?? '0,0', p = land?.point(s), [x = 0, z = 0] = p ? [p.x, p.z] : s.split(',').map(Number); return new Vector3(x, land?.height(x, z) ?? 0, z); };
const missing = await preloadArt(['mavka', 'flashlight']), names = AnimNames as readonly string[], sky = { ambient: engine.mood.ambient, moon: engine.mood.moonPower, exp: engine.mood.exposure }, props: Mesh[] = [], lights: Light[] = [], live: PartnerView[] = []; let left = 0;
/** Поставить кадр заново на той же странице: модели и шейдеры уже на карте. */
function stage(q: string): void {
ask = new URLSearchParams(q); seed = 7; for (const o of props.splice(0)) o.removeFromParent(); for (const l of lights.splice(0)) engine.unlight(l); for (const a of live.splice(0)) { a.root.removeFromParent(); a.dispose(); }
const who = (ask.get('who') ?? 'm') as Body, jacket = (ask.get('jacket') ?? (who === 'm' ? 'navy' : 'mustard')) as Jacket, from = num('from', 180) * rad, dist = num('dist', 4.5), dir = new Vector3(Math.sin(from), 0, Math.cos(from));
const here = land ? spot('here') : new Vector3(), eye = land ? spot('cam') : dir.clone().multiplyScalar(dist); eye.y += num('eye', 1.62); camera.position.copy(eye); camera.fov = num('fov', 66); camera.near = 0.03; camera.updateProjectionMatrix(); camera.lookAt(here.x, here.y + num('at', 1.2), here.z);
engine.mood.ambient = sky.ambient * num('night', 1); engine.mood.moonPower = sky.moon * num('night', 1); engine.mood.exposure = num('exp', sky.exp); const lit = (l: Light): void => { engine.light(l); lights.push(l); };

const put = (o: Mesh): Mesh => { o.castShadow = o.receiveShadow = true; world.add(o); props.push(o); return o; };
if (!land) { const g = put(new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0x3a352c, roughness: 0.95 }))); g.rotation.x = -Math.PI / 2; }
if (ask.has('board') && !land) {
  // Номер 40 см: белая краска на тёмных досках. Цифра ровно 0,4 м высотой.
  const c = document.createElement('canvas'), W = 1024, H = 512, x = c.getContext('2d')!; c.width = W; c.height = H; x.fillStyle = '#4b3f33'; x.fillRect(0, 0, W, H); for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#463a2f' : '#51453a'; x.fillRect(0, i * H / 6, W, H / 6 - 5); }
  x.fillStyle = '#e6e3da'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = '700 100px Arial'; const m = x.measureText('0'), k = 0.4 / 1.2 * H / (m.actualBoundingBoxAscent / 100); x.font = `700 ${k}px Arial`; x.fillText(ask.get('num') ?? '17', W / 2, H / 2 + 0.2 / 1.2 * H);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8; const b = num('board', 8), y = num('boardy', 1.15), o = put(new Mesh(new BoxGeometry(2.4, 1.2, 0.05), new MeshStandardMaterial({ map, roughness: 0.9 })));
  o.position.copy(eye).addScaledVector(dir, -b).setY(y); o.rotation.y = from;
}
const anim = Math.max(0, names.indexOf(ask.get('anim') ?? 'idle'));
const stand = (a: PartnerView, x: number, z = 0): void => { a.root.position.set(here.x + x, here.y, here.z + z); a.root.rotation.y = Math.atan2(eye.x - here.x - x, eye.z - here.z - z) - from; world.add(a.root); engine.reflects(a.root); live.push(a); };
const her = ask.has('real') ? createPartner(jacket, who) : createMavka(jacket, who); const side = num('pair', 0) / 2, right = new Vector3(Math.cos(from), 0, -Math.sin(from)); stand(her, -right.x * side, -right.z * side);
if (side) stand(createPartner(jacket, who), right.x * side, right.z * side);
for (const a of live) { if (ask.has('held')) { a.setItem('flashlight'); a.setLight(true); } a.setState(anim, num('v', anim === 1 ? 1.4 : 0)); }
if (ask.has('melt')) (her as Partial<MavkaView>).setDissolve?.(num('melt', 0));
if (ask.has('torch')) lit({ kind: 'spot', pos: new Vector3(0.2, -0.22, -0.1), dir: new Vector3(-0.03, 0.02, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', 1) * 40, range: 30, angle: 0.44, soft: 0.6, key: 1 });
if (ask.has('lamp')) { const [a = 0, d = 3] = ask.get('lamp')!.split(',').map(Number), p = new Vector3(Math.sin(a * rad) * d, 1.35, Math.cos(a * rad) * d); lit({ kind: 'spot', pos: p, dir: new Vector3(0, 1.1, 0).sub(p).normalize(), color: 0xfff0d2, intensity: 40, range: 30, angle: 0.5, soft: 0.6, key: 2 }); }
left = num('t', 1); camera.updateMatrixWorld(true);
// Лампы движка разгораются и гаснут плавно; кадру нужен уже установившийся свет.
const e = engine as unknown as { lighting: { update(dt: number, c: typeof camera, o: Vector3, t: number, m: typeof engine.mood): void }; origin: Vector3 }; for (let i = 0; i < 60; i++) e.lighting.update(0.05, camera, e.origin, 1, engine.mood);
}
stage(location.search); engine.add({ update(dt) { let d = ask.has('live') ? dt : left; if (!ask.has('live')) left = 0; do { const s = Math.min(d, 1 / 30); for (const a of live) a.update(s, num('lod', 0) as 0); d -= s; } while (d > 1e-6); updateArt(dt, camera); } });
(globalThis as Record<string, unknown>).karpaty = { engine, stage }; await engine.start();
const s = engine.stats; setTimeout(() => { if (missing.length || !ask.has('still')) say.textContent = `${missing.length ? `нет файлов: ${missing.join(', ')}\n` : ''}вызовов ${s.calls}, ${(s.tris / 1000).toFixed(1)} тыс., ${s.mb.toFixed(1)} МБ`; document.documentElement.dataset.ready = '1'; }, 900);
