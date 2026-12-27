/**
 * Кадр K1 «лес»: ночь, мокрый ельник, топор и фонарь, сбоку поезд с тёплыми окнами, между елями стоят.
 * ?view=edge|back|deep|hands|men  &q=low|mid|high  &live=1 — ходит время. Ручки: torch, beam, mist, fog, exp, sky, moon, win, men=0, hud=0, yaw, pitch (градусы), fov.
 * Лес, земля, туман, свет — настоящие части соседей. Свои заготовки (people.ts, train.ts, film.ts) уйдут, когда придут модели montage и плёнка look.
 */
import { Color, Euler, Group, Mesh, Vector3 } from 'three';
import { createEngine, shared, type Light } from '../../src/engine/index.ts';
import { Weather } from '../../src/net/proto.gen.ts';
import { createAir } from '../../src/world/air/index.ts';
import { EDGE, fakeWorld, heightAt, TILE, type WorldData } from '../../src/world/data.ts';
import { createFlora } from '../../src/world/flora/index.ts';
import { tint } from '../../src/world/flora/material.ts';
import { createSky } from '../../src/world/sky/index.ts';
import { createTerrain } from '../../src/world/terrain.ts';
import { createTrack } from '../../src/world/track/index.ts';
import { createWeather } from '../../src/world/weather/index.ts';
import { createPost } from '../../src/engine/post/index.ts';
import { rng } from '../k1/geo.ts';
import { hands, standers } from './people.ts';
import { POSE, spread } from './pose.ts';
import { createTrain, WIN_Y } from './train.ts';

const ask = new URLSearchParams(location.search), num = (k: string, d: number) => Number(ask.get(k) ?? d), rad = Math.PI / 180;
/** Где стоим, куда смотрим (градусы, 0 — вдоль пути, плюс — в лес), куда светит фонарь от центра, где паровоз. Фигуры: угол от центра кадра (плюс — вправо), метры, кто, насколько отвернулся. */
interface View { x: number; z: number; yaw: number; pitch: number; aim: [number, number]; loco: number; /** просветы: по этим углам лес пустой */ open?: number[]; men: [number, number, 0 | 1 | 2, number][] }
const VIEWS: Record<string, View> = {
  // у насыпи: поезд уходит вперёд слева, лес справа
  edge: { x: -6.4, z: 0, yaw: 17, pitch: 0.5, aim: [5, -3], loco: 33, open: [3, 7, 23, -13], men: [[-12.5, 13, 0, 0], [22.5, 10.5, 1, -0.1], [8, 16, 2, 0], [34, 12, 0, 0]] },
  // из глубины леса назад: они между нами и окнами
  back: { x: -19, z: 5, yaw: -74, pitch: 1.5, aim: [10, -5], loco: 22, men: [[-13, 14, 0, 0], [6, 15.5, 2, 0], [20, 13.5, 0, 0.3], [-31, 12.5, 1, 0]] },
  // спиной к поезду: только луна и луч
  deep: { x: -9, z: 4, yaw: 62, pitch: 0, aim: [-1, -3], loco: 32, men: [[6.5, 12.5, 2, 0], [-16, 10.5, 0, 0], [21.5, 8.5, 1, 0], [-3.5, 17, 0, 0], [33, 12, 0, 0]] },
  hands: { x: -6.4, z: 0, yaw: 20, pitch: 0, aim: [0, 0], loco: 35, men: [] },
  men: { x: -9, z: 4, yaw: 62, pitch: 0, aim: [0, -4], loco: 32, men: [[-12, 5, 0, 0], [0, 5, 1, 0], [12, 5, 2, 0]] },
};
const name = ask.get('view') ?? 'edge', V = VIEWS[name] ?? VIEWS.edge!, yaw = V.yaw + num('yaw', 0), close = name === 'hands' || name === 'men';
/** Направление взгляда на a градусов правее центра. При взгляде вдоль +Z справа −X. */
const ray = (a: number): [number, number] => { const q = (yaw + a) * rad; return [-Math.sin(q), Math.cos(q)]; };
const spots = V.men.map(([a, r, kind, turn]) => { const [x, z] = ray(a); return { x: V.x + x * r, z: V.z + z * r, kind, turn }; });

function forest(): WorldData {
  const w = fakeWorld(3), r = rng(num('seed', 77)), o: number[][] = [], types = ['spruce', 'sapling', 'rock', 'fallen', 'stump', 'deadwood'];
  /** Насколько точка мешает смотреть отсюда на фигуру. */
  const blocks = (x: number, z: number, wide: number) => spots.some((s) => { const dx = s.x - V.x, dz = s.z - V.z, l = Math.hypot(dx, dz), t = ((x - V.x) * dx + (z - V.z) * dz) / l, side = Math.abs(((x - V.x) * dz - (z - V.z) * dx) / l); return t > 0 && t < l + 1.2 && side < wide * (0.4 + 0.6 * t / l); });
  const lane = (x: number, z: number) => (V.open ?? []).some((q) => { const [u, w] = ray(q), t = (x - V.x) * u + (z - V.z) * w; return t > 0 && t < 19 && Math.abs((x - V.x) * w - (z - V.z) * u) < 0.75; });
  for (let z = -60; z < 126; z += 2.75) for (let x = -92; x < 92; x += 2.75) {
    const a = x + (r() - 0.5) * 2.6, b = z + (r() - 0.5) * 2.6, k = r(), s = r(), v = r(), y = r(), l = Math.abs(a), near = Math.hypot(a - V.x, b - V.z), gap = Math.sin(a * 0.19 + 1.7) * Math.sin(b * 0.15) + 0.4 * Math.sin(a * 0.43 + b * 0.31);
    if (l < 5.2 || (a > -9 && a < 0 && b > V.z - 4 && b < V.loco + 6 && name === 'edge' && a > -7.6)) continue;
    const t = k < (l < 7 ? 0.3 : 0.6) * (gap > 0.62 ? 0.35 : 1) ? 0 : k < 0.68 ? (k > 0.61 ? 1 : -1) : k < 0.72 ? 2 : k < 0.74 ? 3 : k < 0.76 ? 4 : k < 0.8 ? 5 : -1;
    if (t < 0 || near < (t === 5 ? 1 : 2.3) || (t === 3 && name !== 'deep' && near < 30) || (t < 2 && lane(a, b)) || (t < 2 && blocks(a, b, t ? 1.6 : 0.42))) continue; o.push([t, (v * 4) | 0, a, b, y * 6.283, t === 2 ? 0.35 + s * 0.8 : 0.78 + s * 0.42]);
  }
  // рядом с каждым — ствол, из-за которого его видно не целиком
  for (const [i, s] of spots.entries()) { if (close) break; const [fx, fz] = [s.x - V.x, s.z - V.z], l = Math.hypot(fx, fz), side = (i % 2 ? 1 : -1) * 0.64; o.push([0, i % 3, s.x - fx / l * 0.9 + fz / l * side, s.z - fz / l * 0.9 - fx / l * side, i * 1.9, 0.86]); }
  o.sort((a, b) => Math.floor(a[3]! / TILE) - Math.floor(b[3]! / TILE)); const n = o.length;
  Object.assign(w, { types, radius: [0.3, 0, 0.8, 0.4, 0.4, 0], count: n, objFirst: Int32Array.from({ length: w.rows + 1 }, (_, k) => o.filter((e) => e[3]! < (w.z0 + k) * TILE).length), type: Uint8Array.from(o, (e) => e[0]!), variant: Uint8Array.from(o, (e) => e[1]!), x: Float32Array.from(o, (e) => e[2]!), z: Float32Array.from(o, (e) => e[3]!), y: Float32Array.from(o, (e) => heightAt(w, e[2]!, e[3]!)), yaw: Float32Array.from(o, (e) => e[4]!), scale: Float32Array.from(o, (e) => e[5]!), hp: new Uint32Array(n).fill(6) });
  for (let t = 0; t < w.tiles; t++) for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
    const x = w.tileX[t]! + i, z = w.tileZ[t]! + j, l = Math.abs(x), k = (t * EDGE * EDGE + j * EDGE + i) * 4, c = (q: number) => Math.max(0, Math.min(1, q)), b = c((2.9 - l) / 1), m = c(0.5 + 0.9 * Math.sin(x * 0.21 + 2) * Math.sin(z * 0.17) + 0.3 * Math.sin(x * 0.7 + z * 0.5)), p = c(1 - Math.abs(l - 6.1 - 0.4 * Math.sin(z * 0.2)) / 1.1) * 0.75 * (1 - b);
    w.splat[k] = m * (1 - b) * (1 - p) * 255; w.splat[k + 1] = (1 - m) * (1 - b) * (1 - p) * 255; w.splat[k + 2] = p * 255; w.splat[k + 3] = b * 255;
  }
  return w;
}

/** ?grip=left|right — одна рука во весь кадр. */
const grip = POSE[ask.get('grip') as keyof typeof POSE] as (typeof POSE)['left'] | undefined;
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { world, camera, mood } = engine, d = forest(), ground = (x: number, z: number) => heightAt(d, x, z);
shared.uFogLow.value.set('#2a333c'); shared.uFogHigh.value.set('#10161c');
Object.assign(mood, { ambient: num('sky', 1.15), moonPower: num('moon', 1.5), exposure: num('exp', 1.5), fogLow: 0.03 * num('fog', 1), fogAll: 0.013 * num('fog', 1), fogHeight: 6, beams: 0 });
mood.sky.set('#66788a'); mood.ground.set('#23292d'); mood.moon.set('#9fb6cc'); engine.night = 1;
if (close) Object.assign(mood, { ambient: 1.6, moonPower: 2.2 });
shared.uWind.value.z = 0.22;
// ночью зелень глохнет
tint({ cap: new Color().setRGB(0.4, 0.34, 0.33), needle: new Color().setRGB(0.5, 0.53, 0.56) });

const [train, stand, hud] = await Promise.all([createTrain(V.x < 0 ? -1 : 1), standers(), hands()]);
train.root.position.set(0, 0.35, V.loco); world.add(train.root); train.glass.emissiveIntensity = num('win', 2.2);
const men = new Group(); men.name = 'men'; hud.root.traverse((o) => { o.name = 'hud'; }); train.root.traverse((o) => { o.name ||= 'train'; }); if (num('men', 1)) for (const s of spots) { const m = new Mesh(stand.geo[s.kind]!, stand.mat); m.position.set(s.x, ground(s.x, s.z) - 0.03, s.z); m.rotation.y = Math.atan2(V.x - s.x, V.z - s.z) + s.turn; m.castShadow = m.receiveShadow = true; men.add(m); }
world.add(men); engine.reflects(train.root); engine.reflects(hud.root); engine.reflects(men);
if (num('hud', 1) && name !== 'men') engine.hold(hud.root);

// фонарь: холодный, с тенью; из окон свет ложится на насыпь
const aim = new Vector3(0, 0, -1).applyEuler(new Euler(V.aim[1] * rad, -V.aim[0] * rad, 0, 'YXZ'));
engine.light({ kind: 'spot', parent: camera, pos: hud.lens, dir: aim, color: 0xe6eeff, intensity: num('torch', 420), range: 44, angle: num('cone', 0.46), soft: 0.75, key: 1 } satisfies Light);
// туман отдаёт часть луча обратно на руки
engine.light({ kind: 'point', parent: camera, pos: new Vector3(-0.02, 0.2, -0.42), color: 0xbfd0e6, intensity: num('bounce', 0.16), range: 1.3 });
{ // два ближних к нам окна светят наружу, в вагонах лампы
  const side = V.x < 0 ? -1 : 1, list = train.cars.flatMap((c) => [-2.1, 2.1].map((z) => ({ c, z, r: Math.hypot(V.x, c.position.z + V.loco + z - V.z - (name === 'edge' ? 8 : 0)) }))).sort((a, b) => a.r - b.r);
  for (const q of list.slice(0, 2)) engine.light({ kind: 'spot', parent: q.c, pos: new Vector3(side * 0.5, WIN_Y + 0.45, q.z), dir: new Vector3(side, -0.42, 0).normalize(), color: 0xffa04a, intensity: num('spill', 110), range: 13, angle: 0.8, soft: 0.8 });
  for (const q of list.slice(0, 2)) engine.light({ kind: 'point', parent: q.c, pos: new Vector3(side * 1.5, WIN_Y, q.z), color: 0xff9a44, intensity: num('glow', 6), range: 7, flicker: 0.05 });
}

const sky = createSky(), weather = createWeather({ height: ground }), air = createAir(), post = createPost({ air });
Object.assign(air.look, { mist: num('mist', 0.16), beam: num('beam', 0.0013), halo: num('halo', 0.0016), tall: num('tall', 2.4) });
Object.assign(post.look, { grain: num('grain', 0.55), vignette: num('vig', 0.5), glow: num('bloom', 0.5) });
for (const s of [createTerrain(d), createTrack(d), createFlora(d), weather, sky]) engine.add(s);
weather.set(Weather.fog, num('power', 1), 0); weather.want.cover = weather.now.cover = num('cover', 0.35);
{ const [mx, mz] = ray(num('moonat', name === 'back' ? 30 : -25)); sky.setMoon(Math.atan2(mx, mz), num('moonup', 0.5)); }
camera.fov = num('fov', 70); camera.near = 0.08; camera.updateProjectionMatrix();
const [lx, lz] = ray(0), turn = Math.atan2(-lx, -lz);
engine.add({ update(_dt, e) {
  const t = e.time, live = ask.has('live') ? 1 : 0;
  camera.position.set(V.x, ground(V.x, V.z) + 1.62 + Math.sin(t * 1.3) * 0.006 * live, V.z); camera.rotation.set((V.pitch + num('pitch', 0)) * rad + Math.sin(t * 0.9) * 0.004 * live, turn + Math.sin(t * 0.6) * 0.006 * live, 0, 'YXZ');
  const w = spread(camera.aspect); hud.right.position.x = w; hud.left.position.x = -w; hud.root.position.set(0, Math.sin(t * 1.3 + 0.6) * 0.004 * live, 0); if (grip) { hud.right.position.x = hud.left.position.x = 0; hud.root.position.set(-grip.at.x, -grip.at.y, -0.36 - grip.at.z); } e.walkers[0]!.set(V.x, ground(V.x, V.z), V.z, 0.9);
} });
engine.post = post;

(globalThis as Record<string, unknown>).karpaty = { engine, air, post, sky, weather, spots, count() { const o: Record<string, number> = {}; engine.scene.traverse((k) => { const q = k as Mesh; if (!q.isMesh || !q.visible) return; const g = q.geometry, i = (g as { instanceCount?: number }).instanceCount ?? 1; o[q.name || q.parent?.name || q.geometry.type] = (o[q.name || q.parent?.name || q.geometry.type] ?? 0) + Math.round((g.index?.count ?? g.attributes.position!.count) / 3 * i); }); return Object.fromEntries(Object.entries(o).filter(([, n]) => n > 2500)); } };
await engine.start();
if (!ask.has('live')) { engine.stop(); for (let i = 0; i < 90; i++) for (const s of [weather, sky]) s.update(1 / 30, engine); engine.time += 3; for (let i = 0; i < 5; i++) engine.frame(1 / 30); }
engine.renderer.getContext().finish(); document.documentElement.dataset.ready = '1';
