/**
 * Порожняк. ?s=место его носа на пути, &eye=x,y,z&at=x,y,z — от его носа (x влево, z вперёд по ходу), &fov, &gap=метров до нашего хвоста, &k=0..1 застывшая фаза дыхания, &torch=сила, &mood=ch4, &ride=м/с.
 * &strip=6 — шесть кадров одного цикла в ряд, время идёт честно, по 1/30 с. globalThis.karpaty.report — вызовы, треугольники, фазы.
 */
import { Vector3 } from 'three';
import { breathAt, Empty, emptyBreath } from '../../src/art/empty.ts';
import { initArt } from '../../src/art/index.ts';
import { setMood } from '../../src/engine/mood/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { createEngine } from '../../src/engine/index.ts';
import { railAt } from '../../src/world/data.ts';
import { loadWorld } from '../../src/world/index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), vec = (k: string, d: string) => new Vector3(...(ask.get(k) ?? d).split(',').map(Number) as [number, number, number]);
const canvas = document.getElementById('view') as HTMLCanvasElement, engine = createEngine(canvas), { world, camera } = engine;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
const w = await loadWorld(num('ch', 1)), rail = w.data.rail; engine.add(w);
const it = new Empty(); it.rail = rail; it.root.rotation.order = 'YXZ'; world.add(it.root); await it.ready; engine.reflects(it.root);
let S = num('s', 96); const P = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, E = vec('eye', '0.3,1.7,22'), A = vec('at', '0,2.5,0'), eye = new Vector3(), at = new Vector3(), loc = new Vector3();
const spot = (v: Vector3, o: Vector3) => { railAt(rail, S + v.z, P); const c = Math.cos(P.yaw), s = Math.sin(P.yaw); return o.set(P.x + v.x * c, P.y + v.y, P.z - v.x * s); };
camera.fov = num('fov', 62); camera.near = 0.05; camera.updateProjectionMatrix();
engine.light({ kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.012, -0.008, -1), parent: camera, color: 0xfff0d2, intensity: num('torch', 26), range: num('range', 60), angle: 0.36, soft: 0.7, key: 1 });
const ride = num('ride', 0); it.gap = num('gap', 30);
engine.add({ update(dt) {
  S += ride * dt; railAt(rail, S, P); it.root.position.set(P.x, P.y, P.z); it.root.rotation.y = P.yaw; const yaw = P.yaw;
  spot(E, eye); it.look(loc.copy(eye).sub(it.root.position).applyAxisAngle(new Vector3(0, 1, 0), -yaw)); if (ask.has('k')) emptyBreath.phase = num('k', 0); it.update(ask.has('k') ? 0 : dt, 0);
  spot(A, at).sub(eye).normalize(); camera.position.copy(eye); camera.rotation.set(Math.asin(at.y), Math.atan2(-at.x, -at.z), 0, 'YXZ');
} });
engine.post = createPost({ air: w.air }); setMood(engine, (ask.get('mood') ?? 'ch4') as 'ch4', 1); if (ask.has('clear')) Object.assign(engine.mood, { fogLow: 0.002, fogAll: 0.001, ambient: engine.mood.ambient * 5 });
const seen: unknown[] = [], report: Record<string, unknown> = { seen }; (globalThis as Record<string, unknown>).karpaty = { engine, w, it, report }; await engine.start();
/** Путь и угол колеса с кривошипом: угол должен равняться пути, делённому на радиус 0,35. */
const wheel = () => { let a = 0, y = 0; it.root.traverse((o) => { if (o.name === 'mv.wheel_1' && !a) a = o.rotation.x; if (o.name === 'mv.rod_l' && !y) y = o.position.y; }); return { way: +(S - num('s', 96)).toFixed(3), a: +a.toFixed(3), rod: +y.toFixed(3) }; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)); await wait(2200);
const count = async (on: boolean) => { it.root.visible = on; await wait(250); return { calls: engine.stats.calls, tris: engine.stats.tris }; }, off = await count(false), on = await count(true);
report.train = { calls: on.calls - off.calls, tris: on.tris - off.tris }; report.all = { ...engine.stats };
if (ask.has('strip')) {
  engine.stop(); await wait(60); const n = num('strip', 6), o = document.createElement('canvas'), g = o.getContext('2d')!, W = innerWidth / 3, H = W * canvas.height / canvas.width; o.width = innerWidth * devicePixelRatio; o.height = H * Math.ceil(n / 3) * devicePixelRatio; o.style.cssText = 'position:fixed;inset:0;width:100vw;background:#000'; g.scale(devicePixelRatio, devicePixelRatio); g.font = '13px monospace'; g.fillStyle = '#dfe';
  emptyBreath.phase = 0.999; let t = 0, k = 0; const want = [0.08, 0.2, 0.34, 0.5, 0.7, 0.92];
  for (let i = 0; i < 260 && k < n; i++) { engine.frame(1 / 30); if (i) t += 1 / 30; const p = emptyBreath.phase; if (p < 0.99 && p >= want[k]!) { const x = (k % 3) * W, y = Math.floor(k / 3) * H; g.drawImage(canvas, x, y, W, H); g.fillText(`${t.toFixed(2)} с  фаза ${p.toFixed(2)}  пар ${breathAt(p).toFixed(2)}`, x + 8, y + 18); seen.push([+t.toFixed(2), +p.toFixed(3), +emptyBreath.level.toFixed(3), +emptyBreath.period.toFixed(2), wheel()]); k++; } }
  document.body.append(o);
}
console.info(`ОТЧЁТ ${JSON.stringify(report)}`); document.title = JSON.stringify(report); document.documentElement.dataset.ready = '1';
