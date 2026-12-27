/**
 * Песочница леса. ?view=walk|trunk|bough|under|wall|up|cab|top|chop &q=low|mid|high &t=секунда (для рубки) &day=1 &fake=1 &ch=1
 * globalThis.karpaty.bench(n) — цена update на кадр при езде 14 м/с.
 */
import { BackSide, BufferAttribute, BufferGeometry, Color, Mesh, type InstancedBufferGeometry, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3, RepeatWrapping } from 'three';
import { createEngine, shared, type Light } from '../src/engine/index.ts';
import { EDGE, fakeWorld, heightAt, TILE, type WorldData } from '../src/world/data.ts';
import { createFlora } from '../src/world/flora/index.ts';

const ask = new URLSearchParams(location.search), num = (k: string, v: number) => Number(ask.get(k) ?? v), view = ask.get('view') ?? 'walk', day = num('day', 0) > 0;
const engine = createEngine(document.getElementById('view') as HTMLCanvasElement), { scene, camera } = engine, world = (engine as unknown as { world: typeof scene }).world ?? scene, d = forest();

/** Плотный лес вплотную к рельсам: шаг неровный, есть просветы. */
function forest(): WorldData {
  const w = fakeWorld(3); let q = 77; const r = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }, o: number[][] = [], types = ['spruce', 'sapling', 'rock', 'log', 'stump', 'deadwood', 'fern'];
  for (let z = -60; z < 316; z += 2.9) for (let x = -124; x < 124; x += 2.9) {
    const a = x + (r() - 0.5) * 2.7, b = z + (r() - 0.5) * 2.7, k = r(), s = r(), v = r(), y = r(), l = Math.abs(a), gap = Math.sin(a * 0.19 + 1.7) * Math.sin(b * 0.15) + 0.4 * Math.sin(a * 0.43 + b * 0.31); if (l < 4.6 || Math.hypot(a - 9, b - 60) < 3.2) continue;
    const t = k < (l < 7 ? 0.3 : 0.62) * (gap > 0.62 ? 0.25 : 1) ? 0 : k < 0.7 ? (k > 0.65 ? 1 : -1) : k < 0.735 ? 2 : k < 0.75 ? 3 : k < 0.765 ? 4 : k < 0.8 ? 5 : k < 0.9 ? 6 : -1; if (t >= 0) o.push([t, (v * 4) | 0, a, b, y * 6.283, t === 2 ? 0.4 + s * 1.1 : 0.78 + s * 0.42]);
  }
  o.sort((a, b) => Math.floor(a[3]! / TILE) - Math.floor(b[3]! / TILE)); const n = o.length;
  Object.assign(w, { types, radius: [0.3, 0, 0.8, 0.4, 0.4, 0, 0], count: n, objFirst: Int32Array.from({ length: w.rows + 1 }, (_, k) => o.filter((e) => e[3]! < (w.z0 + k) * TILE).length), type: Uint8Array.from(o, (e) => e[0]!), variant: Uint8Array.from(o, (e) => e[1]!), x: Float32Array.from(o, (e) => e[2]!), z: Float32Array.from(o, (e) => e[3]!), y: Float32Array.from(o, (e) => heightAt(w, e[2]!, e[3]!)), yaw: Float32Array.from(o, (e) => e[4]!), scale: Float32Array.from(o, (e) => e[5]!), hp: new Uint32Array(n).fill(6) });
  // подстилка и мох пятнами
  for (let t = 0; t < w.tiles; t++) for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) { const x = w.tileX[t]! + i, z = w.tileZ[t]! + j, l = Math.abs(x), k = (t * EDGE * EDGE + j * EDGE + i) * 4, b = Math.max(0, Math.min(1, (3.4 - l) / 1.2)), m = Math.max(0, Math.min(1, 0.5 + 0.9 * Math.sin(x * 0.21 + 2) * Math.sin(z * 0.17) + 0.3 * Math.sin(x * 0.7 + z * 0.5))); w.splat[k] = m * (1 - b) * 255; w.splat[k + 1] = (1 - m) * (1 - b) * 255; w.splat[k + 2] = 0; w.splat[k + 3] = b * 255; }
  return w;
}

// земля-заглушка: скан мха, тёмная подстилка
const tex = await new TextureLoader().loadAsync('/assets/textures/flora/moss_c.webp'); tex.wrapS = tex.wrapT = RepeatWrapping; tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
const ground = new MeshLambertMaterial({ map: tex, vertexColors: true }), col = [new Color(0.62, 0.62, 0.5), new Color(0.62, 0.42, 0.34), new Color(0.4, 0.3, 0.2), new Color(0.75, 0.62, 0.72)];
for (let t = 0; t < d.tiles; t++) {
  const g = new BufferGeometry(), p = new Float32Array(EDGE * EDGE * 3), c = new Float32Array(p.length), u = new Float32Array(EDGE * EDGE * 2), ix: number[] = [];
  for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) { const k = j * EDGE + i, x = d.tileX[t]! + i, z = d.tileZ[t]! + j; p.set([x, d.heights[t * EDGE * EDGE + k]!, z], k * 3); u.set([x * 0.45, z * 0.45], k * 2); for (let m = 0; m < 4; m++) { const w = d.splat[(t * EDGE * EDGE + k) * 4 + m]! / 255 * (0.8 + 0.3 * Math.sin(x * 12.9 + z * 78.2)); c[k * 3]! += col[m]!.r * w; c[k * 3 + 1]! += col[m]!.g * w; c[k * 3 + 2]! += col[m]!.b * w; } if (i < TILE && j < TILE) ix.push(k, k + EDGE, k + 1, k + 1, k + EDGE, k + EDGE + 1); }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('color', new BufferAttribute(c, 3)); g.setAttribute('uv', new BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new Mesh(g, ground); m.receiveShadow = true; world.add(m);
}

// небо: только дымка и лучи, настоящее делает forge-2-sky
const dome = new Mesh(new SphereGeometry(300, 24, 16), new MeshBasicMaterial({ color: 0, side: BackSide, depthWrite: false })); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);

const flora = createFlora(d), pos = new Vector3(), at = new Vector3(), dir = new Vector3(0, 0, 1);
let best = 0, bd = 1e9; const nearest = (x: number, z: number, type = 0, v = -1) => { bd = 1e9; for (let i = 0; i < d.count; i++) { const q = Math.hypot(d.x[i]! - x, d.z[i]! - z); if (d.type[i] === type && (v < 0 || d.variant[i] === v) && q < bd) { bd = q; best = i; } } return best; };
const eye = (x: number, z: number, h = 1.62) => pos.set(x, heightAt(d, x, z) + h, z);
const tree = nearest(-9, 70, 0, 0), T = new Vector3(d.x[tree]!, d.y[tree]!, d.z[tree]!);
if (view === 'trunk') { eye(T.x + 1.5, T.z - 1.3); at.set(T.x, T.y + 1.35, T.z); }
else if (view === 'chop') { eye(T.x + 5.5, T.z - 7.5); at.set(T.x - 1, T.y + 3.4, T.z); }
else if (view === 'bough') { eye(T.x + 3, T.z - 9, 7.5); at.set(T.x, T.y + 10, T.z); }
else if (view === 'under') { eye(-7.4, 57, 1.1); at.set(-10.5, pos.y - 1.15, 61); }
else if (view === 'fern') { const i = nearest(-9, 62, 6); eye(d.x[i]! + 0.9, d.z[i]! - 1.2, 1.25); at.set(d.x[i]!, d.y[i]! + 0.25, d.z[i]!); }
else if (view === 'log') { const i = nearest(-9, 62, num('type', 3)); eye(d.x[i]! + 2.2, d.z[i]! - 3.2, 1.5); at.set(d.x[i]!, d.y[i]! + 0.3, d.z[i]!); }
else if (view === 'wall') { eye(3, 40); at.set(-20, pos.y + 2, 75); }
else if (view === 'up') { eye(-8, 66); at.set(-9.5, pos.y + 12, 73); }
else if (view === 'cab') { pos.set(0.5, 2.7, 20); at.set(0, 2.2, 60); }
else if (view === 'top') { eye(-6, 60, 26); at.set(-10, 0, 84); }
else { eye(-7, 58); at.set(-13, pos.y - 0.12, 72); }

const torch: Light = { kind: 'spot', pos: new Vector3(-0.22, -0.2, -0.1), dir: new Vector3(0.03, -0.01, -1), parent: camera, color: 0xffedd0, intensity: view === 'cab' || (day && !ask.has('torch')) ? 0 : num('torch', 45), range: 42, angle: 0.42, soft: 0.65, key: 1 };
const head: Light = { kind: 'spot', pos: new Vector3(0, 3.1, view === 'cab' ? 23 : 30), dir: new Vector3(0, -0.03, 1), color: 0xffdca8, intensity: view === 'cab' || view === 'wall' ? 700 : 0, range: 120, angle: 0.26, soft: 0.7, key: view === 'cab' ? 2 : 0 };
engine.mood.beams = num('beams', engine.mood.beams * 0.35); engine.light(torch); engine.light(head); camera.fov = num('fov', 70); camera.near = 0.08; camera.updateProjectionMatrix();
if (day) { engine.mood.sky.set('#cfd8de'); engine.mood.ground.set('#6d6a5c'); engine.mood.ambient = 2.2; engine.mood.moonPower = 2; engine.mood.fogLow = 0.002; engine.mood.fogAll = 0.002; shared.uFogLow.value.set('#8b979c'); shared.uFogHigh.value.set('#aab6bd'); }
engine.add(flora);
let bench = 0;
/** lookAt не знает о сдвиге начала, поэтому поворот считаем сами. */
const aim = () => { dir.subVectors(at, pos).normalize(); camera.position.copy(pos); camera.rotation.set(Math.asin(dir.y), Math.atan2(-dir.x, -dir.z), 0, 'YXZ'); };
engine.add({ update(_dt, e) {
  if (bench) { pos.set(0.5, 2.7, 10 + (bench * 14 / 60) % 280); at.set(Math.sin(bench * 0.02) * 40, 2.7, pos.z + 40); }
  aim(); (e.walkers?.[0] ?? shared.uWalkers.value[0]!).set(pos.x, pos.y - 1.62, pos.z, 0.9);
} });
/** Сколько рисует сам лес: вызовы и треугольники, картинка и тень отдельно. */
const tally = () => { let calls = 0, tris = 0, shade = 0, shadeTris = 0; const by: Record<string, string> = {}; scene.traverse((o) => { const g = (o as Mesh).geometry as InstancedBufferGeometry | undefined; if (!g?.isInstancedBufferGeometry || !g.instanceCount) return; const t = g.index!.count / 3 * g.instanceCount; if (o.castShadow) { shade++; shadeTris += t; } else { calls++; tris += t; } by[o.name] = `${g.instanceCount}×${g.index!.count / 3}`; }); return { calls, tris, shade, shadeTris, ...flora.stats, tree: [T.x, T.y, T.z], eye: camera.position.toArray(), d: Math.hypot(T.x - pos.x, T.z - pos.z), by }; };
(globalThis as Record<string, unknown>).karpaty = { engine, flora, tally, hit: () => flora.hit(tree, -5.5, 7.5), fell: () => flora.setObject(tree, 1, 0),
  bench(n = 1500) { const t: number[] = []; for (let i = 0; i < n; i++) { bench++; pos.set(0.5, 2.7, 10 + (bench * 14 / 60) % 280); at.set(Math.sin(bench * 0.02) * 40, 2.7, pos.z + 40); aim(); const a = performance.now(); flora.update(1 / 60, engine); t.push(performance.now() - a); } bench = 0; t.sort((a, b) => a - b); return { mean: +(t.reduce((a, b) => a + b, 0) / n).toFixed(3), p99: +t[(n * 0.99) | 0]!.toFixed(3), max: +t[n - 1]!.toFixed(3), ...flora.stats }; } };
await engine.start();
// снимок: пара кадров и стоп, чтобы процессор без видеокарты не крутил их зря
if (!ask.has('live')) { engine.stop(); await new Promise((r) => setTimeout(r, 50)); for (let i = 0; i < 12; i++) engine.frame(i ? 1 / 60 : 1.2); }
if (view === 'chop') { const t = num('t', -1); if (t >= 0) { flora.hit(tree, -5.5, 7.5); engine.frame(0.05); if (t > 0) { flora.setObject(tree, 1, 0); engine.frame(t); engine.frame(0.01); } } }
setTimeout(() => { document.documentElement.dataset.ready = '1'; }, 200);
