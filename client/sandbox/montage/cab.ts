/**
 * Тёмная комната: паровоз в настоящем движке, топка горит, одна лампа, фонарь в руке. Леса и рельсов нет, они у forge.
 * ?view=eye|k1|front|driver|fireman|back|hole|gauges|radio|out   ?lamp=1 ?sky=0.5 ?fire=1 ?door=1   ?torch=1   ?ext=1 — вместе с loco-ext
 * ?v=6 — едем, камера вместе с паровозом; ?view=side|tail|stack — снаружи: дым, пар, искры
 * ?gas=0.4 ?brake=0 ?p=0.7 ?water=0.6 — рычаги и приборы   ?t=3 — секунд прожить до снимка   ?live=1 — идёт само   ?burst=spark&n=1&at=0,1.72,-1.25 — вспышка за n секунд до снимка
 */
import { Color, Vector3 } from 'three';
import { createEngine, shared } from '../../src/engine/index.ts';
import { createTrain, fx, initArt, model, updateArt } from '../../src/art/index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), V = (a: readonly number[]) => new Vector3(a[0], a[1], a[2]);
const VIEWS: Record<string, [eye: number[], at: number[], fov: number]> = {
  eye: [[0.30, 2.67, -2.10], [0.34, 2.36, 0], 70], k1: [[0.10, 2.67, -2.20], [-0.10, 2.30, 0], 70], front: [[0, 2.67, -2.80], [0, 2.12, -1.0], 72], driver: [[0.50, 2.67, -2.15], [0.38, 2.15, -0.6], 72], fireman: [[-0.50, 2.67, -2.1], [-0.45, 2.1, -0.7], 72],
  back: [[0.1, 2.67, -1.25], [0, 2.0, -3.3], 78], hole: [[-0.12, 2.1, -1.95], [0, 1.74, -1.0], 48], gauges: [[0.05, 2.70, -1.75], [0, 2.66, -1.0], 42], radio: [[-0.55, 2.45, -1.75], [-0.86, 2.12, -1.1], 40], side: [[7.5, 2.3, 8.5], [0, 3.0, 0], 55], tail: [[4.6, 4.2, -9], [0, 3.6, 3], 60], stack: [[3.2, 3.4, 6.2], [0, 3.9, 2.4], 60], out: [[1.0, 2.66, -1.62], [0.25, 2.40, 3.0], 60],
};
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera } = engine, say = document.getElementById('say')!;
initArt({ renderer: engine.renderer, scene: engine.scene, base: new URL('../assets/', location.href).href, quality: engine.quality });
const [eye, at, fov] = VIEWS[ask.get('view') ?? 'eye'] ?? VIEWS.eye!;
camera.position.copy(V(eye)); camera.fov = num('fov', fov); camera.near = 0.03; camera.updateProjectionMatrix(); camera.lookAt(V(at));

const train = createTrain() as ReturnType<typeof createTrain> & { ready: Promise<void> }, info = await model('loco-cab'); await train.ready;
const loco = train.units[0]!; world.add(loco); if (!ask.has('ext')) for (const c of loco.children) c.visible = !!c.getObjectByName('glow.firebed');
loco.add(camera); const speed = num('v', 0), glow = engine.glow('cab'); glow.level = num('lamp', 1); glow.add(loco); shared.uBake.value.set(1, num('sky', 0.5), 1);
for (const l of info?.info.lights ?? []) if (l.name.startsWith('lamp')) engine.light({ kind: 'point', pos: V(l.pos), color: 0xffb46a, intensity: l.w / 12, range: 5, parent: loco, baked: true, glow });
const mouth = { kind: 'point' as const, pos: new Vector3(0, 1.64, -1.20), color: 0xff7a2e, intensity: 9, range: 6, parent: loco, baked: true }; engine.light(mouth);
engine.reflects(loco);
engine.room({ object: loco, min: new Vector3(-1.2, 0.95, -3.4), max: new Vector3(1.2, 3.4, -0.9), sky: new Color('#6a4628'), ground: new Color('#3a1c0c'), power: 0.7, glow, env: engine.capture(V([0, 2.3, -2.0])) });
if (ask.has('torch')) engine.light({ kind: 'spot', pos: new Vector3(-0.22, -0.18, -0.1), dir: new Vector3(0.03, -0.02, -1), parent: camera, color: 0xfff0d2, intensity: 40, range: 30, angle: 0.44, soft: 0.6, key: 1 });

train.setFire(num('fire', 1)); train.setDoor(0, 'fire', num('door', 1));
for (const [k, d] of [['brake', 'brake'], ['reverser', 'rev'], ['headlight', 'head'], ['whistle', 'whistle']] as const) train.lever(k, num(d, 0));
for (const [k, d, v] of [['pressure', 'p', 0.72], ['water', 'water', 0.6], ['brakes', 'pb', 0.8], ['needle_pipe', 'pp', 0.5], ['radio_needle', 'mhz', 0.33]] as const) train.gauge(k, num(d, v));
train.setSpeed(speed); train.lever('throttle', num('gas', 0)); train.lever('whistle', num('whistle', 0));
let left = num('t', 3), shot = ask.get('burst');
engine.add({ update(dt) {
  // Снимок всегда одного и того же мига: мир доживает до t и замирает.
  for (let k = ask.has('live') ? 1 : 3; k > 0; k--) { const d = ask.has('live') ? dt : Math.min(left, 1 / 30); left -= d; if (shot && left < num('n', 0.35)) { fx.burst(shot, V((ask.get('at') ?? '0,1.72,-1.25').split(',').map(Number)).add(loco.position), new Vector3(0, 0.4, -1)); shot = null; } loco.position.z += speed * d; loco.updateMatrixWorld(true); train.update(d); updateArt(d, camera); }
  mouth.intensity = 9 * shared.uBake.value.z;
} });
(globalThis as Record<string, unknown>).karpaty = { engine, train }; await engine.start();
if (ask.has('exp')) engine.mood.exposure = num('exp', 1);
const s = engine.stats, done = () => { if (left > 0 && !ask.has('live')) return void setTimeout(done, 100); if (!ask.has('still')) say.textContent = `вызовов ${s.calls}, ${(s.tris / 1000).toFixed(1)} тыс., ${s.mb.toFixed(0)} МБ`; document.documentElement.dataset.ready = '1'; };
setTimeout(done, 900);
