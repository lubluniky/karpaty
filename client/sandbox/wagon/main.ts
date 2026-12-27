/**
 * Кадр K1 «вагон»: сидим на скамье, напротив дремлет напарник, за чёрным окном кто-то стоит.
 * ?b=1 — лампа мигнула, в стекле ближе. ?t=секунда — застывший кадр. ?view=seat|wide|out|people — откуда смотрим. ?live=1 — лампа мигает сама.
 */
import { Color, Group, Vector3 } from 'three';
import { createEngine, shared, type Light, type Room } from '../../src/engine/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { standIn } from './car.ts';
import { loaded } from './mats.ts';
import { outside } from './outside.ts';
import { handWithTicket, partner, stranger } from './people.ts';
import { clock, tea } from './props.ts';
import { createGlass, type Pane } from '../../src/world/glass/index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), B = num('b', 0) > 0, view = ask.get('view') ?? 'seat', FL = 1.05;
const S0 = num('s', 1470);
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera, mood } = engine;
shared.uFogLow.value.set('#121a20'); shared.uFogHigh.value.set('#05080b'); Object.assign(mood, { ambient: 0.05, moonPower: 0.15, fogLow: 0.05, fogAll: 0.045, beams: 0.004, exposure: num('exp', 1.25) }); engine.post = createPost();

const car = standIn(), who = stranger(), mate = partner(), cup = tea(shared.uTime), time = clock(), hand = handWithTicket(), all = new Group(); all.add(car.root, mate, cup, time, who.root, camera); world.add(all);
mate.position.set(-0.71, FL + 0.6, 2.52); cup.position.set(-0.95, FL + 0.716, 2.16); cup.rotation.y = 0.9; time.position.set(0, FL + 2.13, 4.255);
const WHO = B ? new Vector3(-1.46, 2.33, 2.42) : new Vector3(-2.35, 2.36, 3.42), EYE = new Vector3(-0.56, FL + 1.2, 1.5);
who.root.position.copy(WHO); who.root.rotation.y = Math.atan2(EYE.x - 0.05 - WHO.x, EYE.z - WHO.z); who.root.rotation.z += 0.05; who.light(num('warm', B ? 0.03 : 0.03), num('cold', B ? 0.1 : 0.02));

const glow = engine.glow('car'), level = B ? 0.1 : 1, SHOT = 20; glow.level = 1;
const lamp = (x: number, y: number, z: number, power: number): Light => { const l: Light = { kind: 'point', pos: new Vector3(x, FL + y, z), color: 0xffb46e, intensity: power, range: 7, flicker: 0.05, glow, parent: car.root }; engine.light(l); return l; };
lamp(-0.98, 1.53, 2.78, 0.75); lamp(0.98, 1.53, 2.78, 1.2); lamp(0, 1.95, -2.1, 2.6);
// главная лампа светит вниз с тенью: другой карты теней в игре нет
import('three').then(({ DataTexture }) => { const w = new DataTexture(new Uint8Array(16).fill(255), 2, 2); w.needsUpdate = true; engine.light({ kind: 'spot', pos: new Vector3(0, FL + 2.19, 2.1), dir: new Vector3(0, -1, 0), parent: car.root, color: 0xffb873, intensity: 13, range: 9, angle: 1.36, soft: 0.95, flicker: 0.04, glow, key: 3, cookie: w }); });
const room: Room = ({ object: car.root, min: new Vector3(-1.2, 1, -4.35), max: new Vector3(1.2, 3.45, 4.35), sky: new Color('#9a7450'), ground: new Color('#6a4a30'), power: 0.75, glow }); engine.room(room);
glow.add(car.root); engine.reflects(all);

hand.position.set(num('hx', -0.055), num('hy', -0.137), -0.4); hand.rotation.set(-0.6, 0.16, 0.16); engine.reflects(hand); engine.hold(hand);
const panes: Pane[] = []; for (const x of [-1.186, 1.186]) for (const z of [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5]) panes.push({ id: `${x < 0 ? 'r' : 'l'}${z}`, x, y: 2.3, z, w: 0.734, h: 0.686, out: [Math.sign(x), 0, 0] });
for (const z of [-4.315, 4.315]) panes.push({ id: `door${z}`, x: 0, y: FL + 1.31, z, w: 0.5, h: 1.03, out: [0, 0, Math.sign(z)], shelter: 0.8 });
const glass = createGlass({ panes, min: new Vector3(-1.15, 1.05, -4.3), max: new Vector3(1.15, 3.4, 4.3), quality: 'high', mirror: true }); car.root.add(glass.root); engine.add(glass);
Object.assign(glass, { rain: num('rain', 0.55), steam: num('steam', B ? 0.34 : 0.26), dirt: 0.35, speed: 0, mirrored: num('mir', 1.6) });
const SEE: Record<string, [Vector3, number, number, number]> = { seat: [EYE, num('yaw', -0.42), num('pitch', -0.1), 70], wide: [new Vector3(0.1, FL + 1.62, -3), 0, -0.12, 70], out: [EYE, -0.8, 0, 30], people: [new Vector3(-0.3, FL + 1.25, 1.6), -0.35, -0.3, 60] }, S = SEE[view]!;
camera.fov = S[3]; camera.updateProjectionMatrix(); camera.position.copy(S[0]);
let n = 0; const mirror = { calls: 0, tris: 0 }; const aim = new Vector3();
engine.add({ update(_dt, e) {
  const t = e.time; if (n < 1 || ask.has('live')) { camera.position.y = S[0].y + Math.sin(t * 1.3) * 0.002; aim.set(Math.sin(S[1]) * Math.cos(S[2]), Math.sin(S[2]), Math.cos(S[1]) * Math.cos(S[2])).add(camera.position); all.localToWorld(aim); camera.lookAt(aim); }
  cup.getObjectByName('steam')!.lookAt(aim.setFromMatrixPosition(camera.matrixWorld)); n++;
  if (n === 12) { const g = [...out, who.root, hand, glass.root].map((o) => { const v = o.visible; o.visible = false; return () => { o.visible = v; }; }); room.env = e.capture(all.localToWorld(new Vector3(-0.3, FL + 1.25, 1.9)).add(e.origin)); g.forEach((f) => f()); }
  // салон снимаем при горящей лампе: потом его яркость ведёт glass.inside
  if (n === SHOT) { const back = [...out, who.root, hand].map((o) => { const v = o.visible; o.visible = false; return () => { o.visible = v; }; }), i = e.renderer.info.render, c = i.calls, q = i.triangles; glass.shoot(e.renderer, e.scene); glass.mirror(e.renderer, e.scene, e.camera, 'r2.1', 1194); mirror.calls = i.calls - c; mirror.tris = i.triangles - q; back.forEach((f) => f()); }
  if (n === SHOT + 2) { glow.level = level; glass.inside = level; if (B) { const at = all.localToWorld(aim.set(-1.186, WHO.y - 0.06, WHO.z - (WHO.x + 1.186) / (WHO.x - EYE.x) * (WHO.z - EYE.z))); glass.breathe(at, 0.075, 0.85); if (ask.has('palm')) glass.palm(all.localToWorld(aim.set(-1.186, 2.2, 1.98)), -0.15, 0.8); } }
} });
const out = await outside(engine, S0, all); await loaded(); (globalThis as Record<string, unknown>).karpaty = { engine, mirror }; await engine.start(); engine.stop();
// прогреть плавные включения, потом застыть: два снимка подряд обязаны совпасть
for (let i = 0; i < 60; i++) engine.frame(1 / 30);
if (ask.has('live')) void engine.start();
document.documentElement.dataset.ready = '1';
